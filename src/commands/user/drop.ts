import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { mergeCards } from "../../utils/cards";
import { pickWeightedCards } from "../../utils/random";
import { uploadToR2 } from "../../utils/r2";
import {
  buildSharedDropRow,
  scheduleSharedDropExpiry,
} from "../../utils/drop-claims";
import { EMOJIS, COOLDOWNS } from "../../config";
import type { Card } from "../../types";

export const data = new SlashCommandBuilder()
  .setName("drop")
  .setDescription("Drop 3 cards for the server to claim");

const dropsBeingCreated = new Set<string>();
const recentSuccessfulDrops = new Map<string, number>();

export function tryAcquireDropCreation(userId: string): boolean {
  if (dropsBeingCreated.has(userId)) return false;
  dropsBeingCreated.add(userId);
  return true;
}

export function releaseDropCreation(userId: string): void {
  dropsBeingCreated.delete(userId);
}

export function getDropCooldownRemaining(
  lastDrop: string | null | undefined,
  now = Date.now(),
  localLastDropAt?: number,
): number {
  let lastDropAt = lastDrop ? new Date(lastDrop).getTime() : Number.NaN;

  if (!Number.isFinite(lastDropAt)) lastDropAt = 0;

  if (
    localLastDropAt !== undefined &&
    Number.isFinite(localLastDropAt) &&
    localLastDropAt > lastDropAt
  ) {
    lastDropAt = localLastDropAt;
  }

  if (lastDropAt === 0) return 0;

  return Math.max(lastDropAt + COOLDOWNS.drop - now, 0);
}

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.inGuild()) {
    return interaction.reply({
      content: "Drops can only be started in a server.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const userId = interaction.user.id;

  if (!tryAcquireDropCreation(userId)) {
    return interaction.reply({
      content: "Your drop is already being created. Please wait for it to finish.",
      flags: MessageFlags.Ephemeral,
    });
  }

  try {
    const user = await getOrCreateUser(userId);

    const remaining = getDropCooldownRemaining(
      user.last_drop,
      Date.now(),
      recentSuccessfulDrops.get(userId),
    );

    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can drop again in **${formatTime(remaining)}**!`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const { data: cards, error } = await supabase
      .from("cards")
      .select("*")
      .eq("droppable", true);

    if (error) {
      console.error("[DROP] Card database error:", error);
      return interaction.editReply({
        content: `${EMOJIS.strawberry} I couldn't load the card collection. Please try again.`,
      });
    }

    console.log(`[DROP] Loaded ${cards?.length ?? 0} droppable cards`);

    if (!cards || cards.length < 3) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} Not enough cards are available right now!`,
      });
    }

    const dropped = pickWeightedCards(cards as Card[], 3, true);

    const imageBuffer = await mergeCards(dropped);

    const fileName = `drops/drop-${userId}-${Date.now()}.png`;

    let imageUrl: string;

    try {
      imageUrl = await uploadToR2(imageBuffer, fileName);
    } catch (error) {
      console.error("[DROP] R2 upload failed:", error);

      return interaction.editReply({
        content: `${EMOJIS.strawberry} Failed to upload the drop image. Please try again.`,
      });
    }

    const createdAtMs = Date.now();

    let row: ReturnType<typeof buildSharedDropRow>;

    try {
      row = buildSharedDropRow(dropped, userId, createdAtMs);
    } catch (error) {
      console.error("[DROP] Could not create claim buttons:", error);

      return interaction.editReply({
        content: `${EMOJIS.strawberry} One of these cards has a code that's too long to use in a claim button.`,
      });
    }

    const cardList = dropped
      .map((card, index) => {
        const era = card.era?.trim() || "Unknown";

        return `**${index + 1}.** __${card.idol}__ **${card.group}** — ${era} (Rarity ${card.rarity})`;
      })
      .join("\n");

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} ${interaction.user.username}'s Drop!`)
      .setDescription(`${cardList}\n\nClick a button below to claim a card!`)
      .setImage(imageUrl)
      .setFooter({ text: `Started by ${interaction.user.username}` });

    const dropMessage = await interaction.editReply({
      embeds: [embed],
      components: [row],
    });

    recentSuccessfulDrops.set(userId, createdAtMs);

    const cleanupTimer = setTimeout(() => {
      if (recentSuccessfulDrops.get(userId) === createdAtMs) {
        recentSuccessfulDrops.delete(userId);
      }
    }, COOLDOWNS.drop);

    cleanupTimer.unref?.();

    scheduleSharedDropExpiry(dropMessage, createdAtMs);

    await updateUser(userId, {
      last_drop: new Date(createdAtMs).toISOString(),
    }).catch((error) => {
      console.error("[DROP] Could not save cooldown:", error);

      void interaction
        .followUp({
          content:
            "Your drop is live, but its cooldown could not be saved. Please tell a moderator.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    });
  } catch (error) {
    console.error("[DROP] Command failed:", error);

    const message = `${EMOJIS.strawberry} I couldn't start the drop. Please try again.`;

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: message }).catch(() => {});
    } else {
      await interaction
        .reply({
          content: message,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }
  } finally {
    releaseDropCreation(userId);
  }
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${minutes}m ${seconds}s`;
}
