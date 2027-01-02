
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonInteraction,
  ButtonStyle,
  ComponentType,
  EmbedBuilder,
  Message,
  MessageFlags,
} from "discord.js";
import { randomUUID } from "node:crypto";
import { COOLDOWNS, DROP_EXPIRY_MS, EMOJIS } from "../config";
import type { Card } from "../types";
import { getOrCreateUser, updateUser } from "./economy";
import { supabase } from "./supabase";
import { formatRarity } from "./rarity";
import { addCardsToInventory, formatCopyTotals } from "./card-inventory";
import { resolveCardImageUrl } from "./card-images";

type DropButton =
  | {
      state: "open";
      slot: number;
      cardCode: string;
      creatorId: string;
      createdAtMs: number;
    }
  | {
      state: "claimed";
      slot: number;
      userId: string;
      creatorId: string;
      createdAtMs: number;
    }
  | {
      state: "expired";
      slot: number;
      creatorId: string;
      createdAtMs: number;
    };

type DropButtonUpdate =
  | {
      state: "claim";
      slot: number;
      userId: string;
      creatorId: string;
      createdAtMs: number;
    }
  | { state: "expire"; createdAtMs: number };

const busyMessages = new Set<string>();
const busyUsers = new Set<string>();

const openDropButtons = new Map<
  string,
  {
    slot: number;
    cardCode: string;
    creatorId: string;
    createdAtMs: number;
  }
>();

export function getOtherDropClaimCooldownRemaining(
  lastOtherDropClaim: string | null | undefined,
  now = Date.now(),
): number {
  if (!lastOtherDropClaim) return 0;

  const lastClaimAt = new Date(lastOtherDropClaim).getTime();

  if (!Number.isFinite(lastClaimAt)) return 0;

  return Math.max(
    lastClaimAt + COOLDOWNS.otherDropClaim - now,
    0,
  );
}

export function getSharedDropClaimCooldownRemaining(
  userId: string,
  creatorId: string,
  lastOtherDropClaim: string | null | undefined,
  now = Date.now(),
): number {
  if (userId === creatorId) return 0;

  return getOtherDropClaimCooldownRemaining(
    lastOtherDropClaim,
    now,
  );
}

export function buildSharedDropRow(
  cards: Card[],
  creatorId: string,
  createdAtMs: number,
): ActionRowBuilder<ButtonBuilder> {
  const buttons = cards.map((card, slot) => {
    const token = randomUUID().replace(/-/g, "").slice(0, 12);

    openDropButtons.set(token, {
      slot,
      cardCode: card.card_code,
      creatorId,
      createdAtMs,
    });

    const timer = setTimeout(() => {
      openDropButtons.delete(token);
    }, DROP_EXPIRY_MS + 60_000);

    timer.unref?.();

    return new ButtonBuilder()
      .setCustomId(`shared_drop:open:${token}`)
      .setLabel(`Claim #${slot + 1}`)
      .setStyle(ButtonStyle.Primary);
  });

  return new ActionRowBuilder<ButtonBuilder>().addComponents(...buttons);
}

export function scheduleSharedDropExpiry(
  message: Message,
  createdAtMs: number,
): void {
  const delay = Math.max(
    createdAtMs + DROP_EXPIRY_MS - Date.now(),
    0,
  );

  const timer = setTimeout(() => {
    void expireSharedDrop(message, createdAtMs);
  }, delay);

  timer.unref?.();
}

export async function handleSharedDropClaim(
  interaction: ButtonInteraction,
): Promise<void> {
  if (!interaction.inGuild()) {
    await interaction.reply({
      content: "Shared drops can only be claimed in a server.",
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply({
    flags: MessageFlags.Ephemeral,
  });

  const selected = parseDropButton(interaction.customId);

  if (!selected || selected.state !== "open") {
    await interaction.editReply(
      selected?.state === "expired"
        ? "This drop expired after 30 seconds."
        : "This card is no longer available.",
    );
    return;
  }

  const messageId = interaction.message.id;

  if (
    busyMessages.has(messageId) ||
    busyUsers.has(interaction.user.id)
  ) {
    await interaction.editReply(
      "Another claim is being processed. Please try again.",
    );
    return;
  }

  busyMessages.add(messageId);
  busyUsers.add(interaction.user.id);

  try {
    const message = await interaction.message.fetch();

    if (
      Date.now() >=
      selected.createdAtMs + DROP_EXPIRY_MS
    ) {
      await markDropExpired(message, selected.createdAtMs);
      await interaction.editReply(
        "This drop expired after 30 seconds.",
      );
      return;
    }

    const buttons = message.components.flatMap((row) => {
      if (row.type !== ComponentType.ActionRow) return [];

      return row.components.filter(
        (component) =>
          component.type === ComponentType.Button,
      );
    });

    const selectedButton = buttons.find(
      (button) =>
        button.customId === interaction.customId &&
        !button.disabled,
    );

    if (!selectedButton) {
      await interaction.editReply(
        "Someone already claimed that card.",
      );
      return;
    }

    const alreadyClaimed = buttons.some((button) => {
      const claim = button.customId
        ? parseDropButton(button.customId)
        : null;

      return (
        claim?.state === "claimed" &&
        claim.userId === interaction.user.id
      );
    });

    if (alreadyClaimed) {
      await interaction.editReply(
        "You can claim only one card from each drop.",
      );
      return;
    }

    const isCreator =
      interaction.user.id === selected.creatorId;

    if (!isCreator) {
      const creatorHasClaimed = buttons.some((button) => {
        const claim = button.customId
          ? parseDropButton(button.customId)
          : null;

        return (
          claim?.state === "claimed" &&
          claim.userId === selected.creatorId
        );
      });

      if (!creatorHasClaimed) {
        await interaction.editReply(
          `${EMOJIS.strawberry} The person who started this drop must claim a card first.`,
        );
        return;
      }
    }

    const user = await getOrCreateUser(interaction.user.id);

    const isOtherPlayerDrop =
      interaction.user.id !== selected.creatorId;

    const claimRemaining =
      getSharedDropClaimCooldownRemaining(
        interaction.user.id,
        selected.creatorId,
        user.last_other_drop_claim,
      );

    if (claimRemaining > 0) {
      await interaction.editReply(
        `${EMOJIS.strawberry} You can claim another player's drop in **${formatTime(claimRemaining)}**.`,
      );
      return;
    }

    const { data: card, error: cardError } =
      await supabase
        .from("cards")
        .select("*")
        .eq("card_code", selected.cardCode)
        .maybeSingle();

    if (cardError) throw cardError;

    if (!card) {
      await interaction.editReply(
        "That card is no longer in the collection.",
      );
      return;
    }

    const typedCard = card as Card;

    const originalRows = cloneButtonRows(message);

    const originalEmbeds = message.embeds.map((embed) =>
      EmbedBuilder.from(embed),
    );

    const claimedRows = cloneButtonRows(message, {
      state: "claim",
      slot: selected.slot,
      userId: interaction.user.id,
      creatorId: selected.creatorId,
      createdAtMs: selected.createdAtMs,
    });

    const claimedEmbed = buildClaimedEmbed(
      message,
      selected.slot,
      interaction.user.id,
    );

    const reservedMessage = await message.edit({
      components: claimedRows,
      embeds: [claimedEmbed],
    });

    const previousOtherDropClaim =
      user.last_other_drop_claim ?? null;

    const claimTimestamp = new Date().toISOString();

    let copyTotals: Map<string, number> | undefined;

    try {
      if (isOtherPlayerDrop) {
        await updateUser(interaction.user.id, {
          last_other_drop_claim: claimTimestamp,
        });
      }

      copyTotals = await addCardsToInventory(
        interaction.user.id,
        [typedCard],
      );
    } catch (error) {
      await reservedMessage
        .edit({
          components: originalRows,
          embeds: originalEmbeds,
        })
        .catch(() => {});

      if (isOtherPlayerDrop) {
        await updateUser(interaction.user.id, {
          last_other_drop_claim: previousOtherDropClaim,
        }).catch(() => {});
      }

      throw error;
    }

    if (!copyTotals) {
      throw new Error("Inventory update failed.");
    }

    if (areAllCardsClaimed(reservedMessage.components)) {
      const resultsEmbed = buildDropResultsEmbed(
        claimedEmbed.toJSON(),
        reservedMessage.components,
        false,
      );

      await closeDropWithResults(
        reservedMessage,
        claimedEmbed,
        resultsEmbed,
      ).catch((err) =>
        console.error(
          "Could not post drop results:",
          errorText(err),
        ),
      );
    }

    const rewardEmbed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} You claimed a card!`)
      .setDescription(
        `**${typedCard.idol}** (\`${typedCard.card_code}\`)\n` +
          `Rarity: ${formatRarity(typedCard.rarity)}\n\n` +
          formatCopyTotals([typedCard], copyTotals),
      );

    const rewardImageUrl = resolveCardImageUrl(
      typedCard.image_url,
    );

    if (rewardImageUrl) {
      rewardEmbed.setImage(rewardImageUrl);
    }

    await interaction.editReply({
      content: "Your card has been added to your collection.",
      embeds: [rewardEmbed],
    });
  } catch (error) {
    console.error(
      "Shared-drop claim failed:",
      errorText(error),
    );

    await interaction
      .editReply(
        "The claim could not be completed. Please try again.",
      )
      .catch(() => {});
  } finally {
    busyMessages.delete(messageId);
    busyUsers.delete(interaction.user.id);
  }
}

function parseDropButton(
  customId: string,
): DropButton | null {
  const parts = customId.split(":");

  if (parts[0] !== "shared_drop") return null;

  if (parts[1] === "open" && parts.length === 3) {
    const saved = openDropButtons.get(parts[2]);

    if (!saved) return null;

    return {
      state: "open",
      ...saved,
    };
  }

  if (parts[1] === "claimed" && parts.length === 6) {
    const slot = Number(parts[2]);
    const createdAtMs = Number(parts[5]);

    if (!Number.isInteger(slot) || slot < 0 || slot > 2) {
      return null;
    }

    if (!Number.isSafeInteger(createdAtMs)) return null;

    return {
      state: "claimed",
      slot,
      userId: parts[3],
      creatorId: parts[4],
      createdAtMs,
    };
  }

  if (parts[1] === "expired" && parts.length === 5) {
    const slot = Number(parts[2]);
    const createdAtMs = Number(parts[4]);

    if (!Number.isInteger(slot) || slot < 0 || slot > 2) {
      return null;
    }

    if (!Number.isSafeInteger(createdAtMs)) return null;

    return {
      state: "expired",
      slot,
      creatorId: parts[3],
      createdAtMs,
    };
  }

  return null;
}

function cloneButtonRows(
  message: Message,
  update?: DropButtonUpdate,
): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];

  for (const row of message.components) {
    if (row.type !== ComponentType.ActionRow) continue;

    const buttons: ButtonBuilder[] = [];

    for (const component of row.components) {
      if (component.type !== ComponentType.Button) continue;

      const button = ButtonBuilder.from(
        component.toJSON(),
      );

      const parsed = component.customId
        ? parseDropButton(component.customId)
        : null;

      if (
        update?.state === "claim" &&
        parsed?.state === "open" &&
        parsed.slot === update.slot
      ) {
        button
          .setCustomId(
            `shared_drop:claimed:${update.slot}:${update.userId}:${update.creatorId}:${update.createdAtMs}`,
          )
          .setLabel(`Claimed #${update.slot + 1}`)
          .setDisabled(true);
      } else if (
        update?.state === "expire" &&
        parsed?.state === "open" &&
        parsed.createdAtMs === update.createdAtMs
      ) {
        button
          .setCustomId(
            `shared_drop:expired:${parsed.slot}:${parsed.creatorId}:${parsed.createdAtMs}`,
          )
          .setLabel(`Expired #${parsed.slot + 1}`)
          .setDisabled(true);
      }

      buttons.push(button);
    }

    if (buttons.length > 0) {
      rows.push(
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          buttons,
        ),
      );
    }
  }

  return rows;
}

async function expireSharedDrop(
  message: Message,
  createdAtMs: number,
): Promise<void> {
  const remaining =
    createdAtMs + DROP_EXPIRY_MS - Date.now();

  if (remaining > 0) {
    scheduleSharedDropExpiry(message, createdAtMs);
    return;
  }

  if (busyMessages.has(message.id)) {
    const retry = setTimeout(
      () => void expireSharedDrop(message, createdAtMs),
      500,
    );

    retry.unref?.();
    return;
  }

  busyMessages.add(message.id);

  try {
    const latest = await message.fetch();

    const hasOpenCards = latest.components.some((row) => {
      if (row.type !== ComponentType.ActionRow) return false;

      return row.components.some((component) => {
        if (
          component.type !== ComponentType.Button ||
          !component.customId
        ) {
          return false;
        }

        const parsed = parseDropButton(component.customId);

        return (
          parsed?.state === "open" &&
          parsed.createdAtMs === createdAtMs
        );
      });
    });

    if (!hasOpenCards) return;

    await markDropExpired(latest, createdAtMs);
  } catch (error) {
    console.error(
      "Could not expire a shared drop:",
      errorText(error),
    );
  } finally {
    busyMessages.delete(message.id);
  }
}

async function markDropExpired(
  message: Message,
  createdAtMs: number,
): Promise<void> {
  const source = message.embeds[0];

  if (!source) return;

  const expiredEmbed = EmbedBuilder.from(source);

  const imageUrl =
    message.attachments.find(
      (a) => a.name === "drop.png",
    )?.url ||
    message.attachments.first()?.url ||
    source.image?.url;

  if (imageUrl) expiredEmbed.setImage(imageUrl);

  const resultsEmbed = buildDropResultsEmbed(
    expiredEmbed.toJSON(),
    message.components,
    true,
  );

  await closeDropWithResults(
    message,
    expiredEmbed,
    resultsEmbed,
  );
}

async function closeDropWithResults(
  message: Message,
  finalDropEmbed: EmbedBuilder,
  resultsEmbed: EmbedBuilder,
): Promise<void> {
  const imageUrl =
    message.attachments.find(
      (a) => a.name === "drop.png",
    )?.url ||
    message.attachments.first()?.url ||
    message.embeds[0]?.image?.url;

  if (imageUrl) {
    finalDropEmbed.setImage(imageUrl);
    resultsEmbed.setImage(imageUrl);
  }

  await message.edit({
    components: [],
    embeds: [finalDropEmbed],
  });

  await message.reply({
    embeds: [resultsEmbed],
    allowedMentions: { parse: [] },
  });
}

function buildClaimedEmbed(
  message: Message,
  claimedSlot: number,
  userId: string,
): EmbedBuilder {
  const source = message.embeds[0];

  if (!source) {
    throw new Error(
      "Shared-drop message has no card details.",
    );
  }

  const embed = EmbedBuilder.from(source);

  const imageUrl =
    message.attachments.find(
      (a) => a.name === "drop.png",
    )?.url ||
    message.attachments.first()?.url ||
    source.image?.url;

  if (imageUrl) {
    embed.setImage(imageUrl);
  }

  const lines = (source.description || "").split("\n");

  const updatedLines = lines.map((line) => {
    if (line.trim().startsWith(`**${claimedSlot + 1}.**`)) {
      if (line.includes("→ Claimed by")) return line;

      return `${line} → Claimed by <@${userId}>`;
    }

    return line;
  });

  embed.setDescription(updatedLines.join("\n"));

  return embed;
}

function areAllCardsClaimed(
  components: Message["components"],
): boolean {
  const claimedSlots = new Set<number>();

  for (const row of components) {
    if (row.type !== ComponentType.ActionRow) continue;

    for (const component of row.components) {
      if (
        component.type !== ComponentType.Button ||
        !component.customId
      ) {
        continue;
      }

      const parsed = parseDropButton(component.customId);

      if (parsed?.state === "claimed") {
        claimedSlots.add(parsed.slot);
      }
    }
  }

  return claimedSlots.size === 3;
}

function buildDropResultsEmbed(
  source: { description?: string | null },
  components: Message["components"],
  expired: boolean,
): EmbedBuilder {
  const claimers = new Map<number, string>();

  for (const row of components) {
    if (row.type !== ComponentType.ActionRow) continue;

    for (const component of row.components) {
      if (
        component.type !== ComponentType.Button ||
        !component.customId
      ) {
        continue;
      }

      const parsed = parseDropButton(component.customId);

      if (parsed?.state === "claimed") {
        claimers.set(parsed.slot, parsed.userId);
      }
    }
  }

  const resultLines: string[] = [];

  if (source.description) {
    const lines = source.description
      .split("\n")
      .filter((line) => line.trim().startsWith("**"));

    lines.forEach((line, index) => {
      const claimer = claimers.get(index);

      const status = claimer
        ? `→ Claimed by <@${claimer}>`
        : "→ Not claimed";

      const cleanLine = line
        .replace(/→ Claimed by <@\d+>/g, "")
        .replace(/→ Not claimed/g, "")
        .trim();

      resultLines.push(`${cleanLine} ${status}`);
    });
  }

  return new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(
      expired ? "Drop Results" : "All Cards Claimed!",
    )
    .setDescription(
      (expired
        ? "The drop has ended. Here's who claimed each card:\n\n"
        : "All three cards were claimed!\n\n") +
        resultLines.join("\n"),
    );
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}m ${seconds}s`;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;

  return typeof error === "string"
    ? error
    : "Unknown error";
}
