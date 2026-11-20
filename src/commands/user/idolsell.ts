import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

const SELL_PRICES: Record<string, number> = {
  "1": 750,
  "2": 1250,
  "3": 1750,
  "4": 2250,
  "5": 15000,
};

export const data = new SlashCommandBuilder()
  .setName("sellidol")
  .setDescription("Sell cards of a specific idol")
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group filter (optional)").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("rarities").setDescription("Rarities to sell (e.g. 1,2,3 or 1-4)").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const idolName = interaction.options.getString("idol", true);
  const groupFilter = interaction.options.getString("group");
  const raritiesInput = interaction.options.getString("rarities");
  const userId = interaction.user.id;

  const user = await getOrCreateUser(userId);

  const { data: inv } = await supabase
    .from("inventory")
    .select(`id, quantity, card_code, cards (idol, group, rarity)`)
    .eq("user_id", userId);

  if (!inv?.length) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Your inventory is empty.`,
      ephemeral: true,
    });
  }

  const allowedRarities = raritiesInput ? parseRarities(raritiesInput) : null;

  const toSell = inv.filter((item: any) => {
    if (!item.cards) return false;
    if (!item.cards.idol.toLowerCase().includes(idolName.toLowerCase())) return false;
    if (groupFilter && !item.cards.group.toLowerCase().includes(groupFilter.toLowerCase())) return false;
    if (allowedRarities && !allowedRarities.includes(item.cards.rarity)) return false;
    return true;
  });

  if (!toSell.length) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} No matching cards found.`,
      ephemeral: true,
    });
  }

  let totalBerries = 0;
  let totalCards = 0;

  for (const item of toSell as any[]) {
    const price = SELL_PRICES[item.cards.rarity] || 100;
    totalBerries += price * item.quantity;
    totalCards += item.quantity;
    await supabase.from("inventory").delete().eq("id", item.id);
  }

  await updateUser(userId, { berries: user.berries + totalBerries });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberry} Idol Sold!`)
    .setDescription(
      `Sold **${totalCards}** cards of **${idolName}**` +
        (groupFilter ? `\nGroup filter: ${groupFilter}` : "") +
        (allowedRarities ? `\nRarities: ${allowedRarities.join(", ")}` : "") +
        `\n\nReceived: **${totalBerries.toLocaleString()}** berries`
    )
    .setFooter({
      text: `New balance: ${(user.berries + totalBerries).toLocaleString()} berries`,
    });

  await interaction.reply({ embeds: [embed] });
}

function parseRarities(input: string): string[] {
  const result: string[] = [];
  for (const part of input.split(",").map((p) => p.trim())) {
    if (part.includes("-")) {
      const [start, end] = part.split("-").map(Number);
      for (let i = start; i <= end; i++) result.push(i.toString());
    } else {
      result.push(part);
    }
  }
  return result;
}