import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { uploadToR2 } from "../../utils/r2";
import { EMOJIS } from "../../config";

const SUPABASE_URL = "https://zaybgpaegvlwokobqlfr.supabase.co";
const STORAGE_BASE = `${SUPABASE_URL}/storage/v1/object/public/cards`;

export const data = new SlashCommandBuilder()
  .setName("migrate-to-r2")
  .setDescription("Migrate all card images to Cloudflare R2 (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.reply({
    content: `${EMOJIS.strawberry} Working On It Lana.`,
  });

  try {
    const { data: cards, error } = await supabase
      .from("cards")
      .select("card_code, image_url")
      .not("image_url", "is", null);

    if (error || !cards) {
      return interaction.followUp({
        content: `${EMOJIS.strawberry} Failed to fetch cards: ${error?.message}`,
      });
    }

    let success = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const card of cards) {
      try {
        // Skip if already on R2
        if (
          card.image_url.includes("r2.dev") ||
          card.image_url.includes("r2.cloudflarestorage.com")
        ) {
          success++;
          continue;
        }

        // Fix relative paths
        let imageUrl = card.image_url;
        if (imageUrl.startsWith("/")) {
          imageUrl = `${STORAGE_BASE}${imageUrl}`;
        }

        const response = await fetch(imageUrl);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const arrayBuffer = await response.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const fileName = `${card.card_code}.png`;

        const newUrl = await uploadToR2(buffer, fileName, "image/png");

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

    let result =
      `${EMOJIS.strawberry} **Migration finished!**\n\n` +
      `✅ Success: **${success}**\n` +
      `❌ Failed: **${failed}**`;

    if (errors.length > 0) {
      result += `\n\n**First errors:**\n\`\`\`\n${errors.slice(0, 8).join("\n")}\n\`\`\``;
    }

    try {
      await interaction.user.send(result);
    } catch {
      await interaction.followUp(result);
    }

    await interaction.followUp({
      content: `${EMOJIS.strawberry} Migration complete! Check your DMs for the full results.`,
    });
  } catch (error) {
    console.error("Migration failed:", error);
    await interaction.followUp({
      content: `${EMOJIS.strawberry} Migration crashed. Check the logs.`,
    });
  }
}
