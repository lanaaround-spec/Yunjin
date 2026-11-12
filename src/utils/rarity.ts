import { EMOJIS } from "../config";
import type { Card } from "../types";

export function formatRarity(rarity: Card["rarity"]): string {
  const level = Number(rarity);
  if (!Number.isInteger(level) || level < 1 || level > 5) {
    return `${EMOJIS.rarity} Unknown`;
  }

  return `${EMOJIS.rarity.repeat(level)} **${level}/5**`;
}
