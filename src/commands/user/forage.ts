import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../../utils/economy";
import { getCooldownMultiplier, getRemainingCooldown } from "../../../utils/cooldowns";
import { EMOJIS, COOLDOWNS } from "../../../config";

export const data = new SlashCommandBuilder()
  .setName("forage")
  .setDescription("Explore the woods and forage for rare berries");

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  const user = await getOrCreateUser(userId);

  const multiplier = getCooldownMultiplier(interaction);
  const remaining = getRemainingCooldown(user.last_forage, COOLDOWNS.forage, multiplier);

  if (remaining > 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can forage again in **${formatTime(remaining)}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  // Higher rewards than gather
  const berriesEarned = Math.floor(Math.random() * (14000 - 8000 + 1)) + 8000; // 8,000 – 14,000
  const newBalance = user.berries + berriesEarned;

  await updateUser(userId, {
    berries: newBalance,
    last_forage: new Date().toISOString(),
  });

  const discoveries = [
    "You wandered deep into the forest and found a hidden berry grove!",
    "A mysterious path led you to a glowing patch of rare berries.",
    "You followed the sound of rustling leaves and discovered a secret clearing full of berries.",
    "While exploring an old trail, you stumbled upon a forgotten berry bush bursting with fruit.",
    "A soft breeze guided you to a quiet meadow filled with sparkling berries.",
  ];

  const discovery = discoveries[Math.floor(Math.random() * discoveries.length)];

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Foraging Successful!`)
    .setDescription(
      `${discovery}\n\nYou collected **${berriesEarned.toLocaleString()}** berries!`
    )
    .setFooter({
      text: `New balance: ${newBalance.toLocaleString()} berries`,
    });

  await interaction.reply({ embeds: [embed] });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}
