import dotenv from "dotenv";
dotenv.config();

export const config = {
  token: process.env.DISCORD_TOKEN!,
  clientId: process.env.CLIENT_ID!,
  supabaseUrl: process.env.SUPABASE_URL!,
  supabaseKey: process.env.SUPABASE_KEY!,
  owners: (process.env.OWNER_IDS || "").split(",").filter(Boolean),
};

export const EMOJIS = {
  strawberry: "<:002_strawberry:1568065706073915524>",
  strawberryA1: "<a:002_strawberry:1568065712625549455>",
  strawberryA2: "<a:002_strawberry:1568065702873792553>",
  strawberryA3: "<a:002_strawberry:1568065512477433977>",
  strawberryA4: "<a:002_strawberry:1568065508971127016>",
  strawberryA5: "<a:002_strawberry:1568018615775793173>",
  blank: "<:000_blank:1568041135006556201>",
};

// Cooldown durations in milliseconds
export const COOLDOWNS = {
  drop: 5 * 60 * 1000,        // 5 minutes
  pick: 60 * 60 * 1000,       // 1 hour
  daily: 24 * 60 * 60 * 1000, // 24 hours
  weekly: 7 * 24 * 60 * 60 * 1000, // 7 days
};