export interface Card {
  card_code: string;
  idol: string;
  group: string;
  era: string | null;
  rarity: number | string;
  image_url: string;
  designer: string | null;
  droppable: boolean;
}

export interface User {
  id: string;
  berries: number;
  daily_streak: number;
  last_daily: string | null;
  last_weekly: string | null;
  last_pick: string | null;
  last_drop: string | null;
}
