import { Client } from "discord.js";
import { supabase } from "./supabase";
import { COOLDOWNS } from "../config";

const CHECK_INTERVAL = 3 * 60 * 1000; // check every 3 minutes

export function startReminderChecker(client: Client) {
  setInterval(async () => {
    try {
      await checkReminders(client);
    } catch (err) {
      console.error("Reminder checker error:", err);
    }
  }, CHECK_INTERVAL);

  console.log("Reminder checker started");
}

async function checkReminders(client: Client) {
  const now = Date.now();

  const { data: users, error } = await supabase
    .from("users")
    .select("*")
    .or("remind_drop.eq.true,remind_pick.eq.true,remind_daily.eq.true,remind_weekly.eq.true,remind_monthly.eq.true");

  if (error || !users) return;

  for (const user of users) {
    const reminders: string[] = [];

    // Drop
    if (user.remind_drop && user.last_drop) {
      const readyAt = new Date(user.last_drop).getTime() + COOLDOWNS.drop;
      if (now >= readyAt && (!user.last_drop_remind || new Date(user.last_drop_remind).getTime() < readyAt)) {
        reminders.push("**Drop** is ready! (`/drop`)");
        await supabase.from("users").update({ last_drop_remind: new Date().toISOString() }).eq("id", user.id);
      }
    }

    // Pick
    if (user.remind_pick && user.last_pick) {
      const readyAt = new Date(user.last_pick).getTime() + COOLDOWNS.pick;
      if (now >= readyAt && (!user.last_pick_remind || new Date(user.last_pick_remind).getTime() < readyAt)) {
        reminders.push("**Pick** is ready! (`/pick`)");
        await supabase.from("users").update({ last_pick_remind: new Date().toISOString() }).eq("id", user.id);
      }
    }

    // Daily
    if (user.remind_daily && user.last_daily) {
      const readyAt = new Date(user.last_daily).getTime() + COOLDOWNS.daily;
      if (now >= readyAt && (!user.last_daily_remind || new Date(user.last_daily_remind).getTime() < readyAt)) {
        reminders.push("**Daily** is ready! (`/daily`)");
        await supabase.from("users").update({ last_daily_remind: new Date().toISOString() }).eq("id", user.id);
      }
    }

    // Weekly
    if (user.remind_weekly && user.last_weekly) {
      const readyAt = new Date(user.last_weekly).getTime() + COOLDOWNS.weekly;
      if (now >= readyAt && (!user.last_weekly_remind || new Date(user.last_weekly_remind).getTime() < readyAt)) {
        reminders.push("**Weekly** is ready! (`/weekly`)");
        await supabase.from("users").update({ last_weekly_remind: new Date().toISOString() }).eq("id", user.id);
      }
    }

    // Monthly
    if (user.remind_monthly && user.last_monthly) {
      const readyAt = new Date(user.last_monthly).getTime() + (30 * 24 * 60 * 60 * 1000);
      if (now >= readyAt && (!user.last_monthly_remind || new Date(user.last_monthly_remind).getTime() < readyAt)) {
        reminders.push("**Monthly** is ready! (`/monthly`)");
        await supabase.from("users").update({ last_monthly_remind: new Date().toISOString() }).eq("id", user.id);
      }
    }

    if (reminders.length > 0) {
      try {
        const discordUser = await client.users.fetch(user.id);
        await discordUser.send({
          content: `🍓 **Cooldown Reminder**\n\n${reminders.join("\n")}`,
        });
      } catch {
        // User has DMs closed — ignore
      }
    }
  }
}