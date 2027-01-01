import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";
import { hasStaffRole } from "../../utils/permissions";

export const data = new SlashCommandBuilder()
  .setName("guessadmin")
  .setDescription("Manage guess the idol/group entries (Staff only)")
  .addSubcommand((sub) =>
    sub
      .setName("add")
      .setDescription("Add a new guess entry")
      .addStringOption((opt) =>
        opt
          .setName("type")
          .setDescription("Idol or Group")
          .setRequired(true)
          .addChoices(
            { name: "Idol", value: "idol" },
            { name: "Group", value: "group" }
          )
      )
      .addStringOption((opt) =>
        opt.setName("name").setDescription("Name of the idol/group").setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName("image_url").setDescription("Image URL (optional)").setRequired(false)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("remove")
      .setDescription("Remove a guess entry")
      .addStringOption((opt) =>
        opt.setName("name").setDescription("Exact name to remove").setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub.setName("list").setDescription("List all custom guess entries")
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!hasStaffRole(interaction)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const sub = interaction.options.getSubcommand();

  // ADD
  if (sub === "add") {
    const type = interaction.options.getString("type", true);
    const name = interaction.options.getString("name", true);
    const image_url = interaction.options.getString("image_url");

    const { error } = await supabase.from("guess_entries").insert({
      name,
      type,
      image_url,
    });

    if (error) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} Failed to add entry: \`${error.message}\``,
        ephemeral: true,
      });
    }

    return interaction.reply({
      content: `${EMOJIS.strawberryA1} Added **${name}** as a **${type}** entry!`,
      ephemeral: true,
    });
  }

  // REMOVE
  if (sub === "remove") {
    const name = interaction.options.getString("name", true);

    const { error, count } = await supabase
      .from("guess_entries")
      .delete({ count: "exact" })
      .ilike("name", name);

    if (error) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} Failed to remove: \`${error.message}\``,
        ephemeral: true,
      });
    }

    return interaction.reply({
      content:
        count && count > 0
          ? `${EMOJIS.strawberryA1} Removed **${name}**.`
          : `${EMOJIS.strawberry} No entry found with that name.`,
      ephemeral: true,
    });
  }

  // LIST
  if (sub === "list") {
    const { data: entries, error } = await supabase
      .from("guess_entries")
      .select("*");

    if (error) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} Failed to fetch entries: \`${error.message}\``,
        ephemeral: true,
      });
    }

    if (!entries || entries.length === 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} No custom guess entries yet.`,
        ephemeral: true,
      });
    }

    const idols = entries
      .filter((e: any) => e.type === "idol")
      .map((e: any) => e.name)
      .filter(Boolean);

    const groups = entries
      .filter((e: any) => e.type === "idol")
      .map((e: any) => e.name)
      .filter(Boolean);

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle("Custom Guess Entries")
      .addFields(
        {
          name: `Idols (${idols.length})`,
          value: idols.length > 0 ? idols.join(", ").slice(0, 1000) : "None",
        },
        {
          name: `Groups (${groups.length})`,
          value: groups.length > 0 ? groups.join(", ").slice(0, 1000) : "None",
        }
      );

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
}
