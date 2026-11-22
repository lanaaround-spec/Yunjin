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
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id)
        .select("quantity")
        .single();

      if (updateError) throw updateError;
      if (!updated) {
        throw new Error(`Could not read the updated quantity for ${card.card_code}.`);
      }

      finalQuantities.set(card.card_code, updated.quantity);
      continue;
    }

    const { data: inserted, error: insertError } = await supabase
      .from("inventory")
      .insert({
        user_id: userId,
        card_code: card.card_code,
        quantity: 1,
      })
      .select("quantity")
      .single();

    if (insertError) throw insertError;
    if (!inserted) {
      throw new Error(`Could not read the new quantity for ${card.card_code}.`);
    }

    finalQuantities.set(card.card_code, inserted.quantity);
  }

  return finalQuantities;
}

export function formatCopyTotals(
  cards: readonly Pick<Card, "card_code" | "idol">[],
  finalQuantities: ReadonlyMap<string, number>,
): string {
  const received = new Map<string, { idol: string; quantity: number }>();

  for (const card of cards) {
    const entry = received.get(card.card_code);
    if (entry) {
      entry.quantity += 1;
    } else {
      received.set(card.card_code, { idol: card.idol, quantity: 1 });
    }
  }

  const lines = [...received.entries()].map(([cardCode, card]) => {
    const owned = finalQuantities.get(cardCode);
    if (owned === undefined) {
      throw new Error(`Missing updated inventory quantity for ${cardCode}.`);
    }

    const receivedLabel = card.quantity === 1 ? "copy" : "copies";
    return (
      `• **${card.idol}** (\`${cardCode}\`): +${card.quantity} ${receivedLabel}; ` +
      `you now own **${owned}** total.`
    );
  });

  return `**Your updated card totals**\n${lines.join("\n")}`;
}
