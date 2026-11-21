import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  AttachmentBuilder,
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
import { formatRarity } from "../../utils/rarity";
import { EMOJIS, COOLDOWNS } from "../../config";
import type { Card } from "../../types";

export const data = new SlashCommandBuilder()
  .setName("drop")
  .setDescription("Drop 3 cards for the server to claim");

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!interaction.inGuild()) {
    return interaction.reply({
      content: "Drops can only be started in a server.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const userId = interaction.user.id;
  const user = await getOrCreateUser(userId);

  if (user.last_drop) {
    const remaining = new Date(user.last_drop).getTime() + COOLDOWNS.drop - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can drop again in **${formatTime(remaining)}**!`,
        flags: MessageFlags.Ephemeral,
      });
    }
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

  const shuffled = [...cards] as Card[];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  const dropped = shuffled.slice(0, 3);
  const attachment = new AttachmentBuilder(await mergeCards(dropped), {
    name: "drop.png",
  });
  const createdAtMs = Date.now();

  let row;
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

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} ${interaction.user.username}'s Drop!`)
    .setDescription(
      "Anyone in the server can claim one card. This drop stays open until all three are claimed.",
    )
    .setFields(
      dropped.map((card, index) => {
        const eraLabel = card.era?.trim() || "Not set";
        return {
          name: `Card ${index + 1}: ${card.idol}`,
          value:
            `Code: \`${card.card_code}\`\n` +
            `Rarity: ${formatRarity(card.rarity)}\n` +
            `Era: ${eraLabel}\n` +
            "Status: Available",
          inline: true,
        };
      }),
    )
    .setImage("attachment://drop.png")
    .setFooter({ text: `Started by ${interaction.user.username}` });

  const dropMessage = await interaction.editReply({
    embeds: [embed],
    files: [attachment],
    components: [row],
  });

  scheduleSharedDropExpiry(dropMessage, createdAtMs);

  await updateUser(userId, { last_drop: new Date(createdAtMs).toISOString() }).catch((error) => {
    console.error(
      "Could not save drop-creation cooldown:",
      error instanceof Error ? error.message : "Unknown error",
    );
  });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}
