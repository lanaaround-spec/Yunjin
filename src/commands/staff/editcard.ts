import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { hasStaffRole } from "../../utils/permissions";

export const data = new SlashCommandBuilder()
  .setName("editcard")
  .setDescription("Edit an existing card (Staff only)")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("The card code to edit").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("New idol name").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("New group name").setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt
      .setName("rarity")
      .setDescription("New rarity (1–5)")
      .setRequired(false)
      .setMinValue(1)
      .setMaxValue(5)
  )
  .addStringOption((opt) =>
    opt.setName("image_url").setDescription("New image URL").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("era").setDescription("New era / concept").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("designer").setDescription("New designer name").setRequired(false)
  )
  .addBooleanOption((opt) =>
    opt.setName("droppable").setDescription("Can this card drop?").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!hasStaffRole(interaction)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const card_code = interaction.options.getString("card_code", true);

  // Build the update object only with provided fields
  const updates: any = {};

  const idol = interaction.options.getString("idol");
  const group = interaction.options.getString("group");
  const rarity = interaction.options.getInteger("rarity");
  const image_url = interaction.options.getString("image_url");
  const era = interaction.options.getString("era");
  const designer = interaction.options.getString("designer");
  const droppable = interaction.options.getBoolean("droppable");

  if (idol) updates.idol = idol;
  if (group) updates.group = group;
  if (rarity) updates.rarity = rarity;
  if (image_url) updates.image_url = image_url;
  if (era) updates.era = era;
  if (designer) updates.designer = designer;
  if (droppable !== null) updates.droppable = droppable;

  if (Object.keys(updates).length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You must provide at least one field to update.`,
      ephemeral: true,
    });
  }

  const { data, error } = await supabase
    .from("cards")
    .update(updates)
    .eq("card_code", card_code)
    .select()
    .single();

  if (error || !data) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Failed to edit card: \`${error?.message || "Card not found"}\``,
      ephemeral: true,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Card Updated!`)
    .setThumbnail(data.image_url)
    .addFields(
      { name: "Idol", value: data.idol, inline: true },
      { name: "Group", value: data.group, inline: true },
      { name: "Rarity", value: `⭐ ${data.rarity}`, inline: true },
      { name: "Card Code", value: `\`${data.card_code}\``, inline: true },
      { name: "Era", value: data.era || "Unknown", inline: true },
      { name: "Designer", value: data.designer || "Unknown", inline: true },
      { name: "Droppable", value: data.droppable ? "Yes" : "No", inline: true }
    )
    .setImage(data.image_url)
    .setFooter({ text: `Edited by ${interaction.user.username}` })
    .setTimestamp();

  await interaction.reply({ embeds: [embed] });
}
