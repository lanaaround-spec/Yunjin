import { SlashCommandBuilder, ChatInputCommandInteraction, EmbedBuilder } from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("pay")
  .setDescription("Pay berries to another user")
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to pay").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt.setName("amount").setDescription("Amount of berries").setRequired(true).setMinValue(1)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  const target = interaction.options.getUser("user", true);
  const amount = interaction.options.getInteger("amount", true);
  const senderId = interaction.user.id;

  if (target.id === senderId) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't pay yourself.`,
      ephemeral: true,
    });
  }

  if (target.bot) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You can't pay bots.`,
      ephemeral: true,
    });
  }

  const sender = await getOrCreateUser(senderId);
  await getOrCreateUser(target.id);

  if (sender.berries < amount) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You only have **${sender.berries.toLocaleString()}** berries.`,
      ephemeral: true,
    });
  }

  // Transfer
  await updateUser(senderId, { berries: sender.berries - amount });

  const targetUser = await getOrCreateUser(target.id);
  await updateUser(target.id, { berries: targetUser.berries + amount });

  const embed = new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberry} Payment Sent!`)
    .setDescription(
      `You paid **${amount.toLocaleString()}** berries to **${target.username}**.`
    )
    .setFooter({ text: `Your new balance: ${(sender.berries - amount).toLocaleString()} berries` });

  await interaction.reply({ embeds: [embed] });
}