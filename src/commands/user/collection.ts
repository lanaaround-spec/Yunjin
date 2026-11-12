import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("collection")
  .setDescription("View your collection progress")
  .addStringOption((opt) =>
    opt.setName("type")
      .setDescription("What to check progress for")
      .setRequired(true)
      .addChoices(
        { name: "Group", value: "group" },
        { name: "Idol", value: "idol" },
        { name: "Era", value: "era" }
      )
  )
  .addStringOption((opt) =>
    opt.setName("name").setDescription("Name of the group / idol / era").setRequired(true)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const type = interaction.options.getString("type", true);
  const name = interaction.options.getString("name", true);
  const userId = interaction.user.id;

  await getOrCreateUser(userId);

  // Get all cards matching the filter
  let cardQuery = supabase.from("cards").select("card_code, idol, group, era, rarity");

  if (type === "group") cardQuery = cardQuery.ilike("group", name);
  if (type === "idol") cardQuery = cardQuery.ilike("idol", name);
  if (type === "era") cardQuery = cardQuery.ilike("era", name);

  const { data: allCards, error } = await cardQuery;

  if (error || !allCards || allCards.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} No cards found for that ${type}.`,
      ephemeral: true,
    });
  }

  // Get user's owned cards
  const { data: owned } = await supabase
    .from("inventory")
    .select("card_code, quantity")
    .eq("user_id", userId);

  const ownedCodes = new Set((owned || []).map((o) => o.card_code));
  const ownedCount = allCards.filter((c) => ownedCodes.has(c.card_code)).length;
  const total = allCards.length;
  const percent = Math.round((ownedCount / total) * 100);

  const missing = allCards
    .filter((c) => !ownedCodes.has(c.card_code))
    .slice(0, 15)
    .map((c) => `• **${c.idol}** \`${c.card_code}\` (${c.rarity})`);

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Collection Progress`)
    .setDescription(
      `**${type.charAt(0).toUpperCase() + type.slice(1)}:** ${name}\n` +
      `Progress: **${ownedCount}/${total}** (${percent}%)\n\n` +
      (missing.length > 0
        ? `**Missing:**\n${missing.join("\n")}`
        : `${EMOJIS.strawberryA1} You own every card!`)
    )
    .setFooter({ text: "Yunjin Card Bot" });

  await interaction.reply({ embeds: [embed] });
}