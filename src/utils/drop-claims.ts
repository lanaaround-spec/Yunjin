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
import { COOLDOWNS, EMOJIS } from "../config";
import type { Card } from "../types";
import { getOrCreateUser, updateUser } from "./economy";
import { supabase } from "./supabase";
import { formatRarity } from "./rarity";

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
    };

const busyMessages = new Set<string>();
const busyUsers = new Set<string>();

export function buildSharedDropRow(
  cards: Card[],
  creatorId: string,
  createdAtMs: number,
): ActionRowBuilder<ButtonBuilder> {
  const buttons = cards.map((card, slot) => {
    const customId =
      `shared_drop:open:${slot}:${creatorId}:${createdAtMs}:` +
      encodeURIComponent(card.card_code);
    if (customId.length > 100) {
      throw new Error(`Card code is too long for a drop button: ${card.card_code}`);
    }

    return new ButtonBuilder()
      .setCustomId(customId)
      .setLabel(`Claim #${slot + 1}`)
      .setStyle(ButtonStyle.Primary);
  });

  return new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);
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

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const selected = parseDropButton(interaction.customId);
  if (!selected || selected.state !== "open") {
    await interaction.editReply("This card is no longer available.");
    return;
  }

  const messageId = interaction.message.id;
  if (busyMessages.has(messageId) || busyUsers.has(interaction.user.id)) {
    await interaction.editReply("Another claim is being processed. Please try again.");
    return;
  }

  busyMessages.add(messageId);
  busyUsers.add(interaction.user.id);

  try {
    const message = await interaction.message.fetch();
    const buttons = message.components.flatMap((row) => {
      if (row.type !== ComponentType.ActionRow) return [];
      return row.components.filter(
        (component) => component.type === ComponentType.Button,
      );
    });
    const selectedButton = buttons.find(
      (button) => button.customId === interaction.customId && !button.disabled,
    );

    if (!selectedButton) {
      await interaction.editReply("Someone already claimed that card.");
      return;
    }

    const alreadyClaimed = buttons.some((button) => {
      const claim = button.customId ? parseDropButton(button.customId) : null;
      return claim?.state === "claimed" && claim.userId === interaction.user.id;
    });

    if (alreadyClaimed) {
      await interaction.editReply("You can claim only one card from each drop.");
      return;
    }

    const user = await getOrCreateUser(interaction.user.id);
    if (user.last_drop) {
      const remaining =
        new Date(user.last_drop).getTime() + COOLDOWNS.drop - Date.now();
      const isCreatorClaimingFreshDrop =
        interaction.user.id === selected.creatorId &&
        new Date(user.last_drop).getTime() === selected.createdAtMs;
      if (remaining > 0 && !isCreatorClaimingFreshDrop) {
        await interaction.editReply(
          `${EMOJIS.strawberry} You can claim another drop in **${formatTime(remaining)}**.`,
        );
        return;
      }
    }

    const { data: card, error: cardError } = await supabase
      .from("cards")
      .select("*")
      .eq("card_code", selected.cardCode)
      .maybeSingle();

    if (cardError) throw cardError;
    if (!card) {
      await interaction.editReply("That card is no longer in the collection.");
      return;
    }

    const typedCard = card as Card;
    const originalRows = cloneButtonRows(message);
    const originalEmbeds = message.embeds.map((embed) => EmbedBuilder.from(embed));
    const claimedRows = cloneButtonRows(message, {
      slot: selected.slot,
      userId: interaction.user.id,
      creatorId: selected.creatorId,
      createdAtMs: selected.createdAtMs,
    });
    const claimedEmbed = buildClaimedEmbed(
      message,
      buttons,
      selected.slot,
      interaction.user.id,
    );

    const reservedMessage = await message.edit({
      components: claimedRows,
      embeds: [claimedEmbed],
      attachments: retainedAttachments(message),
    });

    try {
      await addCardToInventory(interaction.user.id, typedCard.card_code);
    } catch (error) {
      await reservedMessage
        .edit({
          components: originalRows,
          embeds: originalEmbeds,
          attachments: retainedAttachments(message),
        })
        .catch((rollbackError) => {
          console.error("Could not release a failed shared-drop claim:", errorText(rollbackError));
        });
      throw error;
    }

    let cooldownSaved = true;
    try {
      await updateUser(interaction.user.id, {
        last_drop: new Date().toISOString(),
      });
    } catch (error) {
      cooldownSaved = false;
      console.error("Could not save shared-drop cooldown:", errorText(error));
    }

    const rewardEmbed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} You claimed a card!`)
      .setDescription(
        `**${typedCard.idol}** (\`${typedCard.card_code}\`)\n` +
          `Rarity: ${formatRarity(typedCard.rarity)}`,
      )
      .setImage(typedCard.image_url);

    await interaction.editReply({
      content: cooldownSaved
        ? "Your card has been added to your collection."
        : "Your card was added, but your cooldown could not be saved. Please tell a moderator.",
      embeds: [rewardEmbed],
    });
  } catch (error) {
    console.error("Shared-drop claim failed:", errorText(error));
    await interaction
      .editReply("The claim could not be completed. Please try again.")
      .catch(() => {});
  } finally {
    busyMessages.delete(messageId);
    busyUsers.delete(interaction.user.id);
  }
}

function parseDropButton(customId: string): DropButton | null {
  const parts = customId.split(":");
  if (parts[0] !== "shared_drop") return null;

  if (parts[1] === "open" && parts.length === 6) {
    const slot = Number(parts[2]);
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) return null;
    const createdAtMs = Number(parts[4]);
    if (!Number.isSafeInteger(createdAtMs)) return null;
    try {
      return {
        state: "open",
        slot,
        creatorId: parts[3],
        createdAtMs,
        cardCode: decodeURIComponent(parts[5]),
      };
    } catch {
      return null;
    }
  }

  if (parts[1] === "claimed" && parts.length === 6) {
    const slot = Number(parts[2]);
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) return null;
    const createdAtMs = Number(parts[5]);
    if (!Number.isSafeInteger(createdAtMs)) return null;
    return {
      state: "claimed",
      slot,
      userId: parts[3],
      creatorId: parts[4],
      createdAtMs,
    };
  }

  return null;
}

function cloneButtonRows(
  message: Message,
  claim?: {
    slot: number;
    userId: string;
    creatorId: string;
    createdAtMs: number;
  },
): ActionRowBuilder<ButtonBuilder>[] {
  const rows: ActionRowBuilder<ButtonBuilder>[] = [];

  for (const row of message.components) {
    if (row.type !== ComponentType.ActionRow) continue;

    const buttons: ButtonBuilder[] = [];
    for (const component of row.components) {
      if (component.type !== ComponentType.Button) continue;

      const button = ButtonBuilder.from(component.toJSON());
      const parsed = component.customId
        ? parseDropButton(component.customId)
        : null;
      if (claim && parsed?.state === "open" && parsed.slot === claim.slot) {
        button
          .setCustomId(
            `shared_drop:claimed:${claim.slot}:${claim.userId}:${claim.creatorId}:${claim.createdAtMs}`,
          )
          .setLabel(`Claimed #${claim.slot + 1}`)
          .setDisabled(true);
      }
      buttons.push(button);
    }

    if (buttons.length > 0) {
      rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));
    }
  }

  return rows;
}

function retainedAttachments(message: Message) {
  return message.attachments.map((attachment) => ({
    id: attachment.id,
    filename: attachment.name ?? undefined,
    description: attachment.description ?? undefined,
  }));
}

function buildClaimedEmbed(
  message: Message,
  buttons: { customId: string | null }[],
  claimedSlot: number,
  userId: string,
): EmbedBuilder {
  const source = message.embeds[0];
  if (!source) throw new Error("Shared-drop message has no card details.");

  const embed = EmbedBuilder.from(source);
  const fields = [...(source.fields ?? [])];
  const field = fields[claimedSlot];
  if (!field) throw new Error("Shared-drop card details could not be found.");

  fields[claimedSlot] = {
    ...field,
    value: field.value.replace("Status: Available", `Status: Claimed by <@${userId}>`),
  };
  embed.setFields(fields);

  const claimedSlots = new Set<number>([claimedSlot]);
  for (const button of buttons) {
    const parsed = button.customId ? parseDropButton(button.customId) : null;
    if (parsed?.state === "claimed") claimedSlots.add(parsed.slot);
  }
  embed.setDescription(
    claimedSlots.size === 3
      ? "All three cards have been claimed."
      : "Anyone in the server can claim one card. This drop stays open until all three are claimed.",
  );

  return embed;
}

async function addCardToInventory(userId: string, cardCode: string): Promise<void> {
  const { data: existing, error: findError } = await supabase
    .from("inventory")
    .select("id, quantity")
    .eq("user_id", userId)
    .eq("card_code", cardCode)
    .maybeSingle();

  if (findError) throw findError;

  if (existing) {
    const { error } = await supabase
      .from("inventory")
      .update({ quantity: existing.quantity + 1 })
      .eq("id", existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("inventory").insert({
    user_id: userId,
    card_code: cardCode,
    quantity: 1,
  });
  if (error) throw error;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}
