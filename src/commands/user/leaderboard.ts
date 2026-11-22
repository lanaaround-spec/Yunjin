import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChatInputCommandInteraction,
  ComponentType,
  EmbedBuilder,
  MessageFlags,
  SlashCommandBuilder,
} from "discord.js";
import { supabase } from "../../utils/supabase";
import { EMOJIS } from "../../config";

const TOP_PLAYERS = 10;
const INVENTORY_PAGE_SIZE = 1000;
const LEADERBOARD_TIMEOUT = 120_000;

type LeaderboardType = "berries" | "cards";

export interface LeaderboardEntry {
  userId: string;
  total: number;
}

export const data = new SlashCommandBuilder()
  .setName("leaderboard")
  .setDescription("View the top berry balances or card-copy totals");

export function sortLeaderboardEntries(
  entries: readonly LeaderboardEntry[],
): LeaderboardEntry[] {
  return entries
    .filter(
      (entry) =>
        typeof entry.userId === "string" &&
        Number.isFinite(entry.total) &&
        entry.total > 0,
    )
    .sort(
      (a, b) =>
        b.total - a.total || a.userId.localeCompare(b.userId),
    )
    .slice(0, TOP_PLAYERS);
}

export function aggregateCardCopyRows(
  rows: readonly { user_id: string; quantity: number | string | null }[],
): LeaderboardEntry[] {
  const totals = new Map<string, number>();

  for (const row of rows) {
    const quantity = Number(row.quantity);
    if (!row.user_id || !Number.isFinite(quantity) || quantity <= 0) continue;
    totals.set(row.user_id, (totals.get(row.user_id) ?? 0) + quantity);
  }

  return sortLeaderboardEntries(
    [...totals].map(([userId, total]) => ({ userId, total })),
  );
}

async function fetchBerryLeaderboard(): Promise<LeaderboardEntry[]> {
  const { data: users, error } = await supabase
    .from("users")
    .select("id, berries")
    .gt("berries", 0)
    .order("berries", { ascending: false })
    .order("id", { ascending: true })
    .limit(TOP_PLAYERS);

  if (error) throw error;

  return sortLeaderboardEntries(
    (users ?? []).map((user) => ({
      userId: user.id,
      total: Number(user.berries),
    })),
  );
}

async function fetchCardCopyLeaderboard(): Promise<LeaderboardEntry[]> {
  const totals = new Map<string, number>();
  let offset = 0;

  while (true) {
    const { data: rows, error } = await supabase
      .from("inventory")
      .select("id, user_id, quantity")
      .order("id", { ascending: true })
      .range(offset, offset + INVENTORY_PAGE_SIZE - 1);

    if (error) throw error;
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      const quantity = Number(row.quantity);
      if (
        typeof row.user_id !== "string" ||
        !Number.isFinite(quantity) ||
        quantity <= 0
      ) {
        continue;
      }
      totals.set(row.user_id, (totals.get(row.user_id) ?? 0) + quantity);
    }

    if (rows.length < INVENTORY_PAGE_SIZE) break;
    offset += INVENTORY_PAGE_SIZE;
  }

  return sortLeaderboardEntries(
    [...totals].map(([userId, total]) => ({ userId, total })),
  );
}

async function fetchDisplayNames(
  interaction: ChatInputCommandInteraction,
  entries: readonly LeaderboardEntry[],
): Promise<Map<string, string>> {
  const names = await Promise.all(
    entries.map(async ({ userId }) => {
      try {
        const user = await interaction.client.users.fetch(userId);
        return [userId, user.globalName ?? user.username] as const;
      } catch {
        return [userId, `Unknown player (${userId})`] as const;
      }
    }),
  );

  return new Map(names);
}

async function buildLeaderboardEmbed(
  interaction: ChatInputCommandInteraction,
  type: LeaderboardType,
): Promise<EmbedBuilder> {
  const entries =
    type === "berries"
      ? await fetchBerryLeaderboard()
      : await fetchCardCopyLeaderboard();
  const names = await fetchDisplayNames(interaction, entries);

  const lines = entries.map(({ userId, total }, index) => {
    const name = escapeMarkdown(names.get(userId) ?? `Unknown player (${userId})`);
    const totalLabel =
      type === "berries"
        ? `${EMOJIS.strawberry} ${total.toLocaleString()} berries`
        : `${total.toLocaleString()} card ${total === 1 ? "copy" : "copies"}`;
    return `**${index + 1}.** ${name} — ${totalLabel}`;
  });

  const emptyMessage =
    type === "berries"
      ? "No berry balances are available yet."
      : "No cards are owned yet.";

  return new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(
      type === "berries" ? "Berry Leaderboard" : "Card Copies Leaderboard",
    )
    .setDescription(lines.length > 0 ? lines.join("\n") : emptyMessage)
    .setFooter({
      text:
        type === "berries"
          ? "Ranked by current berry balance"
          : "Ranked by total copies currently owned",
    });
}

function buildLeaderboardButtons(
  active: LeaderboardType,
  disabled = false,
): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId("leaderboard:berries")
      .setLabel("Berries")
      .setStyle(
        active === "berries" ? ButtonStyle.Primary : ButtonStyle.Secondary,
      )
      .setDisabled(disabled),
    new ButtonBuilder()
      .setCustomId("leaderboard:cards")
      .setLabel("Card Copies")
      .setStyle(
        active === "cards" ? ButtonStyle.Primary : ButtonStyle.Secondary,
      )
      .setDisabled(disabled),
  );
}

function escapeMarkdown(value: string): string {
  return value.replace(/([\\`*_~|>])/g, "\\$1");
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return typeof error === "string" ? error : "Unknown error";
}

export async function execute(interaction: ChatInputCommandInteraction) {
  let initialEmbed: EmbedBuilder;
  try {
    initialEmbed = await buildLeaderboardEmbed(interaction, "berries");
  } catch (error) {
    console.error("Could not load the leaderboard:", errorText(error));
    return interaction.reply({
      content: "I couldn't load the leaderboard right now. Please try again later.",
      flags: MessageFlags.Ephemeral,
    });
  }

  const message = await interaction.reply({
    embeds: [initialEmbed],
    components: [buildLeaderboardButtons("berries")],
    allowedMentions: { parse: [] },
    fetchReply: true,
  });

  const collector = message.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: LEADERBOARD_TIMEOUT,
    filter: (buttonInteraction) =>
      buttonInteraction.customId.startsWith("leaderboard:"),
  });

  let activeBoard: LeaderboardType = "berries";
  let updating = false;

  collector.on("collect", async (buttonInteraction) => {
    if (updating) {
      await buttonInteraction.deferUpdate();
      return;
    }

    const requestedBoard =
      buttonInteraction.customId === "leaderboard:cards" ? "cards" : "berries";
    updating = true;
    activeBoard = requestedBoard;

    try {
      await buttonInteraction.deferUpdate();
      const embed = await buildLeaderboardEmbed(interaction, requestedBoard);
      await interaction.editReply({
        embeds: [embed],
        components: [buildLeaderboardButtons(requestedBoard)],
        allowedMentions: { parse: [] },
      });
    } catch (error) {
      console.error("Could not switch leaderboard view:", errorText(error));
      await interaction
        .editReply({
          content: "I couldn't load that leaderboard right now. Please try again.",
          embeds: [],
          components: [buildLeaderboardButtons(requestedBoard)],
          allowedMentions: { parse: [] },
        })
        .catch(() => {});
    } finally {
      updating = false;
    }
  });

  collector.on("end", async () => {
    await interaction
      .editReply({
        components: [buildLeaderboardButtons(activeBoard, true)],
      })
      .catch(() => {});
  });
}
