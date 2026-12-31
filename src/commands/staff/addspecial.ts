import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { hasStaffRole } from "../../utils/permissions";

export const data = new SlashCommandBuilder()
  .setName("addspecial")
  .setDescription("Add a special card (birthday / event) (Staff only)")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Unique card code (e.g. BDAY-CHAE-001)").setRequired(true)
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
    opt
      .setName("emoji")
      .setDescription("Custom emoji for this card (e.g. 🎂 or <:name:id>)")
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("era").setDescription("Era / Event name (optional)").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("designer").setDescription("Designer name (optional)").setRequired(false)
  )
  .addBooleanOption((opt) =>
    opt
      .setName("droppable")
      .setDescription("Can this card drop? (default: false for specials)")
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
  const custom_emoji = interaction.options.getString("emoji", true);
  const era = interaction.options.getString("era") || "Special";
  const designer = interaction.options.getString("designer") || "Unknown";
  const droppable = interaction.options.getBoolean("droppable") ?? false;

  const { error } = await supabase.from("cards").insert({
    card_code,
    idol,
    group,
    era,
    rarity,
    image_url,
    designer,
    droppable,
    custom_emoji,
    is_special: true,
  });

  if (error) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Failed to add special card: \`${error.message}\``,
      ephemeral: true,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${custom_emoji} New Special Card Added!`)
    .setThumbnail(image_url)
    .setDescription(
      `**Idol:** ${idol}\n` +
        `**Group:** ${group}\n` +
        `**Rarity:** ⭐ ${rarity}\n` +
        `**Era/Event:** ${era}\n` +
        `**Designer:** ${designer}\n` +
        `**Droppable:** ${droppable ? "Yes" : "No"}\n` +
        `**Custom Emoji:** ${custom_emoji}\n` +
        `**Card Code:** \`${card_code}\``
    )
    .setFooter({ text: `Added by ${interaction.user.username}` })
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}
