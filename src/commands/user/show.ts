import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { formatRarity } from "../../utils/rarity";

export const data = new SlashCommandBuilder()
  .setName("show")
  .setDescription("Show a card by its card code")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("The card code").setRequired(true)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();

  const { data: card, error } = await supabase
    .from("cards")
    .select("*")
    .eq("card_code", cardCode)
    .single();

  if (error || !card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card \`${cardCode}\` not found.`,
      ephemeral: true,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${card.idol}`)
    .setDescription(
      `**Group:** ${card.group}\n` +
      `**Era:** ${card.era || "—"}\n` +
      `**Rarity:** ${formatRarity(card.rarity)}\n` +
      `**Code:** \`${card.card_code}\`` +
      (card.designer ? `\n**Designer:** ${card.designer}` : "")
    )
    .setImage(card.image_url)
    .setFooter({ text: "Yunjin Card Bot" });

  await interaction.reply({ embeds: [embed] });
}