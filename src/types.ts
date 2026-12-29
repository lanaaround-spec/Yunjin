export interface Card {
  card_code: string;
  idol: string;
  group: string;
  era?: string | null;
  rarity: string;
  image_url: string;
  designer?: string | null;
  droppable: boolean;
}

export interface User {
  id: string;
  berries: number;
  last_gather?: string | null;
  last_forage?: string | null;
  daily_streak: number;
  last_daily: string | null;
  last_weekly: string | null;
  last_pick: string | null;
  last_drop: string | null;
  last_other_drop_claim?: string | null;
  last_random_card?: string | null;
  last_spin?: string | null;
  last_guess?: string | null;
  last_monthly?: string | null;
  weekly_claims?: number;
  
  // Profile
  bio?: string;
  favorite_group?: string;
  profile_color?: string;
  showcase_1?: string | null;
  showcase_2?: string | null;
  showcase_3?: string | null;

  // Reminders
  remind_drop?: boolean;
  remind_pick?: boolean;
  remind_daily?: boolean;
  remind_weekly?: boolean;
  remind_monthly?: boolean;
  remind_guess?: boolean;
  reminder_mode?: "dm" | "server" | null;
  reminder_channel_id?: string | null;
  last_drop_remind?: string | null;
  last_pick_remind?: string | null;
  last_daily_remind?: string | null;
  last_weekly_remind?: string | null;
  last_monthly_remind?: string | null;
  last_guess_remind?: string | null;
}
