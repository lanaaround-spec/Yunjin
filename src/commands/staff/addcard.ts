import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { supabase } from "../../../utils/supabase";
import { config, EMOJIS } from "../../../config";

export const data = new SlashCommandBuilder()
  .setName("addcard")
  .setDescription("Add a new card to the database (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Unique card code (e.g. SKZ-HYJ-001)").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("rarity").setDescription("Rarity").setRequired(true)
      .addChoices(
        { name: "Common", value: "Common" },
        { name: "Rare", value: "Rare" },
        { name: "Epic", value: "Epic" },
        { name: "Legendary", value: "Legendary" }
      )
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
    opt.setName("droppable").setDescription("Can this card drop? (default: true)").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.owners.includes(interaction.user.id)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const card_code = interaction.options.getString("card_code", true);
  const idol = interaction.options.getString("idol", true);
  const group = interaction.options.getString("group", true);
  const rarity = interaction.options.getString("rarity", true);
  const image_url = interaction.options.getString("image_url", true);
  const era = interaction.options.getString("era");
  const designer = interaction.options.getString("designer");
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

  await interaction.reply({
    content: `${EMOJIS.strawberryA1} Successfully added **${idol}** (\`${card_code}\`)!`,
    ephemeral: true,
  });
}