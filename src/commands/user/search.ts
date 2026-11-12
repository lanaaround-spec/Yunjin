import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("search")
  .setDescription("Search for cards in the database")
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group name").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("era").setDescription("Era").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("rarity").setDescription("Rarity").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const idol = interaction.options.getString("idol");
  const group = interaction.options.getString("group");
  const era = interaction.options.getString("era");
  const rarity = interaction.options.getString("rarity");

  if (!idol && !group && !era && !rarity) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Please provide at least one search filter.`,
      ephemeral: true,
    });
  }

  let query = supabase.from("cards").select("*");

  if (idol) query = query.ilike("idol", `%${idol}%`);
  if (group) query = query.ilike("group", `%${group}%`);
  if (era) query = query.ilike("era", `%${era}%`);
  if (rarity) query = query.ilike("rarity", rarity);

  const { data: cards, error } = await query.limit(15);

  if (error || !cards || cards.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} No cards found.`,
      ephemeral: true,
    });
  }

  const lines = cards.map(
    (c) => `**${c.idol}** \`${c.card_code}\` • ${c.group} • ${c.rarity}`
  );

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberry} Search Results`)
    .setDescription(lines.join("\n"))
    .setFooter({ text: `Found ${cards.length} card(s)` });

  await interaction.reply({ embeds: [embed] });
}