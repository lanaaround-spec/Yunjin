import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getOrCreateUser } from "../../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("balance")
  .setDescription("Check your berry balance");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setAuthor({
      name: `${interaction.user.username}'s Balance`,
      iconURL: interaction.user.displayAvatarURL(),
    })
    .setDescription(`${EMOJIS.strawberry} **${user.berries.toLocaleString()}** berries`)
    .setFooter({ text: "Are you rich" });

  await interaction.reply({ embeds: [embed] });
}