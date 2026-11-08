import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  AttachmentBuilder,
  EmbedBuilder,
} from "discord.js";
import { supabase } from "../../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../../utils/economy";
import { mergeCards } from "../../../utils/cards";
import { EMOJIS, COOLDOWNS } from "../../../config";
import { Card } from "../../../types";

export const data = new SlashCommandBuilder()
  .setName("drop")
  .setDescription("Drop 3 cards and pick one!");

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  const user = await getOrCreateUser(userId);

  // Cooldown check
  if (user.last_drop) {
    const remaining = new Date(user.last_drop).getTime() + COOLDOWNS.drop - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can drop again in **${formatTime(remaining)}**!`,
        ephemeral: true,
      });
    }
  }

  await interaction.deferReply();

  // Get random droppable cards
  const { data: cards, error } = await supabase
    .from("cards")
    .select("*")
    .eq("droppable", true);

  if (error || !cards || cards.length < 3) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} Not enough cards in the database yet!`,
    });
  }

  // Shuffle and pick 3
  const shuffled = [...cards].sort(() => 0.5 - Math.random());
  const dropped: Card[] = shuffled.slice(0, 3);

  // Merge images
  const buffer = await mergeCards(dropped);
  const attachment = new AttachmentBuilder(buffer, { name: "drop.png" });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`pick_0_${userId}`)
      .setLabel(`1 • ${dropped[0].idol}`)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pick_1_${userId}`)
      .setLabel(`2 • ${dropped[1].idol}`)
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`pick_2_${userId}`)
      .setLabel(`3 • ${dropped[2].idol}`)
      .setStyle(ButtonStyle.Primary)
  );

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Card Drop!`)
    .setDescription("Pick **one** card below:")
    .setImage("attachment://drop.png")
    .setFooter({ text: `${interaction.user.username} • You have 30 seconds` });

  const message = await interaction.editReply({
    embeds: [embed],
    files: [attachment],
    components: [row],
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (i) => i.user.id === userId,
  });

  collector.on("collect", async (i) => {
    const index = parseInt(i.customId.split("_")[1]);
    const chosen = dropped[index];

    // Add to inventory
    const { data: existing } = await supabase
      .from("inventory")
      .select("*")
      .eq("user_id", userId)
      .eq("card_code", chosen.card_code)
      .single();

    if (existing) {
      await supabase
        .from("inventory")
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id);
    } else {
      await supabase.from("inventory").insert({
        user_id: userId,
        card_code: chosen.card_code,
        quantity: 1,
      });
    }

    // Update cooldown
    await updateUser(userId, { last_drop: new Date().toISOString() });

    await i.update({
      content: `${EMOJIS.strawberryA1} You picked **${chosen.idol}** (\`${chosen.card_code}\`)!`,
      embeds: [],
      components: [],
      files: [],
    });

    collector.stop();
  });

  collector.on("end", async (collected) => {
    if (collected.size === 0) {
      await interaction.editReply({
        content: `${EMOJIS.strawberry} Time's up! No card was chosen.`,
        embeds: [],
        components: [],
        files: [],
      }).catch(() => {});
    }
  });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}