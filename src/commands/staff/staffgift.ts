import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { config, EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("staffgift")
  .setDescription("Gift a card to a user (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to receive the card").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Card code to gift").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt.setName("amount").setDescription("How many to gift (default 1)").setRequired(false).setMinValue(1)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.owners.includes(interaction.user.id)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const target = interaction.options.getUser("user", true);
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();
  const amount = interaction.options.getInteger("amount") || 1;

  await getOrCreateUser(target.id);

  // Check card exists
  const { data: card } = await supabase
    .from("cards")
    .select("idol, card_code")
    .eq("card_code", cardCode)
    .single();

  if (!card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card \`${cardCode}\` not found.`,
      ephemeral: true,
    });
  }

  // Add to target inventory
  const { data: existing } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", target.id)
    .eq("card_code", cardCode)
    .single();

  if (existing) {
    await supabase
      .from("inventory")
      .update({ quantity: existing.quantity + amount })
      .eq("id", existing.id);
  } else {
    await supabase.from("inventory").insert({
      user_id: target.id,
      card_code: cardCode,
      quantity: amount,
    });
  }

  await interaction.reply({
    content: `${EMOJIS.strawberryA1} Successfully gifted **${amount}x ${card.idol}** (\`${card.card_code}\`) to **${target.username}**.`,
    ephemeral: true,
  });
}