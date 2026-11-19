import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

const GUESS_COOLDOWN = 2 * 60 * 1000; // 2 minutes

export const data = new SlashCommandBuilder()
  .setName("guess")
  .setDescription("Guess the idol or group!")
  .addStringOption((opt) =>
    opt
      .setName("type")
      .setDescription("What do you want to guess?")
      .setRequired(true)
      .addChoices(
        { name: "Idol", value: "idol" },
        { name: "Group", value: "group" }
      )
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const type = interaction.options.getString("type", true) as "idol" | "group";
  const userId = interaction.user.id;

  const user = await getOrCreateUser(userId);

  // Cooldown check
  if (user.last_guess) {
    const remaining = new Date(user.last_guess).getTime() + GUESS_COOLDOWN - Date.now();
    if (remaining > 0) {
      const seconds = Math.ceil(remaining / 1000);
      return interaction.reply({
        content: `${EMOJIS.strawberry} You can guess again in **${seconds}s**.`,
        ephemeral: true,
      });
    }
  }

  await interaction.deferReply();

  // Only use entries from guess_entries
  const { data: entries, error } = await supabase
    .from("guess_entries")
    .select("*")
    .eq("type", type);

  if (error || !entries || entries.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} No ${type} entries have been added yet. Staff can add some with \`/guessadmin\`.`,
    });
  }

  // Pick a random entry
  const entry = entries[Math.floor(Math.random() * entries.length)];
  const answer = entry.name;
  const imageUrl = entry.image_url || null;
  const displayName = type === "idol" ? "Idol" : "Group";

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Guess the ${displayName}!`)
    .setDescription("Click the button below to submit your answer.\nCorrect guesses earn **500–1500** berries!")
    .setFooter({ text: "You have 30 seconds" });

  if (imageUrl) {
    embed.setImage(imageUrl);
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("guess_answer")
      .setLabel("Click to Answer")
      .setStyle(ButtonStyle.Primary)
  );

  const message = await interaction.editReply({
    embeds: [embed],
    components: [row],
  });

  // Set cooldown
  await updateUser(userId, {
    last_guess: new Date().toISOString(),
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (i) => i.user.id === userId,
  });

  collector.on("collect", async (i) => {
    if (i.customId !== "guess_answer") return;

    const modal = new ModalBuilder()
      .setCustomId("guess_modal")
      .setTitle(`Guess the ${displayName}`);

    const input = new TextInputBuilder()
      .setCustomId("answer")
      .setLabel(`Who is this ${displayName.toLowerCase()}?`)
      .setStyle(TextInputStyle.Short)
      .setPlaceholder("Type your answer...")
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(input)
    );

    await i.showModal(modal);

    try {
      const submitted = await i.awaitModalSubmit({
        time: 30_000,
        filter: (mi) => mi.customId === "guess_modal" && mi.user.id === userId,
      });

      const userAnswer = submitted.fields.getTextInputValue("answer").toLowerCase().trim();

      const correctAnswers = [
        answer.toLowerCase().trim(),
        answer.toLowerCase().replace(/[^a-z0-9\s]/g, "").trim(),
      ];

      const isCorrect = correctAnswers.some(
        (ans) =>
          userAnswer === ans ||
          userAnswer.includes(ans) ||
          ans.includes(userAnswer)
      );

      if (isCorrect) {
        const reward = Math.floor(Math.random() * (1500 - 500 + 1)) + 500;

        const updatedUser = await getOrCreateUser(userId);
        await updateUser(userId, {
          berries: updatedUser.berries + reward,
        });

        await submitted.reply({
          content: `${EMOJIS.strawberryA1} **Correct!** It was **${answer}**!\nYou earned **${reward.toLocaleString()}** berries!`,
        });
      } else {
        await submitted.reply({
          content: `${EMOJIS.strawberry} **Wrong!** The correct answer was **${answer}**.`,
        });
      }

      // Remove the button after answering
      await interaction.editReply({ components: [] }).catch(() => {});
      collector.stop();
    } catch {
      // Modal timed out
    }
  });

  collector.on("end", async (collected) => {
    if (collected.size === 0) {
      await interaction.editReply({
        content: `${EMOJIS.strawberry} Time's up! The correct answer was **${answer}**.`,
        embeds: [],
        components: [],
      }).catch(() => {});
    }
  });
}