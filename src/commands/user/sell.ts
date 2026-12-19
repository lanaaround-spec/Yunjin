import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord.js";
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
  .setName("sell")
  .setDescription("Sell a single card by its code")
  .addStringOption((opt) =>
    opt.setName("card_code").setDescription("Card code to sell").setRequired(true),
  )
  .addIntegerOption((opt) =>
    opt
      .setName("amount")
      .setDescription("How many copies to sell (default 1)")
      .setRequired(false)
      .setMinValue(1),
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();
  const amount = interaction.options.getInteger("amount") || 1;
  const userId = interaction.user.id;

  const user = await getOrCreateUser(userId);

  const { data: inv } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", userId)
    .eq("card_code", cardCode)
    .single();

  if (!inv || inv.quantity < amount) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have enough copies of \`${cardCode}\`.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const { data: card } = await supabase
    .from("cards")
    .select("*")
    .eq("card_code", cardCode)
    .single();

  if (!card) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card not found.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  const pricePerCard = SELL_PRICES[String(card.rarity)] || 100;
  const totalBerries = pricePerCard * amount;

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("sell_confirm")
      .setLabel("Confirm Sell")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("sell_cancel")
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberry} Confirm Sell`)
    .setDescription(
      `Sell **${amount}x ${card.idol}** (\`${card.card_code}\`)\n` +
        `Rarity: ${card.rarity}\n\n` +
        `You will receive **${totalBerries.toLocaleString()}** berries.\n\nThis cannot be undone.`,
    )
    .setThumbnail(card.image_url);

  const msg = await interaction.reply({
    embeds: [embed],
    components: [row],
    flags: MessageFlags.Ephemeral,
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (i) => i.user.id === userId,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "sell_cancel") {
      await i.update({ content: "Sell cancelled.", embeds: [], components: [] });
      collector.stop();
      return;
    }

    // Remove cards
    if (inv.quantity === amount) {
      await supabase.from("inventory").delete().eq("id", inv.id);
    } else {
      await supabase
        .from("inventory")
        .update({ quantity: inv.quantity - amount })
        .eq("id", inv.id);
    }

    await updateUser(userId, { berries: user.berries + totalBerries });

    await i.update({
      content:
        `${EMOJIS.strawberryA1} Sold **${amount}x ${card.idol}**!\n` +
        `Received **${totalBerries.toLocaleString()}** berries.\n` +
        `New balance: **${(user.berries + totalBerries).toLocaleString()}**`,
      embeds: [],
      components: [],
    });
    collector.stop();
  });

  collector.on("end", async (collected) => {
    if (collected.size === 0) {
      await interaction.editReply({ content: "Sell timed out.", embeds: [], components: [] }).catch(() => {});
    }
  });
}
