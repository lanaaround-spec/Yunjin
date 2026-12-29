import {
  ChatInputCommandInteraction,
  ButtonInteraction,
  EmbedBuilder,
  Client,
} from "discord.js";

const OWNER_ID = "1403958587843149937";

/**
 * Logs slash commands to the owner's DMs with detailed info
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
        options.push(`• **${option.name}:** \`${String(option.value)}\``);
      }
    }

    const member = interaction.guild?.members.cache.get(interaction.user.id);
    const roles =
      member?.roles.cache
        .filter((r) => r.id !== interaction.guild?.id)
        .map((r) => r.name)
        .slice(0, 8)
        .join(", ") || "None";

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`/${interaction.commandName}`)
      .setThumbnail(interaction.user.displayAvatarURL())
      .addFields(
        {
          name: "User",
          value: `${interaction.user.tag}\n\`${interaction.user.id}\``,
          inline: true,
        },
        {
          name: "Account Created",
          value: `<t:${Math.floor(interaction.user.createdTimestamp / 1000)}:R>`,
          inline: true,
        },
        {
          name: "Server",
          value: interaction.guild
            ? `${interaction.guild.name}\n\`${interaction.guild.id}\``
            : "Direct Message",
          inline: true,
        },
        {
          name: "Channel",
          value: interaction.channel
            ? `<#${interaction.channel.id}>\n\`${interaction.channel.id}\``
            : "Unknown",
          inline: true,
        },
        {
          name: "Roles (top)",
          value: roles.length > 0 ? roles : "None",
          inline: false,
        }
      )
      .setFooter({
        text: `Locale: ${interaction.locale} • Guild Locale: ${interaction.guildLocale ?? "n/a"}`,
      })
      .setTimestamp();

    if (options.length > 0) {
      embed.addFields({
        name: "Options Used",
        value: options.join("\n"),
      });
    }

    await owner.send({ embeds: [embed] }).catch(() => {});
  } catch (error) {
    console.error("Failed to log command:", error);
  }
}

/**
 * Logs button clicks to the owner's DMs
 */
export async function logButtonUsage(
  interaction: ButtonInteraction,
  client: Client
) {
  try {
    const owner = await client.users.fetch(OWNER_ID).catch(() => null);
    if (!owner) return;

    const member = interaction.guild?.members.cache.get(interaction.user.id);
    const roles =
      member?.roles.cache
        .filter((r) => r.id !== interaction.guild?.id)
        .map((r) => r.name)
        .slice(0, 8)
        .join(", ") || "None";

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle("Button Clicked")
      .setThumbnail(interaction.user.displayAvatarURL())
      .addFields(
        {
          name: "User",
          value: `${interaction.user.tag}\n\`${interaction.user.id}\``,
          inline: true,
        },
        {
          name: "Custom ID",
          value: `\`${interaction.customId}\``,
          inline: false,
        },
        {
          name: "Server",
          value: interaction.guild
            ? `${interaction.guild.name}\n\`${interaction.guild.id}\``
            : "Direct Message",
          inline: true,
        },
        {
          name: "Channel",
          value: interaction.channel
            ? `<#${interaction.channel.id}>\n\`${interaction.channel.id}\``
            : "Unknown",
          inline: true,
        },
        {
          name: "Roles (top)",
          value: roles,
          inline: false,
        },
        {
          name: "Message ID",
          value: `\`${interaction.message.id}\``,
          inline: true,
        }
      )
      .setTimestamp();

    await owner.send({ embeds: [embed] }).catch(() => {});
  } catch (error) {
    console.error("Failed to log button:", error);
  }
}
