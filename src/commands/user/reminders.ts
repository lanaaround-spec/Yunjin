import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";
import type { User } from "../../types";

const REMINDER_TOGGLES = [
  "remind_drop",
  "remind_pick",
  "remind_daily",
  "remind_weekly",
  "remind_monthly",
  "remind_guess",
] as const;

type ReminderToggle = (typeof REMINDER_TOGGLES)[number];

const REMINDER_LABELS: Record<ReminderToggle, string> = {
  remind_drop: "Drop",
  remind_pick: "Pick",
  remind_daily: "Daily",
  remind_weekly: "Weekly",
  remind_monthly: "Monthly",
  remind_guess: "Guess reward",
};

export const data = new SlashCommandBuilder()
  .setName("reminders")
  .setDescription("Choose where to get cooldown reminders");

export async function execute(interaction: ChatInputCommandInteraction) {
  const user = await getOrCreateUser(interaction.user.id);
  const message = await interaction.reply({
    embeds: [buildSettingsEmbed(user)],
    components: buildComponents(user, interaction.inGuild()),
    flags: MessageFlags.Ephemeral,
    fetchReply: true,
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 90_000,
    filter: (buttonInteraction) =>
      buttonInteraction.user.id === interaction.user.id,
  });

  collector.on("collect", async (buttonInteraction) => {
    const updates = getPreferenceUpdate(
      buttonInteraction.customId,
      user,
      interaction.inGuild(),
      interaction.channelId,
    );

    if (!updates) {
      await buttonInteraction.deferUpdate();
      return;
    }

    try {
      await updateUser(interaction.user.id, updates);
    } catch (error) {
      console.error(
        "Could not save reminder settings:",
        error instanceof Error ? error.message : "Unknown error",
      );
      await buttonInteraction.reply({
        content:
          "I could not save that reminder setting. A staff member may need to apply the reminder database migration.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    Object.assign(user, updates);
    await buttonInteraction.update({
      embeds: [buildSettingsEmbed(user)],
      components: buildComponents(user, interaction.inGuild()),
    });
  });

  collector.on("end", async () => {
    await interaction.editReply({ components: [] }).catch(() => {});
  });
}

function buildSettingsEmbed(user: User): EmbedBuilder {
  const delivery =
    user.reminder_mode === "server"
      ? user.reminder_channel_id
        ? `Server ping in <#${user.reminder_channel_id}>`
        : "Server ping channel not set"
      : "Direct messages";

  const statuses = REMINDER_TOGGLES.map(
    (field) =>
      `**${REMINDER_LABELS[field]}** — ${user[field] ? "🟢 On" : "🔴 Off"}`,
  );

  return new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Reminder Settings`)
    .setDescription(
      `I will notify you through **${delivery}** when enabled rewards are ready:\n\n` +
        `${statuses.join("\n")}\n\n` +
        "To use server pings, choose **Ping this channel** in the channel where you want reminders.",
    )
    .setFooter({ text: "These settings are private to you" });
}

function buildComponents(
  user: User,
  inGuild: boolean,
): ActionRowBuilder<ButtonBuilder>[] {
  const makeToggle = (field: ReminderToggle) =>
    new ButtonBuilder()
      .setCustomId(field)
      .setLabel(REMINDER_LABELS[field])
      .setStyle(user[field] ? ButtonStyle.Success : ButtonStyle.Secondary);

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    makeToggle("remind_drop"),
    makeToggle("remind_pick"),
    makeToggle("remind_daily"),
  );
  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    makeToggle("remind_weekly"),
    makeToggle("remind_monthly"),
    makeToggle("remind_guess"),
  );
  const row3 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("reminder_delivery_dm")
      .setLabel("DM reminders")
      .setStyle(
        user.reminder_mode !== "server"
          ? ButtonStyle.Success
          : ButtonStyle.Secondary,
      ),
    new ButtonBuilder()
      .setCustomId("reminder_delivery_server")
      .setLabel("Ping this channel")
      .setStyle(
        user.reminder_mode === "server"
          ? ButtonStyle.Success
          : ButtonStyle.Secondary,
      )
      .setDisabled(!inGuild),
  );

  return [row1, row2, row3];
}

function getPreferenceUpdate(
  customId: string,
  user: User,
  inGuild: boolean,
  channelId: string,
): Partial<User> | null {
  if (REMINDER_TOGGLES.includes(customId as ReminderToggle)) {
    const field = customId as ReminderToggle;
    return { [field]: !user[field] } as Partial<User>;
  }

  if (customId === "reminder_delivery_dm") {
    return { reminder_mode: "dm", reminder_channel_id: null };
  }

  if (customId === "reminder_delivery_server" && inGuild) {
    return { reminder_mode: "server", reminder_channel_id: channelId };
  }

  return null;
}
