import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { mergeCards } from "../../utils/cards";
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
      console.error("Could not load cards for a drop:", error.message);
      return interaction.editReply({
        content: `${EMOJIS.strawberry} I couldn't load the card collection. Please try again.`,
      });
    }

    if (!cards || cards.length < 3) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} Not enough cards in the database yet!`,
      });
    }

    // Shuffle and pick 3 cards
    const shuffled = [...cards] as Card[];
    for (let index = shuffled.length - 1; index > 0; index--) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[swapIndex]] = [
        shuffled[swapIndex],
        shuffled[index],
      ];
    }
    const dropped = shuffled.slice(0, 3);

    // Generate the image
    const imageBuffer = await mergeCards(dropped);

    // Upload to Supabase Storage
    const fileName = `drop-${userId}-${Date.now()}.png`;

    const { error: uploadError } = await supabase.storage
      .from("drops")
      .upload(fileName, imageBuffer, {
        contentType: "image/png",
        upsert: false,
      });

    if (uploadError) {
      console.error("Failed to upload drop image:", uploadError.message);
      return interaction.editReply({
        content: `${EMOJIS.strawberry} Failed to upload the drop image. Please try again.`,
      });
    }

    // Get the public URL
    const { data: publicUrlData } = supabase.storage
      .from("drops")
      .getPublicUrl(fileName);

    const imageUrl = publicUrlData.publicUrl;

    const createdAtMs = Date.now();

    let row: ReturnType<typeof buildSharedDropRow>;
    try {
      row = buildSharedDropRow(dropped, userId, createdAtMs);
    } catch (error) {
      console.error(
        "Could not create shared-drop buttons:",
        error instanceof Error ? error.message : "Unknown error",
      );
      return interaction.editReply({
        content: `${EMOJIS.strawberry} One of these cards has a code that's too long to use in a claim button.`,
      });
    }

    // Clean card list
    const cardList = dropped
      .map((card, index) => {
        const era = card.era?.trim() || "Unknown";
        return `**${index + 1}.** __${card.idol}__ **${card.group}** — ${era} (Rarity ${card.rarity})`;
      })
      .join("\n");

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} ${interaction.user.username}'s Drop!`)
      .setDescription(
        `${cardList}\n\nClick a button below to claim a card!`
      )
      .setImage(imageUrl) // ← clean public URL
      .setFooter({ text: `Started by ${interaction.user.username}` });

    // Send with NO files/attachments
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
      console.error(
        "Could not save drop-creation cooldown:",
        error instanceof Error ? error.message : "Unknown error",
      );
      void interaction
        .followUp({
          content:
            "Your drop is live, but its cooldown could not be saved. Please tell a moderator.",
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    });
  } catch (error) {
    console.error(
      "Could not create a drop:",
      error instanceof Error ? error.message : "Unknown error",
    );
    const message = `${EMOJIS.strawberry} I couldn't start the drop. Please try again.`;
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: message }).catch(() => {});
    } else {
      await interaction
        .reply({ content: message, flags: MessageFlags.Ephemeral })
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
