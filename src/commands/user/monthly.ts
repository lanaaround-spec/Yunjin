import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { COOLDOWNS, EMOJIS } from "../../config";
import { getOrCreateUser, updateUser } from "../../utils/economy";

const MONTHLY_REWARD = 50_000;
const usersClaimingMonthly = new Set<string>();

export const data = new SlashCommandBuilder()
  .setName("monthly")
  .setDescription("Claim your monthly reward of 50,000 berries");

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  if (usersClaimingMonthly.has(userId)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Your monthly reward is already being processed.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  usersClaimingMonthly.add(userId);
  try {
    const user = await getOrCreateUser(userId);
    const remaining = getMonthlyCooldownRemaining(user.last_monthly);
    if (remaining > 0) {
      return interaction.reply({
        content:
          `${EMOJIS.strawberry} Your next monthly reward is available in ` +
          `**${formatTime(remaining)}**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    const newBalance = user.berries + MONTHLY_REWARD;
    await updateUser(userId, {
      berries: newBalance,
      last_monthly: new Date().toISOString(),
    });

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA5} Monthly Reward Claimed!`)
      .setDescription(
        `${EMOJIS.strawberry} You received **${MONTHLY_REWARD.toLocaleString()}** berries.`,
      )
      .setFooter({
        text: `New balance: ${newBalance.toLocaleString()} berries`,
      });

    await interaction.editReply({ embeds: [embed] });
  } catch (error) {
    console.error(
      "Could not claim monthly reward:",
      error instanceof Error ? error.message : "Unknown error",
    );
    if (interaction.deferred || interaction.replied) {
      await interaction
        .editReply({
          content: `${EMOJIS.strawberry} I couldn't claim your monthly reward. Please try again later.`,
        })
        .catch(() => {});
    } else {
      await interaction
        .reply({
          content: `${EMOJIS.strawberry} I couldn't claim your monthly reward. Please try again later.`,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }
  } finally {
    usersClaimingMonthly.delete(userId);
  }
}

export function getMonthlyCooldownRemaining(
  lastMonthly: string | null | undefined,
  now = Date.now(),
): number {
  if (!lastMonthly) return 0;

  const lastClaimAt = new Date(lastMonthly).getTime();
  if (!Number.isFinite(lastClaimAt)) return 0;

  return Math.max(lastClaimAt + COOLDOWNS.monthly - now, 0);
}

function formatTime(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return `${days}d ${hours}h ${minutes}m`;
}
