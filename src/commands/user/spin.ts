import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";
import { Card } from "../../types";

const SPIN_COOLDOWN = 0; // 2.5 days

export const data = new SlashCommandBuilder()
  .setName("spin")
  .setDescription("Gamble a card for a chance at something better")
  .addStringOption((opt) =>
    opt
      .setName("card_code")
      .setDescription("The card you want to gamble")
      .setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("mode")
      .setDescription("Gambling mode")
      .setRequired(true)
      .addChoices(
        { name: "Idol Gamble (same idol, higher rarity)", value: "idol" },
        { name: "Random Gamble (any card)", value: "random" }
      )
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const userId = interaction.user.id;
  const cardCode = interaction.options.getString("card_code", true).toUpperCase();
  const mode = interaction.options.getString("mode", true) as "idol" | "random";

  const user = await getOrCreateUser(userId);

  // Cooldown check
  if (user.last_spin) {
    const remaining = new Date(user.last_spin).getTime() + SPIN_COOLDOWN - Date.now();
    if (remaining > 0) {
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can spin again in **${formatTime(remaining)}**.`,
        ephemeral: true,
      });
    }
  }

  // Check if user owns the card
  const { data: inv } = await supabase
    .from("inventory")
    .select("*")
    .eq("user_id", userId)
    .eq("card_code", cardCode)
    .single();

  if (!inv || inv.quantity < 1) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't own \`${cardCode}\`.`,
      ephemeral: true,
    });
  }

  // Get card info
  const { data: sacrificed } = await supabase
    .from("cards")
    .select("*")
    .eq("card_code", cardCode)
    .single();

  if (!sacrificed) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Card not found in database.`,
      ephemeral: true,
    });
  }

  // Confirmation
  const confirmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("spin_confirm")
      .setLabel("Confirm Gamble")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId("spin_cancel")
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary)
  );

  const confirmEmbed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Confirm Card Spin`)
    .setDescription(
      `You are about to gamble:\n**${sacrificed.idol}** (\`${sacrificed.card_code}\`) • Rarity ${sacrificed.rarity}\n\n` +
        `Mode: **${mode === "idol" ? "Idol Gamble" : "Random Gamble"}**\n\n` +
        `This card will be **removed** if you confirm.`
    );

  const msg = await interaction.reply({
    embeds: [confirmEmbed],
    components: [confirmRow],
    fetchReply: true,
  });

  const collector = msg.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (i) => i.user.id === userId,
  });

  collector.on("collect", async (i) => {
    if (i.customId === "spin_cancel") {
      await i.update({
        content: `${EMOJIS.strawberry} Spin cancelled.`,
        embeds: [],
        components: [],
      });
      collector.stop();
      return;
    }

    await i.deferUpdate();

    // Remove the sacrificed card
    if (inv.quantity === 1) {
      await supabase.from("inventory").delete().eq("id", inv.id);
    } else {
      await supabase
        .from("inventory")
        .update({ quantity: inv.quantity - 1 })
        .eq("id", inv.id);
    }

    // === GAMBLE LOGIC ===
    let wonCard: Card | null = null;
    let resultText = "";

    if (mode === "idol") {
      // Idol Gamble - try to get higher rarity of same idol
      const currentRarity = parseInt(sacrificed.rarity) || 1;
      const { data: higherCards } = await supabase
        .from("cards")
        .select("*")
        .ilike("idol", sacrificed.idol)
        .gt("rarity", currentRarity.toString())
        .eq("droppable", true);

      // Success chance decreases the higher you go
      const successChance = currentRarity >= 4 ? 0.12 : currentRarity === 3 ? 0.22 : 0.35;

      if (higherCards && higherCards.length > 0 && Math.random() < successChance) {
        wonCard = higherCards[Math.floor(Math.random() * higherCards.length)];
        resultText = `${EMOJIS.strawberryA1} **JACKPOT!** You got a higher rarity **${wonCard.idol}**!`;
      } else {
        resultText = `${EMOJIS.strawberry} The spin failed... your card is gone.`;
      }
    } else {
      // Random Gamble
      const roll = Math.random();

      if (roll < 0.45) {
        // 45% chance to get nothing
        resultText = `${EMOJIS.strawberry} Unlucky... you got nothing.`;
      } else {
        // Weighted random rarity
        let targetRarity = "1";
        const r = Math.random();
        if (r < 0.45) targetRarity = "1";
        else if (r < 0.75) targetRarity = "2";
        else if (r < 0.90) targetRarity = "3";
        else if (r < 0.97) targetRarity = "4";
        else targetRarity = "5"; // 3% for rarity 5

        const { data: pool } = await supabase
          .from("cards")
          .select("*")
          .eq("rarity", targetRarity)
          .eq("droppable", true);

        if (pool && pool.length > 0) {
          wonCard = pool[Math.floor(Math.random() * pool.length)];
          resultText = `${EMOJIS.strawberryA1} You won **${wonCard.idol}** (Rarity ${wonCard.rarity})!`;
        } else {
          resultText = `${EMOJIS.strawberry} No cards available for that rarity...`;
        }
      }
    }

    // Give the won card if any
    if (wonCard) {
      const { data: existing } = await supabase
        .from("inventory")
        .select("*")
        .eq("user_id", userId)
        .eq("card_code", wonCard.card_code)
        .single();

      if (existing) {
        await supabase
          .from("inventory")
          .update({ quantity: existing.quantity + 1 })
          .eq("id", existing.id);
      } else {
        await supabase.from("inventory").insert({
          user_id: userId,
          card_code: wonCard.card_code,
          quantity: 1,
        });
      }
    }

    // Set cooldown
    await updateUser(userId, { last_spin: new Date().toISOString() });

    const resultEmbed = new EmbedBuilder()
      .setColor(wonCard ? 0x57f287 : 0xed4245)
      .setTitle(`${EMOJIS.strawberryA1} Spin Result`)
      .setDescription(
        `Sacrificed: **${sacrificed.idol}** (\`${sacrificed.card_code}\`)\n\n${resultText}` +
          (wonCard
            ? `\n\n**Received:** ${wonCard.idol} (\`${wonCard.card_code}\`) • Rarity ${wonCard.rarity}`
            : "")
      );

    await interaction.editReply({
      embeds: [resultEmbed],
      components: [],
    });

    collector.stop();
  });

  collector.on("end", async (collected) => {
    if (collected.size === 0) {
      await interaction.editReply({
        content: `${EMOJIS.strawberry} Spin timed out.`,
        embeds: [],
        components: [],
      }).catch(() => {});
    }
  });
}

function formatTime(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  return `${days}d ${hours}h ${minutes}m`;
}