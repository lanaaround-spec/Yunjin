import dotenv from "dotenv";
dotenv.config();

export const config = {
  token: process.env.DISCORD_TOKEN!,
  clientId: process.env.CLIENT_ID!,
  supabaseUrl: process.env.SUPABASE_URL!,
  supabaseKey: process.env.SUPABASE_KEY!,
  staffRoleId: "1568041686796341299",
};

export const EMOJIS = {
  strawberry: "<:002_strawberry:1568065706073915524>",
  strawberryA1: "<a:002_strawberry:1568065712625549455>",
  strawberryA2: "<a:002_strawberry:1568065702873792553>",
  strawberryA3: "<a:002_strawberry:1568065512477433977>",
  strawberryA4: "<a:002_strawberry:1568065508971127016>",
  strawberryA5: "<a:002_strawberry:1568018615775793173>",
  rarity: "<:002_strawberry:1570251813922545664>",
  blank: "<:000_blank:1568041135006556201>",
};

// Cooldown durations in milliseconds
export const COOLDOWNS = {
  drop: 5 * 60 * 1000,        // 5 minutes
  otherDropClaim: 5 * 60 * 1000, // 5 minutes
  randomCard: 10 * 60 * 1000, // 10 minutes
  guessReward: 15 * 60 * 1000, // 15 minutes
  monthly: 30 * 24 * 60 * 60 * 1000, // 30 days
  pick: 60 * 60 * 1000,       // 1 hour
  daily: 24 * 60 * 60 * 1000, // 24 hours
  weekly: 7 * 24 * 60 * 60 * 1000, // 7 days
  gather: 30 * 60 * 1000,      // 30 minutes
  forage: 2 * 60 * 60 * 1000,  // 2 hours
};

export const DROP_EXPIRY_MS = 30 * 1000;
