import { createClient } from "@supabase/supabase-js";
import { loadImage } from "@napi-rs/canvas"; // only if you already have it
import fetch from "node-fetch"; // or use global fetch if Node 18+

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!; // must be service role key

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

async function migrate() {
  console.log("Fetching all cards...");

  const { data: cards, error } = await supabase
    .from("cards")
    .select("id, card_code, image_url, idol, group");

  if (error || !cards) {
    console.error("Failed to fetch cards:", error);
    return;
  }

  console.log(`Found ${cards.length} cards. Starting migration...\n`);

  let success = 0;
  let failed = 0;

  for (const card of cards) {
    const oldUrl = card.image_url;

    if (!oldUrl || oldUrl.includes("supabase.co/storage")) {
      // Already migrated or no URL
      continue;
    }

    try {
      console.log(`Processing: ${card.idol} (${card.group}) - ${card.card_code}`);

      // Download the image
      const response = await fetch(oldUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const buffer = Buffer.from(await response.arrayBuffer());

      // Upload to new bucket
      const fileName = `${card.card_code}.png`;

      const { error: uploadError } = await supabase.storage
        .from("cards")
        .upload(fileName, buffer, {
          contentType: "image/png",
          upsert: true,
        });

      if (uploadError) {
        throw uploadError;
      }

      // Get public URL
      const { data } = supabase.storage.from("cards").getPublicUrl(fileName);
      const newUrl = data.publicUrl;

      // Update database
      const { error: updateError } = await supabase
        .from("cards")
        .update({ image_url: newUrl })
        .eq("id", card.id);

      if (updateError) {
        throw updateError;
      }

      console.log(`  ✅ Migrated → ${newUrl}`);
      success++;
    } catch (err: any) {
      console.log(`  ❌ Failed: ${err.message}`);
      failed++;
    }
  }

  console.log("\n========== DONE ==========");
  console.log(`Successfully migrated: ${success}`);
  console.log(`Failed: ${failed}`);
}

migrate();
