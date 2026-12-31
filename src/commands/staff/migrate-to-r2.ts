import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { uploadToR2 } from "../../utils/r2";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("migrate-to-r2")
  .setDescription("Migrate all card images to Cloudflare R2 (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const { data: cards, error } = await supabase
      .from("cards")
      .select("card_code, image_url")
      .not("image_url", "is", null);

    if (error || !cards) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} Failed to fetch cards: ${error?.message}`,
      });
    }

    let success = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const card of cards) {
      try {
        // Skip if already on R2
        if (card.image_url.includes("r2.dev") || card.image_url.includes("r2.cloudflarestorage.com")) {
          success++;
          continue;
        }

        // Download the image
        const response = await fetch(card.image_url);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        // Create a clean filename
        const fileName = `${card.card_code}.png`;

        // Upload to R2
        const newUrl = await uploadToR2(buffer, fileName, "image/png");

        // Update database
        const { error: updateError } = await supabase
          .from("cards")
          .update({ image_url: newUrl })
          .eq("card_code", card.card_code);

        if (updateError) {
          throw new Error(updateError.message);
        }

        success++;
      } catch (err) {
        failed++;
        const msg = err instanceof Error ? err.message : "Unknown error";
        errors.push(`${card.card_code}: ${msg}`);
        console.error(`Failed to migrate ${card.card_code}:`, msg);
      }
    }

    let reply =
      `${EMOJIS.strawberry} Migration finished!\n\n` +
      `✅ Success: **${success}**\n` +
      `❌ Failed: **${failed}**`;

    if (errors.length > 0) {
      reply += `\n\n**First errors:**\n\`\`\`\n${errors.slice(0, 5).join("\n")}\n\`\`\``;
    }

    await interaction.editReply({ content: reply });
  } catch (error) {
    console.error("Migration failed:", error);
    await interaction.editReply({
      content: `${EMOJIS.strawberry} Migration crashed. Check the logs.`,
    });
  }
}
