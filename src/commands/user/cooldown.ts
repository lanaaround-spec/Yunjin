import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { getOrCreateUser } from "../../utils/economy";
import { getCooldownMultiplier, getRemainingCooldown } from "../../utils/cooldowns";
import { EMOJIS, COOLDOWNS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("cooldown")
  .setDescription("Check your remaining cooldowns");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);
  const multiplier = getCooldownMultiplier(interaction);

  const cooldowns = [
    { name: "Drop", emoji: EMOJIS.strawberryA1, last: user.last_drop, duration: COOLDOWNS.drop },
    { name: "Gather", emoji: "🌿", last: user.last_gather, duration: COOLDOWNS.gather },
    { name: "Forage", emoji: "🪵", last: user.last_forage, duration: COOLDOWNS.forage },
    { name: "Harvest", emoji: EMOJIS.rarity, last: user.last_random_card, duration: COOLDOWNS.randomCard },
    { name: "Pick", emoji: EMOJIS.strawberryA2, last: user.last_pick, duration: COOLDOWNS.pick },
    { name: "Daily", emoji: EMOJIS.strawberryA3, last: user.last_daily, duration: COOLDOWNS.daily },
    { name: "Weekly", emoji: EMOJIS.strawberryA4, last: user.last_weekly, duration: COOLDOWNS.weekly },
    { name: "Monthly", emoji: EMOJIS.strawberryA5, last: user.last_monthly, duration: COOLDOWNS.monthly },
  ];

  const lines = cooldowns.map((cd) => {
    const remaining = getRemainingCooldown(cd.last, cd.duration, multiplier);

    if (remaining <= 0) {
      return `${cd.emoji} **${cd.name}** — Ready!`;
    }

    return `${cd.emoji} **${cd.name}** — ${formatTime(remaining)}`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setAuthor({
      name: `${interaction.user.username}'s Cooldowns`,
      iconURL: interaction.user.displayAvatarURL(),
    })
    .setDescription(lines.join("\n"))
    .setFooter({
      text: multiplier < 1 ? "Boost role active (50% reduced cooldowns)" : "Yunjin Card Bot",
    })
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);

  return parts.join(" ");
}
