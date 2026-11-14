import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("idolgift")
  .setDescription("Gift cards of a specific idol")
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to gift to").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group filter (optional, useful for same names)").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("rarities").setDescription("Rarities to include (e.g. 1,2,3 or 1-4)").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user", true);
  const idolName = interaction.options.getString("idol", true);
  const groupFilter = interaction.options.getString("group");
  const raritiesInput = interaction.options.getString("rarities");
  const senderId = interaction.user.id;

  if (target.id === senderId) {
    return interaction.reply({ content: `${EMOJIS.strawberry} You can't gift to yourself.`, ephemeral: true });
  }
  if (target.bot) {
    return interaction.reply({ content: `${EMOJIS.strawberry} You can't gift to bots.`, ephemeral: true });
  }

  await getOrCreateUser(senderId);
  await getOrCreateUser(target.id);

  const { data: inv } = await supabase
    .from("inventory")
    .select(`id, quantity, card_code, cards (idol, group, rarity)`)
    .eq("user_id", senderId);

  if (!inv?.length) {
    return interaction.reply({ content: `${EMOJIS.strawberry} Your inventory is empty.`, ephemeral: true });
  }

  const allowedRarities = raritiesInput ? parseRarities(raritiesInput) : null;

  const toGift = inv.filter((item: any) => {
    if (!item.cards) return false;
    if (!item.cards.idol.toLowerCase().includes(idolName.toLowerCase())) return false;
    if (groupFilter && !item.cards.group.toLowerCase().includes(groupFilter.toLowerCase())) return false;
    if (allowedRarities && !allowedRarities.includes(item.cards.rarity)) return false;
    return true;
  });

  if (!toGift.length) {
    return interaction.reply({ content: `${EMOJIS.strawberry} No matching cards found.`, ephemeral: true });
  }

  let totalCards = 0;

  for (const item of toGift) {
    totalCards += item.quantity;
    await supabase.from("inventory").delete().eq("id", item.id);

    const { data: existing } = await supabase
      .from("inventory")
      .select("*")
      .eq("user_id", target.id)
      .eq("card_code", item.card_code)
      .single();

    if (existing) {
      await supabase.from("inventory").update({ quantity: existing.quantity + item.quantity }).eq("id", existing.id);
    } else {
      await supabase.from("inventory").insert({
        user_id: target.id,
        card_code: item.card_code,
        quantity: item.quantity,
      });
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Idol Gift Sent!`)
    .setDescription(
      `Gifted **${totalCards}** cards of **${idolName}** to **${target.username}**` +
      (groupFilter ? `\nGroup filter: ${groupFilter}` : "") +
      (allowedRarities ? `\nRarities: ${allowedRarities.join(", ")}` : "")
    );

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