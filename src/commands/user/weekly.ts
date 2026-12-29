import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { getCooldownMultiplier, getRemainingCooldown } from "../../utils/cooldowns";
import { supabase } from "../../utils/supabase";
import { EMOJIS, COOLDOWNS } from "../../config";
import { addCardsToInventory, formatCopyTotals } from "../../utils/card-inventory";
import { Card } from "../../types";

const BASE_WEEKLY_REWARD = 10_000;
const WEEKLY_INCREASE = 1_000; // +1k every claim

export const data = new SlashCommandBuilder()
  .setName("weekly")
  .setDescription("Claim your weekly reward (5 cards + increasing berries)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  const multiplier = getCooldownMultiplier(interaction);
  const remaining = getRemainingCooldown(user.last_weekly, COOLDOWNS.weekly, multiplier);

  if (remaining > 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can claim weekly again in **${formatTime(remaining)}**!`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply();

  // How many times they've claimed before
  const claims = user.weekly_claims ?? 0;
  const berriesReward = BASE_WEEKLY_REWARD + claims * WEEKLY_INCREASE;

  // Get 5 random cards
  const { data: cards } = await supabase
    .from("cards")
    .select("*")
    .eq("droppable", true);

  const chosen: Card[] = [];
  if (cards && cards.length > 0) {
    const shuffled = [...cards].sort(() => 0.5 - Math.random());
    chosen.push(...shuffled.slice(0, 5));
  }

  const copyTotals =
    chosen.length > 0
      ? await addCardsToInventory(user.id, chosen)
      : new Map<string, number>();

  await updateUser(user.id, {
    berries: user.berries + berriesReward,
    last_weekly: new Date().toISOString(),
    weekly_claims: claims + 1,
  });

  const cardList =
    chosen.length > 0
      ? chosen.map((c) => `• **${c.idol}** (\`${c.card_code}\`) • R${c.rarity}`).join("\n")
      : "No cards available yet.";

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA4} Weekly Reward Claimed!`)
    .setDescription(
      `${EMOJIS.strawberry} **+${berriesReward.toLocaleString()}** berries\n` +
        `(Base 10,000 + ${claims} × 1,000)\n\n` +
        `**Cards received:**\n${cardList}`
    )
    .setFooter({
      text: `New balance: ${(user.berries + berriesReward).toLocaleString()} berries • Next reward: ${(berriesReward + WEEKLY_INCREASE).toLocaleString()}`,
    });

  await interaction.editReply({ embeds: [embed] });

  if (chosen.length > 0) {
    await interaction
      .followUp({
        content: formatCopyTotals(chosen, copyTotals),
        flags: MessageFlags.Ephemeral,
      })
      .catch(() => {});
  }
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  return `${days}d ${hours}h`;
}
