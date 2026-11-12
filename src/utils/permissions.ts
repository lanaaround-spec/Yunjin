import type { ChatInputCommandInteraction } from "discord.js";
import { config } from "../config";

export function hasStaffRole(
  interaction: ChatInputCommandInteraction,
): boolean {
  if (!interaction.inGuild()) return false;

  const roles = interaction.member.roles;
  return Array.isArray(roles)
    ? roles.includes(config.staffRoleId)
    : roles.cache.has(config.staffRoleId);
}
