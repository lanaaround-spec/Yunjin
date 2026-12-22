import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
  AttachmentBuilder,
} from "discord.js";
import { COOLDOWNS, EMOJIS } from "../../config";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { getCooldownMultiplier, getRemainingCooldown } from "../../utils/cooldowns";
import { supabase } from "../../utils/supabase";
import { mergeCards } from "../../utils/cards";
import { addCardsToInventory, formatCopyTotals } from "../../utils/card-inventory";
import type { Card } from "../../types";

const MONTHLY_REWARD = 50_000;
const usersClaimingMonthly = new Set<string>();

export const data = new SlashCommandBuilder()
  .setName("monthly")
  .setDescription("Claim your monthly reward of 50,000 berries + 5 Rarity 5 cards");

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
    const multiplier = getCooldownMultiplier(interaction);
    const remaining = getRemainingCooldown(
      user.last_monthly,
      COOLDOWNS.monthly,
      multiplier
    );

    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} Your next monthly reward is available in **${formatTime(remaining)}**.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();

    // Get all Rarity 5 cards
    const { data: rarity5Cards, error } = await supabase
      .from("cards")
      .select("*")
      .eq("rarity", 5)
      .eq("droppable", true);

    if (error || !rarity5Cards || rarity5Cards.length === 0) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} No Rarity 5 cards available right now. Please try again later.`,
      });
    }

    // Pick 5 random Rarity 5 cards (with possible duplicates)
    const chosen: Card[] = [];
    for (let i = 0; i < 5; i++) {
      const card = rarity5Cards[Math.floor(Math.random() * rarity5Cards.length)];
      chosen.push(card as Card);
    }

    // Add cards to inventory
    const copyTotals = await addCardsToInventory(userId, chosen);

    // Give berries
    const newBalance = user.berries + MONTHLY_REWARD;
    await updateUser(userId, {
      berries: newBalance,
      last_monthly: new Date().toISOString(),
    });

    // Create image of the 5 cards
    const buffer = await mergeCards(chosen);
    const attachment = new AttachmentBuilder(buffer, { name: "monthly.png" });

    const cardList = chosen
      .map(
        (c) =>
          `• **${c.idol}** (\`${c.card_code}\`) • ${c.era || "Unknown"} • R5`
      )
      .join("\n");

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA5} Monthly Reward Claimed!`)
      .setDescription(
        `${EMOJIS.strawberry} You received **${MONTHLY_REWARD.toLocaleString()}** berries\n` +
          `+ **5 Rarity 5 cards**:\n\n${cardList}\n\n` +
          formatCopyTotals(chosen, copyTotals)
      )
      .setImage("attachment://monthly.png")
      .setFooter({
        text: `New balance: ${newBalance.toLocaleString()} berries`,
      });

    await interaction.editReply({
      embeds: [embed],
      files: [attachment],
    });
  } catch (error) {
    console.error(
      "Could not claim monthly reward:",
      error instanceof Error ? error.message : "Unknown error"
    );

    const msg = `${EMOJIS.strawberry} I couldn't claim your monthly reward. Please try again later.`;

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ content: msg }).catch(() => {});
    } else {
      await interaction
        .reply({ content: msg, flags: MessageFlags.Ephemeral })
        .catch(() => {});
    }
  } finally {
    usersClaimingMonthly.delete(userId);
  }
}

function formatTime(ms: number): string {
  const totalMinutes = Math.ceil(ms / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return `${days}d ${hours}h ${minutes}m`;
}
