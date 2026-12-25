import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { getCooldownMultiplier, getRemainingCooldown } from "../../utils/cooldowns";
import { supabase } from "../../../utils/supabase";
import { EMOJIS, COOLDOWNS } from "../../../config";
import type { Card } from "../../../types";

export const data = new SlashCommandBuilder()
  .setName("gather")
  .setDescription("Go gardening with one of your favorite cards and gather berries");

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  const user = await getOrCreateUser(userId);

  // Check cooldown
  const multiplier = getCooldownMultiplier(interaction);
  const remaining = getRemainingCooldown(user.last_gather, COOLDOWNS.gather, multiplier);

  if (remaining > 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can gather again in **${formatTime(remaining)}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  // Get showcase cards
  const showcaseCodes = [user.showcase_1, user.showcase_2, user.showcase_3].filter(Boolean);

  if (showcaseCodes.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You need at least **1 favorite card** on your profile to use \`/gather\`.\nUse your showcase slots first!`,
      flags: MessageFlags.Ephemeral,
    });
  }

  // Pick a random favorite
  const chosenCode = showcaseCodes[Math.floor(Math.random() * showcaseCodes.length)];

  const { data: card } = await supabase
    .from("cards")
    .select("*")
    .eq("card_code", chosenCode)
    .maybeSingle();

  if (!card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} One of your favorite cards could not be found.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const typedCard = card as Card;
  const berriesEarned = Math.floor(Math.random() * (7000 - 3000 + 1)) + 3000;
  const newBalance = user.berries + berriesEarned;

  await updateUser(userId, {
    berries: newBalance,
    last_gather: new Date().toISOString(),
  });

  // Fun gardening messages
  const activities = [
    `planted strawberries with **${typedCard.idol}**`,
    `watered the berry bushes while **${typedCard.idol}** supervised`,
    `harvested ripe berries with help from **${typedCard.idol}**`,
    `pulled weeds in the garden alongside **${typedCard.idol}**`,
    `picked fresh berries under the sun with **${typedCard.idol}**`,
  ];

  const activity = activities[Math.floor(Math.random() * activities.length)];

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Gathering Complete!`)
    .setThumbnail(typedCard.image_url)
    .setDescription(
      `You ${activity} and gathered **${berriesEarned.toLocaleString()}** berries!`
    )
    .setFooter({
      text: `New balance: ${newBalance.toLocaleString()} berries`,
    });

  await interaction.reply({ embeds: [embed] });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}
