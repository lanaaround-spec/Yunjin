import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder, MessageFlags } from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { supabase } from "../../utils/supabase";
import { EMOJIS, COOLDOWNS } from "../../config";
import { formatRarity } from "../../utils/rarity";
import { addCardsToInventory, formatCopyTotals } from "../../utils/card-inventory";
import type { Card } from "../../types";

export const data = new SlashCommandBuilder()
  .setName("daily")
  .setDescription("Claim your daily reward (1 card + berries)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  // Cooldown check
  if (user.last_daily) {
    const remaining = new Date(user.last_daily).getTime() + COOLDOWNS.daily - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can claim daily again in **${formatTime(remaining)}**!`,
        ephemeral: true,
      });
    }
  }

  await interaction.deferReply();

  // Calculate streak
  let newStreak = 1;
  if (user.last_daily) {
    const lastDaily = new Date(user.last_daily).getTime();
    const hoursSince = (Date.now() - lastDaily) / (1000 * 60 * 60);

    // If claimed within the last 48 hours, continue streak
    if (hoursSince < 48) {
      newStreak = user.daily_streak + 1;
    }
  }

  // Berries: starts at 500, +50 per streak day (capped optionally)
  const berriesReward = 500 + (newStreak - 1) * 50;

  // Get 1 random droppable card
  const { data: cards } = await supabase
    .from("cards")
    .select("*")
    .eq("droppable", true);

  const chosenCard =
    cards && cards.length > 0
      ? (cards[Math.floor(Math.random() * cards.length)] as Card)
      : null;
  let cardMsg = "No cards available yet.";
  let copyTotals: Map<string, number> | undefined;

  if (chosenCard) {
    copyTotals = await addCardsToInventory(user.id, [chosenCard]);

    cardMsg =
      `**${chosenCard.idol}** (\`${chosenCard.card_code}\`)\n` +
      `Rarity: ${formatRarity(chosenCard.rarity)}`;
  }

  // Update user
  await updateUser(user.id, {
    berries: user.berries + berriesReward,
    daily_streak: newStreak,
    last_daily: new Date().toISOString(),
  });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA3} Daily Reward Claimed!`)
    .setDescription(
      `${EMOJIS.strawberry} **+${berriesReward.toLocaleString()}** berries\n` +
      `Card: ${cardMsg}\n\n` +
      `Current streak: **${newStreak}** day${newStreak > 1 ? "s" : ""}`
    )
    .setFooter({ text: `New balance: ${(user.berries + berriesReward).toLocaleString()} berries` });

  if (chosenCard) embed.setImage(chosenCard.image_url);

  await interaction.editReply({ embeds: [embed] });

  if (chosenCard && copyTotals) {
    await interaction
      .followUp({
        content: formatCopyTotals([chosenCard], copyTotals),
        flags: interaction.inGuild() ? MessageFlags.Ephemeral : undefined,
      })
      .catch((error) => {
        console.error("Could not send the private daily card total:", error);
      });
  }
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${hours}h ${minutes}m`;
}