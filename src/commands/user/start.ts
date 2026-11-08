import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("start")
  .setDescription("Register yourself and start collecting cards!");

export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();
  await getOrCreateUser(interaction.user.id);

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Welcome to Yunjin bot!`)
    .setDescription(
      `You are now registered!\n\n` +
      `You received **1,000 berries** to start.\n\n` +
      `Use \`/drop\` to get cards and \`/daily\` for rewards!`
    )
    .setThumbnail(interaction.user.displayAvatarURL())
    .setFooter({ text: "Were excited to have you here!" });

  await interaction.editReply({ embeds: [embed] });
}