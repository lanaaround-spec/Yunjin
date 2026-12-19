import type { Card } from "../types";

const RARITY_WEIGHTS: Record<number, number> = {
  1: 45, // Very common
  2: 30, // Common
  3: 15, // Uncommon
  4: 8,  // Rare
  5: 2,  // Very Rare
};

/**
 * Picks one card using rarity weights
 */
export function pickWeightedCard(cards: Card[]): Card | null {
  if (cards.length === 0) return null;

  const weighted: { card: Card; weight: number }[] = [];
  let totalWeight = 0;

  for (const card of cards) {
    const rarity = Number(card.rarity); // force to number
    const weight = RARITY_WEIGHTS[rarity] ?? 1;
    weighted.push({ card, weight });
    totalWeight += weight;
  }

  let random = Math.random() * totalWeight;

  for (const item of weighted) {
    random -= item.weight;
    if (random <= 0) {
      return item.card;
    }
  }

  return weighted[weighted.length - 1].card;
}

/**
 * Picks multiple cards using rarity weights
 * @param unique - if true, won't pick the same card twice (good for drops)
 */
export function pickWeightedCards(
  cards: Card[],
  count: number,
  unique: boolean = true
): Card[] {
  if (cards.length === 0) return [];

  if (unique) {
    const pool = [...cards];
    const result: Card[] = [];

    for (let i = 0; i < count; i++) {
      if (pool.length === 0) break;

      const chosen = pickWeightedCard(pool);
      if (!chosen) break;

      result.push(chosen);

      // Remove so we don't pick the same card twice
      const index = pool.findIndex((c) => c.card_code === chosen.card_code);
      if (index !== -1) {
        pool.splice(index, 1);
      }
    }

    return result;
  }

  // Allow duplicates (for shop packs)
  const result: Card[] = [];
  for (let i = 0; i < count; i++) {
    const chosen = pickWeightedCard(cards);
    if (chosen) result.push(chosen);
  }
  return result;
}
