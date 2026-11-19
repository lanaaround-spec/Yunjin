import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("massgift")
  .setDescription("Gift multiple specific cards at once")
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to gift to").setRequired(true)
  )
  .addStringOption((opt) =>
    opt
      .setName("cards")
      .setDescription("Card codes separated by spaces or commas (e.g. CODE1 CODE2 CODE3)")
      .setRequired(true)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user", true);
  const cardsInput = interaction.options.getString("cards", true);
  const senderId = interaction.user.id;

  if (target.id === senderId) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't gift to yourself.`,
      ephemeral: true,
    });
  }

  if (target.bot) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't gift to bots.`,
      ephemeral: true,
    });
  }

  await getOrCreateUser(senderId);
  await getOrCreateUser(target.id);

  // Parse card codes
  const cardCodes = cardsInput
    .split(/[\s,]+/)
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

  if (cardCodes.length === 0) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Please provide at least one card code.`,
      ephemeral: true,
    });
  }

  if (cardCodes.length > 25) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can only gift up to 25 cards at once.`,
      ephemeral: true,
    });
  }

  const gifted: string[] = [];
  const failed: string[] = [];

  for (const code of cardCodes) {
    const { data: inv } = await supabase
      .from("inventory")
      .select("*")
      .eq("user_id", senderId)
      .eq("card_code", code)
      .single();

    if (!inv || inv.quantity < 1) {
      failed.push(code);
      continue;
    }

    // Remove from sender
    if (inv.quantity === 1) {
      await supabase.from("inventory").delete().eq("id", inv.id);
    } else {
      await supabase
        .from("inventory")
        .update({ quantity: inv.quantity - 1 })
        .eq("id", inv.id);
    }

    // Add to target
    const { data: existing } = await supabase
      .from("inventory")
      .select("*")
      .eq("user_id", target.id)
      .eq("card_code", code)
      .single();

    if (existing) {
      await supabase
        .from("inventory")
        .update({ quantity: existing.quantity + 1 })
        .eq("id", existing.id);
    } else {
      await supabase.from("inventory").insert({
        user_id: target.id,
        card_code: code,
        quantity: 1,
      });
    }

    gifted.push(code);
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Mass Gift Result`)
    .setDescription(
      `Gifted to **${target.username}**\n\n` +
        (gifted.length
          ? `**Successfully gifted (${gifted.length}):**\n${gifted.map((c) => `\`${c}\``).join(", ")}`
          : "No cards were gifted.") +
        (failed.length
          ? `\n\n**Failed (not owned):**\n${failed.map((c) => `\`${c}\``).join(", ")}`
          : "")
    );

  await interaction.reply({ embeds: [embed] });
}