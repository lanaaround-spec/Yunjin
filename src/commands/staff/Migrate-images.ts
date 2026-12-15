import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { supabase } from "../../utils/supabase";

export const data = new SlashCommandBuilder()
  .setName("migrateimages")
  .setDescription("Migrate card images to permanent Supabase storage (Admin only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator);

export async function execute(interaction: ChatInputCommandInteraction) {
  // Extra safety check
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({
      content: "You need Administrator permission to use this command.",
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  const { data: cards, error } = await supabase
    .from("cards")
    .select("id, card_code, image_url, idol, group");

  if (error || !cards) {
    return interaction.editReply({
      content: `Failed to fetch cards: ${error?.message}`,
    });
  }

  let success = 0;
  let failed = 0;
  let skipped = 0;

  await interaction.editReply({
    content: `Starting migration of ${cards.length} cards... This may take a while.`,
  });

  for (const card of cards) {
    const oldUrl = card.image_url;

    // Skip if already on Supabase
    if (!oldUrl || oldUrl.includes("supabase.co/storage")) {
      skipped++;
      continue;
    }

    try {
      const response = await fetch(oldUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const buffer = Buffer.from(await response.arrayBuffer());
      const fileName = `${card.card_code}.png`;

      const { error: uploadError } = await supabase.storage
        .from("cards")
        .upload(fileName, buffer, {
          contentType: "image/png",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("cards").getPublicUrl(fileName);
      const newUrl = data.publicUrl;

      const { error: updateError } = await supabase
        .from("cards")
        .update({ image_url: newUrl })
        .eq("id", card.id);

      if (updateError) throw updateError;

      success++;
    } catch (err: any) {
      console.error(`Failed ${card.card_code}:`, err.message);
      failed++;
    }
  }

  await interaction.editReply({
    content: `**Migration finished!**\n\n✅ Success: **${success}**\n❌ Failed: **${failed}**\n⏭️ Skipped (already migrated): **${skipped}**`,
  });
}
