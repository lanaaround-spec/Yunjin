import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { supabase } from "../../utils/supabase";
import { EMOJIS, COOLDOWNS } from "../../config";
import { Card } from "../../types";

export const data = new SlashCommandBuilder()
  .setName("weekly")
  .setDescription("Claim your weekly reward (5 cards + 10,000 berries)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  if (user.last_weekly) {
    const remaining = new Date(user.last_weekly).getTime() + COOLDOWNS.weekly - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can claim weekly again in **${formatTime(remaining)}**!`,
        ephemeral: true,
      });
    }
  }

  await interaction.deferReply();

  const berriesReward = 10000;

  // Get 5 random cards
  const { data: cards } = await supabase
    .from("cards")
    .select("*")
    .eq("droppable", true);

  const chosen: Card[] = [];
  if (cards && cards.length > 0) {
    const shuffled = [...cards].sort(() => 0.5 - Math.random());
    chosen.push(...shuffled.slice(0, 5));

    for (const card of chosen) {
      const { data: existing } = await supabase
        .from("inventory")
        .select("*")
        .eq("user_id", user.id)
        .eq("card_code", card.card_code)
        .single();

      if (existing) {
        await supabase
          .from("inventory")
          .update({ quantity: existing.quantity + 1 })
          .eq("id", existing.id);
      } else {
        await supabase.from("inventory").insert({
          user_id: user.id,
          card_code: card.card_code,
          quantity: 1,
        });
      }
    }
  }

  await updateUser(user.id, {
    berries: user.berries + berriesReward,
    last_weekly: new Date().toISOString(),
  });

  const cardList =
    chosen.length > 0
      ? chosen.map((c) => `• **${c.idol}** (\`${c.card_code}\`)`).join("\n")
      : "No cards available yet.";

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA4} Weekly Reward Claimed!`)
    .setDescription(
      `${EMOJIS.strawberry} **+${berriesReward.toLocaleString()}** berries\n\n` +
      `**Cards received:**\n${cardList}`
    )
    .setFooter({ text: `New balance: ${(user.berries + berriesReward).toLocaleString()} berries` });

  await interaction.editReply({ embeds: [embed] });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  return `${days}d ${hours}h`;
}