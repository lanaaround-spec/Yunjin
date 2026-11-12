import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { supabase } from "../../utils/supabase";
import { config, EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("deletecard")
  .setDescription("Delete a card from the database (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Card code to delete").setRequired(true)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.owners.includes(interaction.user.id)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const cardCode = interaction.options.getString("card_code", true).toUpperCase();

  // Check if card exists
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

  // Delete from inventory first (optional but cleaner)
  await supabase.from("inventory").delete().eq("card_code", cardCode);

  // Delete the card
  const { error } = await supabase.from("cards").delete().eq("card_code", cardCode);

  if (error) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Failed to delete card: \`${error.message}\``,
      ephemeral: true,
    });
  }

  await interaction.reply({
    content: `${EMOJIS.strawberryA1} Successfully deleted **${card.idol}** (\`${card.card_code}\`) and removed it from all inventories.`,
    ephemeral: true,
  });
}