import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";
import { formatRarity } from "../../utils/rarity";

export const data = new SlashCommandBuilder()
  .setName("inventory")
  .setDescription("View your card inventory")
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Filter by idol").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Filter by group").setRequired(false)
  )
  .addIntegerOption((opt) =>
    opt.setName("rarity").setDescription("Filter by rarity level (1–5)").setRequired(false)
      .setMinValue(1)
      .setMaxValue(5)
  )
  .addUserOption((opt) =>
    opt.setName("user").setDescription("View another user's inventory").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user") || interaction.user;
  const idolFilter = interaction.options.getString("idol");
  const groupFilter = interaction.options.getString("group");
  const rarityFilter = interaction.options.getInteger("rarity");

  await getOrCreateUser(target.id); // ensure user exists

  // Get inventory with card details
  let query = supabase
    .from("inventory")
    .select(`
      quantity,
      cards (
        card_code,
        idol,
        group,
        era,
        rarity,
        image_url
      )
    `)
    .eq("user_id", target.id);

  const { data: inv, error } = await query;

  if (error || !inv || inv.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} ${target.id === interaction.user.id ? "Your" : `${target.username}'s`} inventory is empty.`,
      ephemeral: true,
    });
  }

  // Filter
  let filtered = inv.filter((item: any) => item.cards);
  if (idolFilter) {
    filtered = filtered.filter((item: any) =>
      item.cards.idol.toLowerCase().includes(idolFilter.toLowerCase())
    );
  }
  if (groupFilter) {
    filtered = filtered.filter((item: any) =>
      item.cards.group.toLowerCase().includes(groupFilter.toLowerCase())
    );
  }
  if (rarityFilter) {
    filtered = filtered.filter((item: any) =>
      Number(item.cards.rarity) === rarityFilter
    );
  }

  if (filtered.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} No cards match your filters.`,
      ephemeral: true,
    });
  }

  // Sort by rarity then idol
  filtered.sort((a: any, b: any) => {
    const rA = Number(a.cards.rarity) || 0;
    const rB = Number(b.cards.rarity) || 0;
    if (rB !== rA) return rB - rA;
    return a.cards.idol.localeCompare(b.cards.idol);
  });

  const totalCards = filtered.reduce((sum: number, item: any) => sum + item.quantity, 0);
  const uniqueCards = filtered.length;

  const lines = filtered.slice(0, 20).map((item: any) => {
    const c = item.cards;
    return `**${c.idol}** \`${c.card_code}\` ×${item.quantity} • ${formatRarity(c.rarity)}`;
  });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setAuthor({
      name: `${target.username}'s Inventory`,
      iconURL: target.displayAvatarURL(),
    })
    .setDescription(lines.join("\n"))
    .setFooter({
      text: `Showing ${Math.min(filtered.length, 20)}/${uniqueCards} unique • ${totalCards} total cards`,
    });

  await interaction.reply({ embeds: [embed] });
}