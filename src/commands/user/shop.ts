import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { supabase } from "../../utils/supabase";
import { mergeCards } from "../../utils/cards";
import { pickWeightedCards } from "../../utils/random";
import { EMOJIS } from "../../config";
import { Card } from "../../types";

const PACKS = [
  {
    id: "chaewon",
    name: "Chaewon Pack",
    price: 2000,
    cards: 1,
    type: "random" as const,
    description: "1 random card",
  },
  {
    id: "kazuha",
    name: "Kazuha Pack",
    price: 7500,
    cards: 5,
    type: "random" as const,
    description: "5 random cards",
  },
  {
    id: "fearnots",
    name: "Fearnots Pack",
    price: 12000,
    cards: 10,
    type: "random" as const,
    description: "10 random cards",
  },
  {
    id: "lsfm",
    name: "LSFM Pack",
    price: 9000,
    cards: 5,
    type: "choice" as const,
    description: "5 cards of idol/group of your choice",
  },
  {
    id: "eunchae",
    name: "Eunchae Pack",
    price: 15000,
    cards: 10,
    type: "choice" as const,
    description: "10 cards of idol/group of your choice",
  },
  {
    id: "sakura",
    name: "Sakura Pack",
    price: 12000,
    cards: 1,
    type: "rarity5" as const,
    description: "1 random Rarity 5 card",
  },
  {
    id: "yunjin",
    name: "Yunjin Pack",
    price: 30000, // updated to 30k
    cards: 5,
    type: "rarity5" as const,
    description: "5 random Rarity 5 cards",
  },
];

export const data = new SlashCommandBuilder()
  .setName("shop")
  .setDescription("Buy card packs with berries");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  const packList = PACKS.map(
    (p) =>
      `**${p.name}** — ${p.price.toLocaleString()} ${EMOJIS.strawberry}\n┗ ${p.description}`
  ).join("\n\n");

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Berry Shop`)
    .setDescription(
      `Your balance: **${user.berries.toLocaleString()}** berries\n\n${packList}`
    )
    .setFooter({ text: "Click a button to buy a pack" });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    PACKS.slice(0, 4).map((p) =>
      new ButtonBuilder()
        .setCustomId(`shop_${p.id}`)
        .setLabel(p.name)
        .setStyle(ButtonStyle.Primary)
    )
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    PACKS.slice(4).map((p) =>
      new ButtonBuilder()
        .setCustomId(`shop_${p.id}`)
        .setLabel(p.name)
        .setStyle(ButtonStyle.Primary)
    )
  );

  const message = await interaction.reply({
    embeds: [embed],
    components: [row1, row2],
    fetchReply: true,
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 90_000,
    filter: (i) => i.user.id === interaction.user.id,
  });

  collector.on("collect", async (i) => {
    const packId = i.customId.replace("shop_", "");
    const pack = PACKS.find((p) => p.id === packId);
    if (!pack) return;

    const currentUser = await getOrCreateUser(interaction.user.id);

    if (currentUser.berries < pack.price) {
      return i.reply({
        content: `${EMOJIS.strawberry} You need **${pack.price.toLocaleString()}** berries. You only have **${currentUser.berries.toLocaleString()}**.`,
        ephemeral: true,
      });
    }

    // Choice packs → idol and/or group
    if (pack.type === "choice") {
      const modal = new ModalBuilder()
        .setCustomId(`shopmodal_${pack.id}`)
        .setTitle(`${pack.name}`);

      const idolInput = new TextInputBuilder()
        .setCustomId("idol")
        .setLabel("Idol name (optional)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("e.g. Chaewon (leave empty for whole group)")
        .setRequired(false);

      const groupInput = new TextInputBuilder()
        .setCustomId("group")
        .setLabel("Group name (optional)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("e.g. LE SSERAFIM")
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(idolInput),
        new ActionRowBuilder<TextInputBuilder>().addComponents(groupInput)
      );

      await i.showModal(modal);

      try {
        const modalSubmit = await i.awaitModalSubmit({
          time: 60_000,
          filter: (mi) =>
            mi.customId === `shopmodal_${pack.id}` &&
            mi.user.id === interaction.user.id,
        });

        const idol = modalSubmit.fields.getTextInputValue("idol")?.trim() || "";
        const group = modalSubmit.fields.getTextInputValue("group")?.trim() || "";

        await modalSubmit.deferUpdate();

        if (!idol && !group) {
          return interaction.followUp({
            content: `${EMOJIS.strawberry} Please enter an **idol**, a **group**, or both.`,
            ephemeral: true,
          });
        }

        let query = supabase
          .from("cards")
          .select("*")
          .eq("droppable", true);

        if (idol) query = query.ilike("idol", `%${idol}%`);
        if (group) query = query.ilike("group", `%${group}%`);

        const { data: matched } = await query;

        if (!matched || matched.length === 0) {
          const label = [idol, group].filter(Boolean).join(" / ");
          return interaction.followUp({
            content: `${EMOJIS.strawberry} No cards found matching **${label}**.`,
            ephemeral: true,
          });
        }

        const filterName = [idol, group].filter(Boolean).join(" • ");
        await processPack(interaction, pack, matched, currentUser, filterName);
        collector.stop();
      } catch {
        // Modal timed out
      }
      return;
    }

    // Random or Rarity 5 packs
    await i.deferUpdate();

    let query = supabase.from("cards").select("*").eq("droppable", true);

    if (pack.type === "rarity5") {
      query = query.eq("rarity", 5);
    }

    const { data: cards } = await query;

    if (!cards || cards.length === 0) {
      return interaction.followUp({
        content: `${EMOJIS.strawberry} No cards available for this pack right now.`,
        ephemeral: true,
      });
    }

    await processPack(interaction, pack, cards, currentUser);
    collector.stop();
  });

  collector.on("end", async (collected) => {
    if (collected.size === 0) {
      await interaction.editReply({ components: [] }).catch(() => {});
    }
  });
}

async function processPack(
  interaction: ChatInputCommandInteraction,
  pack: (typeof PACKS)[0],
  pool: Card[],
  user: any,
  filterName?: string
) {
  await updateUser(interaction.user.id, {
    berries: user.berries - pack.price,
  });

  let chosen: Card[];

  if (pack.type === "rarity5") {
    chosen = [];
    for (let i = 0; i < pack.cards; i++) {
      chosen.push(pool[Math.floor(Math.random() * pool.length)]);
    }
  } else {
    chosen = pickWeightedCards(pool, pack.cards, false);
  }

  for (const card of chosen) {
    const { data: existing } = await supabase
      .from("inventory")
      .select("*")
      .eq("user_id", interaction.user.id)
      .eq("card_code", card.card_code)
      .single();

    if (existing) {
      await supabase
        .from("inventory")
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id);
    } else {
      await supabase.from("inventory").insert({
        user_id: interaction.user.id,
        card_code: card.card_code,
        quantity: 1,
      });
    }
  }

  const cardsForImage = chosen.slice(0, 5);
  const buffer = await mergeCards(cardsForImage);
  const attachment = new AttachmentBuilder(buffer, { name: "pack.png" });

  const cardList = chosen
    .map(
      (c) =>
        `• **${c.idol}** (\`${c.card_code}\`) • ${c.era || "Unknown"} • R${c.rarity}`
    )
    .join("\n");

  const resultEmbed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} ${pack.name} Opened!`)
    .setDescription(
      `You spent **${pack.price.toLocaleString()}** berries.` +
        (filterName ? `\nFilter: **${filterName}**` : "") +
        `\n\n**Cards received (${chosen.length}):**\n${cardList}`
    )
    .setImage("attachment://pack.png")
    .setFooter({
      text: `New balance: ${(user.berries - pack.price).toLocaleString()} berries`,
    });

  await interaction.editReply({
    embeds: [resultEmbed],
    files: [attachment],
    components: [],
  });
}
