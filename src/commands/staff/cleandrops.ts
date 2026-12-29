import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";

const MAX_AGE_HOURS = 24; // Delete drops older than 24 hours

export const data = new SlashCommandBuilder()
  .setName("cleandrops")
  .setDescription("Delete old drop images from storage (staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    // List all files in the drops bucket
    const { data: files, error: listError } = await supabase.storage
      .from("drops")
      .list("", {
        limit: 1000,
        sortBy: { column: "created_at", order: "asc" },
      });

    if (listError) {
      console.error("Failed to list drop files:", listError.message);
      return interaction.editReply({
        content: `${EMOJIS.strawberry} Failed to list drop images.`,
      });
    }

    if (!files || files.length === 0) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} The drops bucket is already empty.`,
      });
    }

    const cutoff = Date.now() - MAX_AGE_HOURS * 60 * 60 * 1000;
    const toDelete: string[] = [];

    for (const file of files) {
      // Supabase returns created_at as ISO string
      const createdAt = file.created_at ? new Date(file.created_at).getTime() : 0;
      if (createdAt < cutoff) {
        toDelete.push(file.name);
      }
    }

    if (toDelete.length === 0) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} No drop images older than ${MAX_AGE_HOURS} hours found.`,
      });
    }

    // Delete in batches of 100 (Supabase limit)
    let deleted = 0;
    for (let i = 0; i < toDelete.length; i += 100) {
      const batch = toDelete.slice(i, i + 100);
      const { error: deleteError } = await supabase.storage
        .from("drops")
        .remove(batch);

      if (deleteError) {
        console.error("Failed to delete batch:", deleteError.message);
      } else {
        deleted += batch.length;
      }
    }

    await interaction.editReply({
      content: `${EMOJIS.strawberry} Deleted **${deleted}** old drop image${deleted === 1 ? "" : "s"} (older than ${MAX_AGE_HOURS}h).`,
    });
  } catch (error) {
    console.error("cleandrops error:", error);
    await interaction.editReply({
      content: `${EMOJIS.strawberry} Something went wrong while cleaning drops.`,
    });
  }
}
