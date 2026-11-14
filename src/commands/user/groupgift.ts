import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("groupgift")
  .setDescription("Gift cards from a specific group")
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to gift to").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group name").setRequired(true)
  )
  .addStringOption((opt) =>
    opt.setName("rarities").setDescription("Rarities to include (e.g. 1,2,3 or 1-4)").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("exclude").setDescription("Members to exclude (comma separated)").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user", true);
  const groupName = interaction.options.getString("group", true);
  const raritiesInput = interaction.options.getString("rarities");
  const excludeInput = interaction.options.getString("exclude");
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
  const excludeList = excludeInput ? excludeInput.split(",").map((n) => n.trim().toLowerCase()) : [];

  const toGift = inv.filter((item: any) => {
    if (!item.cards) return false;
    if (!item.cards.group.toLowerCase().includes(groupName.toLowerCase())) return false;
    if (allowedRarities && !allowedRarities.includes(item.cards.rarity)) return false;
    if (excludeList.some((ex) => item.cards.idol.toLowerCase().includes(ex))) return false;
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
    .setTitle(`${EMOJIS.strawberryA1} Group Gift Sent!`)
    .setDescription(
      `Gifted **${totalCards}** cards from **${groupName}** to **${target.username}**` +
      (allowedRarities ? `\nRarities: ${allowedRarities.join(", ")}` : "") +
      (excludeList.length ? `\nExcluded: ${excludeList.join(", ")}` : "")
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