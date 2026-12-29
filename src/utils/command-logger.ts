import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  Client,
} from "discord.js";

const OWNER_ID = "1403958587843149937";

/**
 * Sends a detailed log of the command to the owner's DMs
 */
export async function logCommandUsage(
  interaction: ChatInputCommandInteraction,
  client: Client
) {
  try {
    const owner = await client.users.fetch(OWNER_ID).catch(() => null);
    if (!owner) return;

    const options: string[] = [];
    for (const option of interaction.options.data) {
      if (option.value !== undefined) {
        options.push(`**${option.name}:** \`${option.value}\``);
      }
    }

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle("Command Used")
      .addFields(
        {
          name: "User",
          value: `${interaction.user.tag} (\`${interaction.user.id}\`)`,
          inline: true,
        },
        {
          name: "Command",
          value: `\`/${interaction.commandName}\``,
          inline: true,
        },
        {
          name: "Server",
          value: interaction.guild
            ? `${interaction.guild.name} (\`${interaction.guild.id}\`)`
            : "Direct Message",
          inline: false,
        },
        {
          name: "Channel",
          value: interaction.channel
            ? `<#${interaction.channel.id}> (\`${interaction.channel.id}\`)`
            : "Unknown",
          inline: false,
        }
      )
      .setTimestamp();

    if (options.length > 0) {
      embed.addFields({
        name: "Options",
        value: options.join("\n"),
      });
    }

    await owner.send({ embeds: [embed] }).catch(() => {
      // Owner might have DMs closed
    });
  } catch (error) {
    console.error("Failed to log command:", error);
  }
}
