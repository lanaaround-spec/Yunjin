import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("reminders")
  .setDescription("Toggle cooldown reminders (sent via DM)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);

  const getStatus = (enabled: boolean) => (enabled ? "🟢 On" : "🔴 Off");

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Reminder Settings`)
    .setDescription(
      "I will DM you when these cooldowns are ready:\n\n" +
        `**Drop** — ${getStatus(!!user.remind_drop)}\n` +
        `**Pick** — ${getStatus(!!user.remind_pick)}\n` +
        `**Daily** — ${getStatus(!!user.remind_daily)}\n` +
        `**Weekly** — ${getStatus(!!user.remind_weekly)}\n` +
        `**Monthly** — ${getStatus(!!user.remind_monthly)}`
    )
    .setFooter({ text: "Click the buttons below to toggle" });

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("remind_drop").setLabel("Drop").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("remind_pick").setLabel("Pick").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("remind_daily").setLabel("Daily").setStyle(ButtonStyle.Secondary)
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("remind_weekly").setLabel("Weekly").setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("remind_monthly").setLabel("Monthly").setStyle(ButtonStyle.Secondary)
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
    const key = i.customId; // e.g. "remind_drop"
    const field = key as keyof typeof user;

    const current = !!(user as any)[field];
    const newValue = !current;

    await updateUser(interaction.user.id, { [field]: newValue } as any);
    (user as any)[field] = newValue;

    const updatedEmbed = EmbedBuilder.from(embed).setDescription(
      "I will DM you when these cooldowns are ready:\n\n" +
        `**Drop** — ${getStatus(!!user.remind_drop)}\n` +
        `**Pick** — ${getStatus(!!user.remind_pick)}\n` +
        `**Daily** — ${getStatus(!!user.remind_daily)}\n` +
        `**Weekly** — ${getStatus(!!user.remind_weekly)}\n` +
        `**Monthly** — ${getStatus(!!user.remind_monthly)}`
    );

    await i.update({ embeds: [updatedEmbed] });
  });

  collector.on("end", async () => {
    await interaction.editReply({ components: [] }).catch(() => {});
  });
}