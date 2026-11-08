import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  ChatInputCommandInteraction,
  Client,
  Collection,
  Events,
  GatewayIntentBits,
} from "discord.js";
import { config } from "./config";
import { registerReadyEvent } from "./events/ready";

type BotCommand = {
  data: { name: string };
  execute: (interaction: ChatInputCommandInteraction) => Promise<unknown>;
};

function loadCommands(): Collection<string, BotCommand> {
  const commands = new Collection<string, BotCommand>();
  const commandsPath = join(__dirname, "commands");

  for (const folder of readdirSync(commandsPath, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;

    const folderPath = join(commandsPath, folder.name);
    const commandFiles = readdirSync(folderPath).filter((file) =>
      /\.(ts|js)$/.test(file),
    );

    for (const file of commandFiles) {
      const command = require(join(folderPath, file)) as Partial<BotCommand>;
      if (
        !command.data ||
        typeof command.data.name !== "string" ||
        typeof command.execute !== "function"
      ) {
        throw new Error(`Invalid command module: ${join(folder.name, file)}`);
      }

      if (commands.has(command.data.name)) {
        throw new Error(`Duplicate slash command: ${command.data.name}`);
      }

      commands.set(command.data.name, command as BotCommand);
    }
  }

  return commands;
}

async function handleInteraction(
  interaction: ChatInputCommandInteraction,
  commands: Collection<string, BotCommand>,
): Promise<void> {
  const command = commands.get(interaction.commandName);

  if (!command) {
    await interaction.reply({
      content: "That command is not available right now.",
      ephemeral: true,
    });
    return;
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown error";
    console.error(`Command /${interaction.commandName} failed: ${detail}`);

    const response = {
      content: "Something went wrong while running that command.",
      ephemeral: true,
    };

    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(response);
    } else {
      await interaction.reply(response);
    }
  }
}

function startBot(): void {
  if (!config.token) {
    throw new Error("Missing DISCORD_TOKEN. Add it to the project's Secrets.");
  }

  const commands = loadCommands();
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  registerReadyEvent(client);

  client.on(Events.InteractionCreate, async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    await handleInteraction(interaction, commands);
  });

  void client.login(config.token).catch((error: unknown) => {
    const detail = error instanceof Error ? error.message : "Unknown error";
    console.error(`Discord login failed: ${detail}`);
    process.exitCode = 1;
  });
}

try {
  startBot();
} catch (error) {
  const detail = error instanceof Error ? error.message : "Unknown error";
  console.error(`Bot startup failed: ${detail}`);
  process.exitCode = 1;
}