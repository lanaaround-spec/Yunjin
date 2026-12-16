import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { hasStaffRole } from "../../utils/permissions";

export const data = new SlashCommandBuilder()
  .setName("addcard")
  .setDescription("Add a new card to the database (Staff only)")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Unique card code (e.g. SKZ-HYJ-001)").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group name").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt
      .setName("rarity")
      .setDescription("Rarity level (1–5)")
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(5)
  )
  .addStringOption((opt) =>
    opt.setName("image_url").setDescription("Direct image URL").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("era").setDescription("Era / Concept (optional)").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("designer").setDescription("Designer name (optional)").setRequired(false)
  )
  .addBooleanOption((opt) =>
    opt
      .setName("droppable")
      .setDescription("Can this card drop? (default: true)")
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!hasStaffRole(interaction)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const card_code = interaction.options.getString("card_code", true);
  const idol = interaction.options.getString("idol", true);
  const group = interaction.options.getString("group", true);
  const rarity = interaction.options.getInteger("rarity", true);
  const image_url = interaction.options.getString("image_url", true);
  const era = interaction.options.getString("era") || "Unknown";
  const designer = interaction.options.getString("designer") || "Unknown";
  const droppable = interaction.options.getBoolean("droppable") ?? true;

  const { error } = await supabase.from("cards").insert({
    card_code,
    idol,
    group,
    era,
    rarity,
    image_url,
    designer,
    droppable,
  });

  if (error) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Failed to add card: \`${error.message}\``,
      ephemeral: true,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} New Card Added!`)
    .setThumbnail(image_url)
    .addFields(
      { name: "Idol", value: idol, inline: true },
      { name: "Group", value: group, inline: true },
      { name: "Rarity", value: `⭐ ${rarity}`, inline: true },
      { name: "Card Code", value: `\`${card_code}\``, inline: true },
      { name: "Era", value: era, inline: true },
      { name: "Designer", value: designer, inline: true },
      { name: "Droppable", value: droppable ? "Yes" : "No", inline: true }
    )
    .setImage(image_url)
    .setFooter({ text: `Added by ${interaction.user.username}` })
    .setTimestamp();

  await interaction.reply({ embeds: [embed] }); // ← not ephemeral
}
