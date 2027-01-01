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
import {
  addCardsToInventory,
  formatCopyTotals,
} from "../../utils/card-inventory";
import { resolveCardImageUrl } from "../../utils/card-images";

const usersClaiming = new Set<string>();

export const data = new SlashCommandBuilder()
  .setName("harvest")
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
          "A staff member needs to check the user database.",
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

    if (cardsError) {
      console.error("[HARVEST] Card database error:", cardsError);
      throw cardsError;
    }

    console.log(`[HARVEST] Loaded ${cards?.length ?? 0} droppable cards`);

    if (!cards || cards.length === 0) {
      return interaction.editReply({
        content: `${EMOJIS.strawberry} No cards are available right now. Please try again later.`,
      });
    }

    const card = cards[Math.floor(Math.random() * cards.length)] as Card;

    const copyTotals = await addCardsToInventory(userId, [card]);

    let cooldownSaved = true;

    try {
      await updateUser(userId, {
        last_random_card: new Date().toISOString(),
      });
    } catch (error) {
      cooldownSaved = false;
      console.error("[HARVEST] Could not save cooldown:", errorText(error));
    }

    const imageUrl = resolveCardImageUrl(card.image_url);

    const embed = new EmbedBuilder()
      .setColor(0xff6b81)
      .setTitle(`${EMOJIS.strawberryA1} Random Card Claimed!`)
      .setDescription(
        `**${card.idol}** (\`${card.card_code}\`)\n` +
          `Group: **${card.group}**\n` +
          `Rarity: ${formatRarity(card.rarity)}`,
      )
      .setImage(imageUrl);

    await interaction.editReply({
      content: cooldownSaved
        ? undefined
        : "Your card was added, but the cooldown could not be saved. Please tell a moderator.",
      embeds: [embed],
    });

    await interaction
      .followUp({
        content: formatCopyTotals([card], copyTotals),
        flags: interaction.inGuild() ? MessageFlags.Ephemeral : undefined,
      })
      .catch((error) => {
        console.error(
          "[HARVEST] Could not send copy total:",
          errorText(error),
        );
      });
  } catch (error) {
    console.error("[HARVEST] Command failed:", errorText(error));

    const response = {
      content: `${EMOJIS.strawberry} I couldn't claim a card right now. Please try again later.`,
    };

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(response).catch(() => {});
    } else {
      await interaction
        .reply({
          ...response,
          flags: MessageFlags.Ephemeral,
        })
        .catch(() => {});
    }
  } finally {
    usersClaiming.delete(userId);
  }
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
