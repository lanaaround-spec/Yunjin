import {
  ChatInputCommandInteraction,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { COOLDOWNS, EMOJIS } from "../../config";
import type { Card } from "../../types";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { formatRarity } from "../../utils/rarity";
import { supabase } from "../../utils/supabase";

const usersClaiming = new Set<string>();

export const data = new SlashCommandBuilder()
  .setName("randomcard")
  .setDescription("Claim one random card (10-minute cooldown)");

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  if (usersClaiming.has(userId)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} A card claim is already being processed for you.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  usersClaiming.add(userId);

  try {
    const user = await getOrCreateUser(userId);
    if (!Object.prototype.hasOwnProperty.call(user, "last_random_card")) {
      return interaction.reply({
        content:
          `${EMOJIS.strawberry} The random-card cooldown is not set up yet. ` +
          "A staff member needs to apply the Supabase migration.",
        flags: MessageFlags.Ephemeral,
      });
    }

    if (user.last_random_card) {
      const lastClaimMs = new Date(user.last_random_card).getTime();
      const remaining = lastClaimMs + COOLDOWNS.randomCard - Date.now();
      if (Number.isFinite(lastClaimMs) && remaining > 0) {
        return interaction.reply({
          content:
            `${EMOJIS.strawberry} You can claim another random card in **` +
            `${formatTime(remaining)}**.`,
          flags: MessageFlags.Ephemeral,
        });
      }
    }

    await interaction.deferReply();

    const { data: cards, error: cardsError } = await supabase
      .from("cards")
      .select("*")
      .eq("droppable", true);

    if (cardsError) throw cardsError;
    if (!cards || cards.length === 0) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} No cards are available right now. Please try again later.`,
      });
    }

    const card = cards[Math.floor(Math.random() * cards.length)] as Card;
    await addCardToInventory(userId, card.card_code);

    let cooldownSaved = true;
    try {
      await updateUser(userId, { last_random_card: new Date().toISOString() });
    } catch (error) {
      cooldownSaved = false;
      console.error("Could not save random-card cooldown:", errorText(error));
    }

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} Random Card Claimed!`)
      .setDescription(
        `**${card.idol}** (\`${card.card_code}\`)\n` +
          `Group: **${card.group}**\n` +
          `Rarity: ${formatRarity(card.rarity)}`,
      )
      .setImage(card.image_url);

    await interaction.editReply({
      content: cooldownSaved
        ? undefined
        : "Your card was added, but the cooldown could not be saved. Please tell a moderator.",
      embeds: [embed],
    });
  } catch (error) {
    console.error("Random-card claim failed:", errorText(error));
    const response = {
      content: `${EMOJIS.strawberry} I couldn't claim a card right now. Please try again later.`,
    };

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(response).catch(() => {});
    } else {
      await interaction
        .reply({ ...response, flags: MessageFlags.Ephemeral })
        .catch(() => {});
    }
  } finally {
    usersClaiming.delete(userId);
  }
}

async function addCardToInventory(userId: string, cardCode: string): Promise<void> {
  const { data: existing, error: findError } = await supabase
    .from("inventory")
    .select("id, quantity")
    .eq("user_id", userId)
    .eq("card_code", cardCode)
    .maybeSingle();

  if (findError) throw findError;

  if (existing) {
    const { error } = await supabase
      .from("inventory")
      .update({ quantity: existing.quantity + 1 })
      .eq("id", existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("inventory").insert({
    user_id: userId,
    card_code: cardCode,
    quantity: 1,
  });
  if (error) throw error;
}

function formatTime(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}
