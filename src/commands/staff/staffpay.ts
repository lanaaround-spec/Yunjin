import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits } from "discord.js";
import { getOrCreateUser, updateUser } from "../../utils/economy";
import { config, EMOJIS } from "../../config";

export const data = new SlashCommandBuilder()
  .setName("staffpay")
  .setDescription("Give berries to a user (Staff only)")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addUserOption((opt) =>
    opt.setName("user").setDescription("User to receive berries").setRequired(true)
  )
  .addIntegerOption((opt) =>
    opt.setName("amount").setDescription("Amount of berries").setRequired(true).setMinValue(1)
  );

export async function execute(interaction: ChatInputCommandInteraction) {
  if (!config.owners.includes(interaction.user.id)) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} You don't have permission to use this command.`,
      ephemeral: true,
    });
  }

  const target = interaction.options.getUser("user", true);
  const amount = interaction.options.getInteger("amount", true);

  const user = await getOrCreateUser(target.id);
  await updateUser(target.id, { berries: user.berries + amount });

  await interaction.reply({
    content: `${EMOJIS.strawberryA1} Successfully gave **${amount.toLocaleString()}** berries to **${target.username}**.\nNew balance: **${(user.berries + amount).toLocaleString()}**`,
    ephemeral: true,
  });
}