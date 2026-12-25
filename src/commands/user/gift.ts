import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../../utils/supabase";
import { getOrCreateUser } from "../../../utils/economy";
import { EMOJIS } from "../../../config";

export const data = new SlashCommandBuilder()
  .setName("gift")
  .setDescription("Gift a card to another user")
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to gift to").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Card code to gift").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt.setName("amount").setDescription("How many to gift (default 1)").setRequired(false).setMinValue(1)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user", true);
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();
  const amount = interaction.options.getInteger("amount") || 1;
  const senderId = interaction.user.id;

  if (target.id === senderId) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't gift cards to yourself.`,
      ephemeral: true,
    });
  }

  if (target.bot) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't gift cards to bots.`,
      ephemeral: true,
    });
  }

  await getOrCreateUser(senderId);
  await getOrCreateUser(target.id);

  // Check sender inventory
  const { data: senderInv } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", senderId)
    .eq("card_code", cardCode)
    .single();

  if (!senderInv || senderInv.quantity < amount) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have enough of \`${cardCode}\`.`,
      ephemeral: true,
    });
  }

  // Get card info
  const { data: card } = await supabase
    .from("cards")
    .select("idol, card_code")
    .eq("card_code", cardCode)
    .single();

  if (!card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card not found.`,
      ephemeral: true,
    });
  }

  // Remove from sender
  if (senderInv.quantity === amount) {
    await supabase.from("inventory").delete().eq("id", senderInv.id);
  } else {
    await supabase
      .from("inventory")
      .update({ quantity: senderInv.quantity - amount })
      .eq("id", senderInv.id);
  }

  // Add to target
  const { data: targetInv } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", target.id)
    .eq("card_code", cardCode)
    .single();

  if (targetInv) {
    await supabase
      .from("inventory")
      .update({ quantity: targetInv.quantity + amount })
      .eq("id", targetInv.id);
  } else {
    await supabase.from("inventory").insert({
      user_id: target.id,
      card_code: cardCode,
      quantity: amount,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Gift Sent!`)
    .setDescription(
      `You gifted **${amount}x ${card.idol}** (\`${card.card_code}\`) to **${target.username}**!`
    );

  await interaction.reply({ embeds: [embed] });
}
