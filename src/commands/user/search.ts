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
import { mergeCards } from "../../utils/cards";
import { EMOJIS } from "../../config";
import { Card } from "../../types";

const CARDS_PER_PAGE = 5;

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
  )
  .addStringOption((opt) =>
    opt
      .setName("code")
      .setDescription("Full or partial card code")
      .setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const idol = interaction.options.getString("idol");
  const group = interaction.options.getString("group");
  const era = interaction.options.getString("era");
  const rarity = interaction.options.getString("rarity");
  const code = interaction.options.getString("code")?.trim();

  if (!idol && !group && !era && !rarity && !code) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Please provide at least one search filter.`,
      ephemeral: true,
    });
  }

  await interaction.deferReply();

  let query = supabase.from("cards").select("*");

  if (idol) query = query.ilike("idol", `%${idol}%`);
  if (group) query = query.ilike("group", `%${group}%`);
  if (era) query = query.ilike("era", `%${era}%`);
  if (rarity) query = query.eq("rarity", rarity);
  if (code) query = query.ilike("card_code", `%${code}%`);

  const { data: cards, error } = await query.order("rarity", { ascending: false });

  if (error || !cards || cards.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} No cards found.`,
    });
  }

  const totalPages = Math.ceil(cards.length / CARDS_PER_PAGE);
  let currentPage = 0;

  const generatePage = async (page: number) => {
    const start = page * CARDS_PER_PAGE;
    const pageCards = cards.slice(start, start + CARDS_PER_PAGE) as Card[];

    const lines = pageCards.map((c, index) => {
      const eraLabel = c.era?.trim() || "Not set";
      return (
        `**${start + index + 1}.** **${c.idol}** \`${c.card_code}\` • ` +
        `${c.group} • R${c.rarity} • Era: ${eraLabel}`
      );
    });

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberry} Search Results`)
      .setDescription(lines.join("\n"))
      .setFooter({
        text: `Page ${page + 1}/${totalPages} • ${cards.length} cards found`,
      });

    const files: AttachmentBuilder[] = [];

    if (pageCards.length > 0) {
      try {
        const buffer = await mergeCards(pageCards, "horizontal");
        const attachment = new AttachmentBuilder(buffer, { name: "search.png" });
        files.push(attachment);
        embed.setImage("attachment://search.png");
      } catch (err) {
        console.error("Failed to merge search images:", err);
      }
    }

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("search_prev")
        .setLabel("Previous")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId("search_next")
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

  // First page
  const initial = await generatePage(currentPage);

  const message = await interaction.editReply({
    embeds: [initial.embed],
    files: initial.files,
    components: initial.components,
  });

  if (totalPages <= 1) return;

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120_000,
    filter: (i) => i.user.id === interaction.user.id,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "search_prev" && currentPage > 0) {
      currentPage--;
    } else if (i.customId === "search_next" && currentPage < totalPages - 1) {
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