
import { randomUUID } from "node:crypto";
import type { Card } from "../types";
import { supabase } from "./supabase";

export async function addCardsToInventory(
  userId: string,
  cards: readonly Pick<Card, "card_code">[],
): Promise<Map<string, number>> {
  const finalQuantities = new Map<string, number>();

  for (const card of cards) {
    const { data: existing, error: findError } = await supabase
      .from("inventory")
      .select("id, quantity")
      .eq("user_id", userId)
      .eq("card_code", card.card_code)
      .maybeSingle();

    if (findError) throw findError;

    if (existing) {
      const { data: updated, error: updateError } = await supabase
        .from("inventory")
        .update({ quantity: Number(existing.quantity) + 1 })
        .eq("id", existing.id)
        .select("quantity")
        .single();

      if (updateError) throw updateError;
      if (!updated) {
        throw new Error(`Could not read updated quantity for ${card.card_code}.`);
      }

      finalQuantities.set(card.card_code, Number(updated.quantity));
      continue;
    }

    const { data: inserted, error: insertError } = await supabase
      .from("inventory")
      .insert({
        id: randomUUID(),
        user_id: userId,
        card_code: card.card_code,
        quantity: 1,
      })
      .select("quantity")
      .single();

    if (insertError) throw insertError;
    if (!inserted) {
      throw new Error(`Could not read new quantity for ${card.card_code}.`);
    }

    finalQuantities.set(card.card_code, Number(inserted.quantity));
  }

  return finalQuantities;
}

export function formatCopyTotals(
  cards: readonly Pick<Card, "card_code" | "idol">[],
  totals: Map<string, number>,
): string {
  const uniqueCards = new Map(
    cards.map((card) => [card.card_code, card]),
  );

  return (
    "**Your card copies:**\n" +
    [...uniqueCards.values()]
      .map((card) => {
        const quantity = totals.get(card.card_code) ?? 0;
        return `• **${card.idol}** (\`${card.card_code}\`): **${quantity}x**`;
      })
      .join("\n")
  );
}
