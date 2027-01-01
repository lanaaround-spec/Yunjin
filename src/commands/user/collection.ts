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
import { createCollectionGrid } from "../../utils/cards";
import { EMOJIS } from "../../config";
import type { Card } from "../../types";

const CARDS_PER_PAGE = 12; // 4x3

export const data = new SlashCommandBuilder()
  .setName("collection")
  .setDescription("View your collection progress for a group, idol, or era")
  .addStringOption((opt) =>
    opt.setName("group").setDescription("Group name").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("idol").setDescription("Idol name").setRequired(false)
  )
  .addStringOption((opt) =>
    opt.setName("era").setDescription("Era / concept name").setRequired(false)
  )
  .addUserOption((opt) =>
    opt.setName("user").setDescription("View another user's collection").setRequired(false)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const groupFilter = interaction.options.getString("group");
  const idolFilter = interaction.options.getString("idol");
  const eraFilter = interaction.options.getString("era");
  const target = interaction.options.getUser("user") || interaction.user;

  if (!groupFilter && !idolFilter && !eraFilter) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Please provide at least a **group**, **idol**, or **era**.`,
      ephemeral: true,
    });
  }

  await interaction.deferReply();
  await getOrCreateUser(target.id);

  // Build query
  let query = supabase.from("cards").select("*");

  if (groupFilter) query = query.ilike("group", `%${groupFilter}%`);
  if (idolFilter) query = query.ilike("idol", `%${idolFilter}%`);
  if (eraFilter) query = query.ilike("era", `%${eraFilter}%`);

  const { data: allCards, error } = await query.order("rarity", {
    ascending: false,
  });

  if (error || !allCards || allCards.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} No cards found for that filter.`,
    });
  }

  // Get user's owned cards
  const { data: inv } = await supabase
    .from("inventory")
    .select("card_code")
    .eq("user_id", target.id);

  const ownedCodes = new Set<string>(
  (inv || []).map((i: { card_code: string }) => i.card_code)
);

  const total = allCards.length;
  const ownedCount = (allCards as Card[]).filter((c: Card) => ownedCodes.has(c.card_code)).length;
  const percent = Math.round((ownedCount / total) * 100);

  // Build title
  const titleParts: string[] = [];
  if (groupFilter) titleParts.push(groupFilter);
  if (idolFilter) titleParts.push(idolFilter);
  if (eraFilter) titleParts.push(eraFilter);
  const title = `${titleParts.join(" • ")} Collection`;

  const totalPages = Math.ceil(allCards.length / CARDS_PER_PAGE);
  let currentPage = 0;

  const generatePage = async (page: number) => {
    const start = page * CARDS_PER_PAGE;
    const pageCards = allCards.slice(start, start + CARDS_PER_PAGE) as Card[];

    const buffer = await createCollectionGrid(pageCards, ownedCodes);
    const attachment = new AttachmentBuilder(buffer, {
      name: "collection.png",
    });

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} ${title}`)
      .setDescription(`Collected: **${ownedCount}/${total}** — **${percent}%**`)
      .setImage("attachment://collection.png")
      .setFooter({
        text: `Page ${page + 1}/${totalPages} • Requested by ${interaction.user.username}`,
      });

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId("col_prev")
        .setLabel("Previous")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId("col_next")
        .setLabel("Next")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1),
    );

    return {
      embed,
      files: [attachment],
      components: totalPages > 1 ? [row] : [],
    };
  };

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
    if (i.customId === "col_prev" && currentPage > 0) currentPage--;
    else if (i.customId === "col_next" && currentPage < totalPages - 1)
      currentPage++;
    else return i.deferUpdate();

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
