import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getOrCreateUser, updateUser } from "../../../utils/economy";
import { EMOJIS, COOLDOWNS } from "../../../config";

export const data = new SlashCommandBuilder()
  .setName("pick")
  .setDescription("Pick some berries (1 hour cooldown)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  if (user.last_pick) {
    const remaining = new Date(user.last_pick).getTime() + COOLDOWNS.pick - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can pick again in **${formatTime(remaining)}**!`,
        ephemeral: true,
      });
    }
  }

  const amount = Math.floor(Math.random() * (4000 - 1000 + 1)) + 1000;

  await updateUser(user.id, {
    berries: user.berries + amount,
    last_pick: new Date().toISOString(),
  });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA2} Berries Picked!`)
    .setDescription(`You picked **${amount.toLocaleString()}** berries!`)
    .setFooter({ text: `New balance: ${(user.berries + amount).toLocaleString()} berries` });

  await interaction.reply({ embeds: [embed] });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
}