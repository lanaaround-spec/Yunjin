import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { COOLDOWNS, EMOJIS } from "../../config";

const guessRewardClaims = new Set<string>();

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

  await getOrCreateUser(userId);
  await interaction.deferReply();

  const { data: entries, error } = await supabase
    .from("guess_entries")
    .select("*")
    .eq("type", type);

  if (error || !entries || entries.length === 0) {
    return interaction.editReply({
      content: `${EMOJIS.strawberry} No ${type} entries have been added yet. Staff can add some with \`/guessadmin\`.`,
    });
  }

  const entry = entries[Math.floor(Math.random() * entries.length)];
  const answer = entry.name;
  const imageUrl = entry.image_url || null;
  const displayName = type === "idol" ? "Idol" : "Group";

  // Generate hint
  let hintText = "No hint available";

  if (type === "idol") {
    // 50% chance first letter, 50% chance group
    if (Math.random() < 0.5) {
      hintText = `Starts with **${answer.charAt(0).toUpperCase()}**`;
    } else {
      // Try to find the group from cards table
      const { data: card } = await supabase
        .from("cards")
        .select("group")
        .ilike("idol", answer)
        .limit(1)
        .maybeSingle();

      if (card?.group) {
        hintText = `Group: **${card.group}**`;
      } else {
        hintText = `Starts with **${answer.charAt(0).toUpperCase()}**`;
      }
    }
  } else {
    // Group
    if (Math.random() < 0.5) {
      hintText = `Starts with **${answer.charAt(0).toUpperCase()}**`;
    } else {
      // Try to find a member
      const { data: members } = await supabase
        .from("cards")
        .select("idol")
        .ilike("group", answer)
        .limit(10);

      if (members && members.length > 0) {
        const randomMember = members[Math.floor(Math.random() * members.length)].idol;
        hintText = `One member: **${randomMember}**`;
      } else {
        hintText = `Starts with **${answer.charAt(0).toUpperCase()}**`;
      }
    }
  }

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} Guess the ${displayName}!`)
    .setDescription("Click **Click to Answer** to submit your guess.\nYou can also request a hint!")
    .setFooter({ text: "You have 30 seconds" });

  if (imageUrl) {
    embed.setImage(imageUrl);
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("guess_answer")
      .setLabel("Click to Answer")
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId("guess_hint")
      .setLabel("Hint")
      .setStyle(ButtonStyle.Secondary)
  );

  const message = await interaction.editReply({
    embeds: [embed],
    components: [row],
  });

  const roundEndsAt = Date.now() + 30_000;
  let answerPending = false;
  let answerCompleted = false;
  let hintUsed = false;

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (i) => i.user.id === userId,
  });

  collector.on("collect", async (i) => {
    // Hint button
    if (i.customId === "guess_hint") {
      if (hintUsed) {
        return i.reply({
          content: `${EMOJIS.strawberry} You already used the hint!`,
          flags: MessageFlags.Ephemeral,
        });
      }

      hintUsed = true;
      await i.reply({
        content: `${EMOJIS.strawberryA1} **Hint:** ${hintText}`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    // Answer button
    if (i.customId !== "guess_answer") return;
    if (answerPending) {
      await i.deferUpdate();
      return;
    }
    answerPending = true;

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

    let submitted;
    try {
      submitted = await i.awaitModalSubmit({
        time: Math.max(roundEndsAt - Date.now(), 1),
        filter: (mi) => mi.customId === "guess_modal" && mi.user.id === userId,
      });
    } catch {
      return;
    }

    const userAnswer = submitted.fields.getTextInputValue("answer");
    const isCorrect = isCorrectGuessAnswer(userAnswer, answer);

    if (!isCorrect) {
      await submitted.reply({
        content: `${EMOJIS.strawberry} **Wrong!** The correct answer was **${answer}**.`,
        flags: MessageFlags.Ephemeral,
      });
    } else {
      try {
        const rewardResult = await claimGuessReward(userId);
        if (rewardResult.status === "rewarded") {
          await submitted.reply({
            content:
              `${EMOJIS.strawberryA1} **Correct!** It was **${answer}**!\n` +
              `You earned **${rewardResult.reward.toLocaleString()}** berries!`,
            flags: MessageFlags.Ephemeral,
          });
        } else if (rewardResult.status === "cooldown") {
          await submitted.reply({
            content:
              `${EMOJIS.strawberryA1} **Correct!** It was **${answer}**!\n` +
              `You can claim berries again in **${formatTime(rewardResult.remainingMs)}**.`,
            flags: MessageFlags.Ephemeral,
          });
        } else {
          await submitted.reply({
            content: `${EMOJIS.strawberryA1} **Correct!** It was **${answer}**!`,
            flags: MessageFlags.Ephemeral,
          });
        }
      } catch (error) {
        console.error("Could not save Guess reward:", error);
        await submitted.reply({
          content: `${EMOJIS.strawberryA1} **Correct!** It was **${answer}**!`,
          flags: MessageFlags.Ephemeral,
        });
      }
    }

    answerCompleted = true;
    await interaction.editReply({ components: [] }).catch(() => {});
    collector.stop();
  });

  collector.on("end", async () => {
    if (!answerCompleted) {
      await interaction.editReply({
        content: `${EMOJIS.strawberry} Time's up! The correct answer was **${answer}**.`,
        embeds: [],
        components: [],
      }).catch(() => {});
    }
  });
}

export function normalizeGuessAnswer(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]/gu, "");
}

export function isCorrectGuessAnswer(guess: string, answer: string): boolean {
  const normalizedAnswer = normalizeGuessAnswer(answer);
  return normalizedAnswer.length > 0 && normalizeGuessAnswer(guess) === normalizedAnswer;
}

export function getGuessRewardCooldownRemaining(
  lastGuess: string | null | undefined,
  now = Date.now(),
): number {
  if (!lastGuess) return 0;
  const lastRewardAt = new Date(lastGuess).getTime();
  if (!Number.isFinite(lastRewardAt)) return 0;
  return Math.max(lastRewardAt + (COOLDOWNS as any).guessReward - now, 0);
}

async function claimGuessReward(
  userId: string,
): Promise<
  | { status: "rewarded"; reward: number }
  | { status: "cooldown"; remainingMs: number }
  | { status: "busy" }
> {
  if (guessRewardClaims.has(userId)) return { status: "busy" };

  guessRewardClaims.add(userId);
  try {
    const user = await getOrCreateUser(userId);
    const remainingMs = getGuessRewardCooldownRemaining(user.last_guess);
    if (remainingMs > 0) return { status: "cooldown", remainingMs };

    const reward = Math.floor(Math.random() * (1500 - 500 + 1)) + 500;
    await updateUser(userId, {
      berries: user.berries + reward,
      last_guess: new Date().toISOString(),
    });

    return { status: "rewarded", reward };
  } finally {
    guessRewardClaims.delete(userId);
  }
}

function formatTime(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}