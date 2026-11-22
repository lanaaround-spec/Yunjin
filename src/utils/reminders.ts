import { Client } from "discord.js";
import { supabase } from "./supabase";
import { COOLDOWNS, EMOJIS } from "../config";
import type { User } from "../types";

const CHECK_INTERVAL = 3 * 60 * 1000;

type ReminderSentField =
  | "last_drop_remind"
  | "last_pick_remind"
  | "last_daily_remind"
  | "last_weekly_remind"
  | "last_monthly_remind"
  | "last_guess_remind";

type ReminderRule = {
  enabled: boolean | undefined;
  lastUsed: string | null | undefined;
  lastSent: string | null | undefined;
  cooldown: number;
  label: string;
  command: string;
  sentField: ReminderSentField;
};

export type ReadyReminder = Pick<ReminderRule, "label" | "command" | "sentField">;

export function getReadyReminders(user: User, now = Date.now()): ReadyReminder[] {
  const rules: ReminderRule[] = [
    {
      enabled: user.remind_drop,
      lastUsed: user.last_drop,
      lastSent: user.last_drop_remind,
      cooldown: COOLDOWNS.drop,
      label: "Drop",
      command: "/drop",
      sentField: "last_drop_remind",
    },
    {
      enabled: user.remind_pick,
      lastUsed: user.last_pick,
      lastSent: user.last_pick_remind,
      cooldown: COOLDOWNS.pick,
      label: "Pick",
      command: "/pick",
      sentField: "last_pick_remind",
    },
    {
      enabled: user.remind_daily,
      lastUsed: user.last_daily,
      lastSent: user.last_daily_remind,
      cooldown: COOLDOWNS.daily,
      label: "Daily",
      command: "/daily",
      sentField: "last_daily_remind",
    },
    {
      enabled: user.remind_weekly,
      lastUsed: user.last_weekly,
      lastSent: user.last_weekly_remind,
      cooldown: COOLDOWNS.weekly,
      label: "Weekly",
      command: "/weekly",
      sentField: "last_weekly_remind",
    },
    {
      enabled: user.remind_monthly,
      lastUsed: user.last_monthly,
      lastSent: user.last_monthly_remind,
      cooldown: COOLDOWNS.monthly,
      label: "Monthly",
      command: "/monthly",
      sentField: "last_monthly_remind",
    },
    {
      enabled: user.remind_guess,
      lastUsed: user.last_guess,
      lastSent: user.last_guess_remind,
      cooldown: COOLDOWNS.guessReward,
      label: "Guess reward",
      command: "/guess",
      sentField: "last_guess_remind",
    },
  ];

  return rules
    .filter((rule) => isReminderReady(rule, now))
    .map(({ label, command, sentField }) => ({ label, command, sentField }));
}

function isReminderReady(rule: ReminderRule, now: number): boolean {
  if (!rule.enabled || !rule.lastUsed) return false;

  const lastUsedAt = new Date(rule.lastUsed).getTime();
  if (!Number.isFinite(lastUsedAt)) return false;

  const readyAt = lastUsedAt + rule.cooldown;
  if (now < readyAt) return false;

  if (rule.lastSent) {
    const lastSentAt = new Date(rule.lastSent).getTime();
    if (Number.isFinite(lastSentAt) && lastSentAt >= readyAt) return false;
  }

  return true;
}

export function startReminderChecker(client: Client): void {
  setInterval(() => {
    void checkReminders(client).catch((error) => {
      console.error("Reminder checker error:", errorText(error));
    });
  }, CHECK_INTERVAL).unref?.();

  console.log("Reminder checker started");
}

async function checkReminders(client: Client): Promise<void> {
  const { data: users, error } = await supabase
    .from("users")
    .select("*")
    .or(
      "remind_drop.eq.true,remind_pick.eq.true,remind_daily.eq.true," +
        "remind_weekly.eq.true,remind_monthly.eq.true,remind_guess.eq.true",
    );

  if (error) {
    console.error("Could not load reminder preferences:", error.message);
    return;
  }
  if (!users) return;

  for (const user of users as User[]) {
    const ready = getReadyReminders(user);
    if (ready.length === 0) continue;

    const body = ready
      .map((reminder) => `**${reminder.label}** is ready! (${reminder.command})`)
      .join("\n");
    const content = `${EMOJIS.strawberry} **Cooldown Reminder**\n\n${body}`;

    const sent = await sendReminder(client, user, content);
    if (!sent) continue;

    const sentAt = new Date().toISOString();
    const updates: Partial<User> = {};
    for (const reminder of ready) {
      updates[reminder.sentField] = sentAt;
    }

    const { error: updateError } = await supabase
      .from("users")
      .update(updates)
      .eq("id", user.id);

    if (updateError) {
      console.error(
        `Could not save reminder timestamps for user ${user.id}:`,
        updateError.message,
      );
    }
  }
}

async function sendReminder(
  client: Client,
  user: User,
  content: string,
): Promise<boolean> {
  if (user.reminder_mode === "server") {
    if (!user.reminder_channel_id) {
      console.error(`Server reminder channel is missing for user ${user.id}.`);
      return false;
    }

    try {
      const channel = await client.channels.fetch(user.reminder_channel_id);
      if (!channel || !channel.isTextBased() || channel.isDMBased()) {
        console.error(`Server reminder channel is unavailable for user ${user.id}.`);
        return false;
      }

      await channel.send({
        content: `<@${user.id}>\n${content}`,
        allowedMentions: { parse: [], users: [user.id] },
      });
      return true;
    } catch (error) {
      console.error(
        `Could not send server reminder to user ${user.id}:`,
        errorText(error),
      );
      return false;
    }
  }

  try {
    const discordUser = await client.users.fetch(user.id);
    await discordUser.send({ content });
    return true;
  } catch (error) {
    console.error(`Could not DM reminder to user ${user.id}:`, errorText(error));
    return false;
  }
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}
