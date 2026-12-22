import { ChatInputCommandInteraction, ButtonInteraction, GuildMember } from "discord.js";

const BOOST_ROLE_ID = "1568750310518816860";

/**
 * Returns 0.5 if the user has the boost role, otherwise 1
 */
export function getCooldownMultiplier(
  interaction: ChatInputCommandInteraction | ButtonInteraction
): number {
  const member = interaction.member as GuildMember | null;
  if (!member || !member.roles) return 1;

  // Works for both cache and array style
  if (member.roles.cache?.has(BOOST_ROLE_ID)) return 0.5;
  if (Array.isArray(member.roles) && member.roles.includes(BOOST_ROLE_ID)) return 0.5;

  return 1;
}

/**
 * Calculates remaining cooldown with optional multiplier
 */
export function getRemainingCooldown(
  lastTime: string | null | undefined,
  durationMs: number,
  multiplier: number = 1,
  now = Date.now()
): number {
  if (!lastTime) return 0;
  const lastAt = new Date(lastTime).getTime();
  if (!Number.isFinite(lastAt)) return 0;

  const effectiveDuration = durationMs * multiplier;
  return Math.max(lastAt + effectiveDuration - now, 0);
}
