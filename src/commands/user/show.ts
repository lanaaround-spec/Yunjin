import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { formatRarity } from "../../utils/rarity";
import { resolveCardImageUrl } from "../../utils/card-images";

export const data = new SlashCommandBuilder()
  .setName("show")
  .setDescription("Show a card by its card code")
  .addStringOption((opt) =>
    opt
      .setName("card_code")
      .setDescription("The card code")
      .setRequired(true),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const cardCode = interaction.options
    .getString("card_code", true)
    .trim()
    .toUpperCase();

  try {
    const { data: card, error } = await supabase
      .from("cards")
      .select("*")
      .eq("card_code", cardCode)
      .single();

    if (error || !card) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} Card \`${cardCode}\` not found.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    const imageUrl = resolveCardImageUrl(card.image_url);

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(card.idol)
      .setDescription(
        `**Group:** ${card.group}\n` +
        `**Era:** ${card.era || "—"}\n` +
        `**Rarity:** ${formatRarity(card.rarity)}\n` +
        `**Code:** \`${card.card_code}\`` +
        (card.designer ? `\n**Designer:** ${card.designer}` : ""),
      )
      .setFooter({ text: "Yunjin Card Bot" });

    if (imageUrl.startsWith("https://") || imageUrl.startsWith("http://")) {
      embed.setImage(imageUrl);
    }

    await interaction.reply({ embeds: [embed] });
  } catch (error) {
    console.error("[SHOW] Command failed:", error);

    const message =
      `${EMOJIS.strawberry} I couldn't show that card. Please try again.`;

    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({
        content: message,
        flags: MessageFlags.Ephemeral,
      }).catch(() => {});
    } else {
      await interaction.reply({
        content: message,
        flags: MessageFlags.Ephemeral,
      }).catch(() => {});
    }
  }
}
