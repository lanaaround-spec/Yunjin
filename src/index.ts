import { readdirSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:http";
import {
  ChatInputCommandInteraction,
  Client,
  Collection,
  Events,
  GatewayIntentBits,
  MessageFlags,
  ButtonInteraction,
  EmbedBuilder,
} from "discord.js";
import { config } from "./config";
import { registerReadyEvent } from "./events/ready";
import { handleSharedDropClaim } from "./utils/drop-claims";
import { startReminderChecker } from "./utils/reminders";
import { logCommandUsage, logButtonUsage } from "./utils/command-logger";

type BotCommand = {
  data: { name: string };
  execute: (interaction: ChatInputCommandInteraction) => Promise<unknown>;
};

const OWNER_ID = "1403958587843149937";

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;

  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; code?: unknown };
    const message =
      typeof candidate.message === "string" ? candidate.message.trim() : "";
    const code =
      typeof candidate.code === "string" || typeof candidate.code === "number"
        ? String(candidate.code)
        : "";

    if (message && code) return `${message} (code ${code})`;
    if (message) return message;
    if (code) return `Error code ${code}`;
  }

  return "Unknown error";
}

/** Log button clicks to owner's DMs */
async function logButtonUsage(interaction: ButtonInteraction, client: Client) {
  try {
    const owner = await client.users.fetch(OWNER_ID).catch(() => null);
    if (!owner) return;

    const embed = new EmbedBuilder()
      .setColor(0x57f287)
      .setTitle("Button Clicked")
      .addFields(
        {
          name: "User",
          value: `${interaction.user.tag} (\`${interaction.user.id}\`)`,
          inline: true,
        },
        {
          name: "Custom ID",
          value: `\`${interaction.customId}\``,
          inline: false,
        },
        {
          name: "Server",
          value: interaction.guild
            ? `${interaction.guild.name} (\`${interaction.guild.id}\`)`
            : "Direct Message",
          inline: false,
        },
        {
          name: "Channel",
          value: interaction.channel
            ? `<#${interaction.channel.id}> (\`${interaction.channel.id}\`)`
            : "Unknown",
          inline: false,
        }
      )
      .setTimestamp();

    await owner.send({ embeds: [embed] }).catch(() => {});
  } catch (error) {
    console.error("Failed to log button:", error);
  }
}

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
    try {
      await interaction.reply({
        content: "That command is not available right now.",
        flags: MessageFlags.Ephemeral,
      });
    } catch {
      // ignore
    }
    return;
  }

  try {
    await command.execute(interaction);
  } catch (error) {
    const detail = describeError(error);
    console.error(`Command /${interaction.commandName} failed: ${detail}`);

    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      (error as any).code === 10062
    ) {
      return;
    }

    try {
      const response = {
        content: "Something went wrong while running that command.",
        flags: MessageFlags.Ephemeral,
      } as const;

      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(response);
      } else {
        await interaction.reply(response);
      }
    } catch {
      // Interaction already expired — ignore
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

  (global as any).client = client;

  registerReadyEvent(client);

  client.on(Events.InteractionCreate, async (interaction) => {
    // ===== BUTTONS =====
    if (interaction.isButton()) {
      // Log every button click
      logButtonUsage(interaction, client);

      // Shared drop claims
      if (interaction.customId.startsWith("shared_drop:")) {
        try {
          await handleSharedDropClaim(interaction);
        } catch (error) {
          const detail = describeError(error);
          console.error(`Shared drop claim failed: ${detail}`);

          try {
            const response = {
              content: "The claim could not be completed. Please try again.",
              flags: MessageFlags.Ephemeral,
            } as const;

            if (interaction.deferred || interaction.replied) {
              await interaction.followUp(response);
            } else {
              await interaction.reply(response);
            }
          } catch {
            // ignore
          }
        }
        return;
      }

      // Other buttons can be handled here later if needed
      return;
    }

    // ===== SLASH COMMANDS =====
    if (!interaction.isChatInputCommand()) return;

    // Log every slash command
    logCommandUsage(interaction, client);

    await handleInteraction(interaction, commands);
  });

  client.once(Events.ClientReady, () => {
    console.log(`Logged in as ${client.user?.tag}`);
    startReminderChecker(client);
  });

  // Simple health check server for Render
  const port = process.env.PORT || 3000;
  createServer((req, res) => {
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Bot is running");
  }).listen(port, () => {
    console.log(`Health check server listening on port ${port}`);
  });

  void client.login(config.token).catch((error: unknown) => {
    const detail = describeError(error);
    console.error(`Discord login failed: ${detail}`);
    process.exitCode = 1;
  });
}

try {
  startBot();
} catch (error) {
  const detail = describeError(error);
  console.error(`Bot startup failed: ${detail}`);
  process.exitCode = 1;
}
