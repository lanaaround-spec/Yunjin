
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
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { mergeCards } from "../../utils/cards";
import { EMOJIS } from "../../config";
import { Card } from "../../types";

interface InventoryQuantityRow {
  quantity: number;
}

export const data = new SlashCommandBuilder()
  .setName("profile")
  .setDescription("View or customize your profile")
  .addUserOption((opt) =>
    opt
      .setName("user")
      .setDescription("View another user's profile")
      .setRequired(false)
  );

export async function execute(
  interaction: ChatInputCommandInteraction
) {
  const target =
    interaction.options.getUser("user") || interaction.user;

  const isOwn = target.id === interaction.user.id;

  const user = await getOrCreateUser(target.id);

  // Get showcase cards
  const showcaseCodes = [
    user.showcase_1,
    user.showcase_2,
    user.showcase_3,
  ].filter(Boolean) as string[];

  let showcaseCards: Card[] = [];
  let showcaseText = "*No cards showcased*";

  if (showcaseCodes.length > 0) {
    const { data: cards, error } = await supabase
      .from("cards")
      .select("*")
      .in("card_code", showcaseCodes);

    if (error) {
      console.error("Profile showcase error:", error);
    }

    if (cards && cards.length > 0) {
      const cardRows = cards as Card[];

      // Keep the order the user set
      showcaseCards = showcaseCodes
        .map((code) =>
          cardRows.find(
            (card: Card) => card.card_code === code
          )
        )
        .filter((card): card is Card => Boolean(card));

      showcaseText = showcaseCards
        .map(
          (card: Card) =>
            `**${card.idol}** \`${card.card_code}\` • R${card.rarity}`
        )
        .join("\n");
    }
  }

  // Count total card copies
  const { data: inv, error: inventoryError } = await supabase
    .from("inventory")
    .select("quantity")
    .eq("user_id", target.id);

  if (inventoryError) {
    console.error("Profile inventory error:", inventoryError);
  }

  const inventoryRows =
    (inv ?? []) as InventoryQuantityRow[];

  const totalCards = inventoryRows.reduce(
    (sum: number, item: InventoryQuantityRow) =>
      sum + (Number(item.quantity) || 0),
    0
  );

  const color =
    parseInt(user.profile_color || "ff6b81", 16) ||
    0xff6b81;

  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({
      name: `${target.username}'s Profile`,
      iconURL: target.displayAvatarURL(),
    })
    .setThumbnail(
      target.displayAvatarURL({ size: 256 })
    )
    .setDescription(user.bio || "*No bio set*")
    .addFields(
      {
        name: "Berries",
        value: `${EMOJIS.strawberry} **${Number(user.berries || 0).toLocaleString()}**`,
        inline: true,
      },
      {
        name: "Total Cards",
        value: `**${totalCards.toLocaleString()}**`,
        inline: true,
      },
      {
        name: "Favorite Group",
        value: user.favorite_group || "—",
        inline: true,
      },
      {
        name: "Showcase Cards",
        value: showcaseText,
      }
    )
    .setFooter({
      text: "Berries Card Bot",
    })
    .setTimestamp();

  // Generate showcase image
  const files: AttachmentBuilder[] = [];

  if (showcaseCards.length > 0) {
    const buffer = await mergeCards(showcaseCards);

    const attachment = new AttachmentBuilder(buffer, {
      name: "showcase.png",
    });

    files.push(attachment);
    embed.setImage("attachment://showcase.png");
  }

  // Viewing another user's profile
  if (!isOwn) {
    return interaction.reply({
      embeds: [embed],
      files,
    });
  }

  // Own profile: edit buttons
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("profile_bio")
      .setLabel("Edit Bio")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("profile_group")
      .setLabel("Favorite Group")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("profile_showcase")
      .setLabel("Showcase Cards")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("profile_color")
      .setLabel("Embed Color")
      .setStyle(ButtonStyle.Secondary)
  );

  const message = await interaction.reply({
    embeds: [embed],
    files,
    components: [row],
    fetchReply: true,
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 120_000,
    filter: (i) => i.user.id === interaction.user.id,
  });

  collector.on("collect", async (i) => {
    // Edit bio
    if (i.customId === "profile_bio") {
      const modal = new ModalBuilder()
        .setCustomId("modal_bio")
        .setTitle("Edit Bio");

      const input = new TextInputBuilder()
        .setCustomId("bio")
        .setLabel("Your bio (max 150 characters)")
        .setStyle(TextInputStyle.Paragraph)
        .setMaxLength(150)
        .setRequired(false)
        .setValue(user.bio || "");

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input)
      );

      await i.showModal(modal);

      try {
        const submitted = await i.awaitModalSubmit({
          time: 60_000,
          filter: (mi) =>
            mi.customId === "modal_bio" &&
            mi.user.id === interaction.user.id,
        });

        const newBio = submitted.fields
          .getTextInputValue("bio")
          .trim();

        await updateUser(interaction.user.id, {
          bio: newBio,
        });

        await submitted.reply({
          content: `${EMOJIS.strawberryA1} Bio updated! Run /profile again to see it.`,
          ephemeral: true,
        });
      } catch {}
    }

    // Edit favorite group
    if (i.customId === "profile_group") {
      const modal = new ModalBuilder()
        .setCustomId("modal_group")
        .setTitle("Favorite Group");

      const input = new TextInputBuilder()
        .setCustomId("group")
        .setLabel("Favorite group")
        .setStyle(TextInputStyle.Short)
        .setMaxLength(50)
        .setRequired(false)
        .setValue(user.favorite_group || "");

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input)
      );

      await i.showModal(modal);

      try {
        const submitted = await i.awaitModalSubmit({
          time: 60_000,
          filter: (mi) =>
            mi.customId === "modal_group" &&
            mi.user.id === interaction.user.id,
        });

        const newGroup = submitted.fields
          .getTextInputValue("group")
          .trim();

        await updateUser(interaction.user.id, {
          favorite_group: newGroup,
        });

        await submitted.reply({
          content: `${EMOJIS.strawberryA1} Favorite group updated!`,
          ephemeral: true,
        });
      } catch {}
    }

    // Edit showcase cards
    if (i.customId === "profile_showcase") {
      const modal = new ModalBuilder()
        .setCustomId("modal_showcase")
        .setTitle("Showcase Cards (max 3)");

      const input = new TextInputBuilder()
        .setCustomId("codes")
        .setLabel("Card codes (space or comma separated)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("CODE1 CODE2 CODE3")
        .setRequired(false)
        .setValue(
          [
            user.showcase_1,
            user.showcase_2,
            user.showcase_3,
          ]
            .filter(Boolean)
            .join(" ")
        );

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input)
      );

      await i.showModal(modal);

      try {
        const submitted = await i.awaitModalSubmit({
          time: 60_000,
          filter: (mi) =>
            mi.customId === "modal_showcase" &&
            mi.user.id === interaction.user.id,
        });

        const codes = submitted.fields
          .getTextInputValue("codes")
          .split(/[\s,]+/)
          .map((code: string) => code.trim().toUpperCase())
          .filter(Boolean)
          .slice(0, 3);

        await updateUser(interaction.user.id, {
          showcase_1: codes[0] || null,
          showcase_2: codes[1] || null,
          showcase_3: codes[2] || null,
        });

        await submitted.reply({
          content: `${EMOJIS.strawberryA1} Showcase updated! Run /profile again to see the image.`,
          ephemeral: true,
        });
      } catch {}
    }

    // Edit embed color
    if (i.customId === "profile_color") {
      const modal = new ModalBuilder()
        .setCustomId("modal_color")
        .setTitle("Profile Embed Color");

      const input = new TextInputBuilder()
        .setCustomId("color")
        .setLabel("Hex color (without #)")
        .setStyle(TextInputStyle.Short)
        .setPlaceholder("ff6b81")
        .setMaxLength(6)
        .setRequired(true)
        .setValue(user.profile_color || "ff6b81");

      modal.addComponents(
        new ActionRowBuilder<TextInputBuilder>().addComponents(input)
      );

      await i.showModal(modal);

      try {
        const submitted = await i.awaitModalSubmit({
          time: 60_000,
          filter: (mi) =>
            mi.customId === "modal_color" &&
            mi.user.id === interaction.user.id,
        });

        const colorVal = submitted.fields
          .getTextInputValue("color")
          .replace("#", "")
          .toLowerCase();

        if (!/^[0-9a-f]{6}$/.test(colorVal)) {
          return submitted.reply({
            content: `${EMOJIS.strawberry} Invalid hex color.`,
            ephemeral: true,
          });
        }

        await updateUser(interaction.user.id, {
          profile_color: colorVal,
        });

        await submitted.reply({
          content: `${EMOJIS.strawberryA1} Profile color updated!`,
          ephemeral: true,
        });
      } catch {}
    }
  });

  collector.on("end", async () => {
    await interaction.editReply({
      components: [],
    }).catch(() => {});
  });
}
