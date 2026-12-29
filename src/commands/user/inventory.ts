import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  AttachmentBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { mergeCards } from "../../utils/cards";
import { EMOJIS } from "../../config";
import { Card } from "../../types";

const CARDS_PER_PAGE = 5;

export const data = new SlashCommandBuilder()
  .setName("inventory")
  .setDescription("View your card inventory")
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Filter by idol").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Filter by group").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("rarity").setDescription("Filter by rarity").setRequired(false)
  )
  .addUserOption((opt) =>
    opt.setName("user").setDescription("View another user's inventory").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user") || interaction.user;
  const idolFilter = interaction.options.getString("idol");
  const groupFilter = interaction.options.getString("group");
  const rarityFilter = interaction.options.getString("rarity");

  await getOrCreateUser(target.id);
  await interaction.deferReply();

  const { data: inv, error } = await supabase
    .from("inventory")
    .select(`
      quantity,
      card_code,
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

  if (error || !inv || inv.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} ${
        target.id === interaction.user.id ? "Your" : `${target.username}'s`
      } inventory is empty.`,
    });
  }

  // Normalize the related card, which Supabase may return as an object or array.
  let filtered = inv.flatMap((item: any) => {
    const card = Array.isArray(item.cards) ? item.cards[0] : item.cards;
    return card ? [{ ...item, card: card as Card }] : [];
  });

  if (idolFilter) {
  const idolNames = idolFilter
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);

  filtered = filtered.filter((item: any) => {
    const idol = item.card.idol.toLowerCase();
    return idolNames.some((name) => idol.includes(name));
  });
}
  if (groupFilter) {
    filtered = filtered.filter((item: any) =>
      item.card.group.toLowerCase().includes(groupFilter.toLowerCase())
    );
  }
  if (rarityFilter) {
  const rarityNum = parseInt(rarityFilter);
  if (!isNaN(rarityNum)) {
    filtered = filtered.filter(
      (item: any) => Number(item.card.rarity) === rarityNum
    );
  }
}

  if (filtered.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} No cards match your filters.`,
    });
  }

  // Sort by rarity (5 → 1), then by idol name
  filtered.sort((a: any, b: any) => {
    const rA = parseInt(a.card.rarity) || 0;
    const rB = parseInt(b.card.rarity) || 0;
    if (rB !== rA) return rB - rA;
    return a.card.idol.localeCompare(b.card.idol);
  });

  const totalCards = filtered.reduce((sum: number, item: any) => sum + item.quantity, 0);
  const totalPages = Math.ceil(filtered.length / CARDS_PER_PAGE);
  let currentPage = 0;

  const generatePage = async (page: number) => {
    const start = page * CARDS_PER_PAGE;
    const pageItems = filtered.slice(start, start + CARDS_PER_PAGE);

    const lines = pageItems.map((item: any, index: number) => {
      const c = item.card as Card;
      const eraLabel = c.era?.trim() || "Not set";
      return (
        `**${start + index + 1}.** **${c.idol}** \`${c.card_code}\` ×${item.quantity} ` +
        `• R${c.rarity} • Era: ${eraLabel}`
      );
    });

    const cardsForImage: Card[] = pageItems.map((item: any) => item.card);

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setAuthor({
        name: `${target.username}'s Inventory`,
        iconURL: target.displayAvatarURL(),
      })
      .setDescription(lines.join("\n"))
      .setFooter({
        text: `Page ${page + 1}/${totalPages} • ${filtered.length} unique • ${totalCards} total cards`,
      });

    const files: AttachmentBuilder[] = [];

    if (cardsForImage.length > 0) {
      try {
        const buffer = await mergeCards(cardsForImage, "horizontal");
        const attachment = new AttachmentBuilder(buffer, { name: "inventory.png" });
        files.push(attachment);
        embed.setImage("attachment://inventory.png");
      } catch (err) {
        console.error("Failed to merge inventory images:", err);
      }
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("inv_prev")
        .setLabel("Previous")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId("inv_next")
        .setLabel("Next")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    );

    return {
      embed,
      files,
      components: totalPages > 1 ? [row] : [],
    };
  };

  // Send first page
  const initial = await generatePage(currentPage);

  const message = await interaction.editReply({
    embeds: [initial.embed],
    files: initial.files,
    components: initial.components,
  });

  if (totalPages <= 1) return;

  // Button collector
  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120_000, // 2 minutes
    filter: (i) => i.user.id === interaction.user.id,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "inv_prev" && currentPage > 0) {
      currentPage--;
    } else if (i.customId === "inv_next" && currentPage < totalPages - 1) {
      currentPage++;
    } else {
      return i.deferUpdate();
    }

    await i.deferUpdate();

    const pageData = await generatePage(currentPage);

    await interaction.editReply({
      embeds: [pageData.embed],
      files: pageData.files,
      components: pageData.components,
    });
  });

  collector.on("end", async () => {
    await interaction.editReply({ components: [] }).catch(() => {});
  });
}
