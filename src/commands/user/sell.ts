import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

const SELL_PRICES: Record<string, number> = {
  "1": 750,
  "2": 1250,
  "3": 1750,
  "4": 2250,
  "5": 15000,
};

export const data = new SlashCommandBuilder()
  .setName("sell")
  .setDescription("Sell a card for berries")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Card code to sell").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt.setName("amount").setDescription("How many to sell (default 1)").setRequired(false).setMinValue(1)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();
  const amount = interaction.options.getInteger("amount") || 1;
  const userId = interaction.user.id;

  const user = await getOrCreateUser(userId);

  const { data: inv } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", userId)
    .eq("card_code", cardCode)
    .single();

  if (!inv || inv.quantity < amount) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have enough of \`${cardCode}\`.`,
      ephemeral: true,
    });
  }

  const { data: card } = await supabase
    .from("cards")
    .select("idol, rarity, card_code")
    .eq("card_code", cardCode)
    .single();

  if (!card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card not found.`,
      ephemeral: true,
    });
  }

  const pricePer = SELL_PRICES[card.rarity] || 100;
  const total = pricePer * amount;

  // Remove cards
  if (inv.quantity === amount) {
    await supabase.from("inventory").delete().eq("id", inv.id);
  } else {
    await supabase
      .from("inventory")
      .update({ quantity: inv.quantity - amount })
      .eq("id", inv.id);
  }

  // Add berries
  await updateUser(userId, { berries: user.berries + total });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberry} Card Sold!`)
    .setDescription(
      `Sold **${amount}x ${card.idol}** (\`${card.card_code}\`) • Rarity ${card.rarity}\n` +
      `Received: **${total.toLocaleString()}** berries`
    )
    .setFooter({ text: `New balance: ${(user.berries + total).toLocaleString()} berries` });

  await interaction.reply({ embeds: [embed] });
}