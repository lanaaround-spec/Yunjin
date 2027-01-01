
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

type LeaderboardType = "berries" | "cards" | "idol" | "group";

export interface LeaderboardEntry {
  userId: string;
  total: number;
}

interface InventoryCardRow {
  user_id: string;
  quantity: number;
  cards: {
    idol?: string | null;
    group?: string | null;
  } | null;
}

export const data = new SlashCommandBuilder()
  .setName("leaderboard")
  .setDescription("View top players by berries, cards, idol, or group")
  .addStringOption((opt) =>
    opt
      .setName("type")
      .setDescription("Leaderboard type (optional)")
      .setRequired(false)
      .addChoices(
        { name: "Berries", value: "berries" },
        { name: "Card Copies", value: "cards" },
        { name: "Idol", value: "idol" },
        { name: "Group", value: "group" }
      )
  )
  .addStringOption((opt) =>
    opt
      .setName("name")
      .setDescription("Idol or Group name (required for idol/group)")
      .setRequired(false)
  );

export function sortLeaderboardEntries(
  entries: readonly LeaderboardEntry[]
): LeaderboardEntry[] {
  return entries
    .filter(
      (entry) =>
        typeof entry.userId === "string" &&
        Number.isFinite(entry.total) &&
        entry.total > 0
    )
    .sort(
      (a, b) =>
        b.total - a.total || a.userId.localeCompare(b.userId)
    )
    .slice(0, TOP_PLAYERS);
}

async function fetchBerryLeaderboard(): Promise<LeaderboardEntry[]> {
  const { data: users, error } = await supabase
    .from("users")
    .select("id, berries")
    .gt("berries", 0)
    .order("berries", { ascending: false })
    .limit(TOP_PLAYERS);

  if (error) throw error;

  return sortLeaderboardEntries(
    (users ?? []).map((user: any) => ({
      userId: String(user.id),
      total: Number(user.berries),
    }))
  );
}

async function fetchCardCopyLeaderboard(): Promise<LeaderboardEntry[]> {
  const totals = new Map<string, number>();
  let offset = 0;

  while (true) {
    const { data: rows, error } = await supabase
      .from("inventory")
      .select("user_id, quantity")
      .range(offset, offset + INVENTORY_PAGE_SIZE - 1);

    if (error) throw error;
    if (!rows || rows.length === 0) break;

    for (const row of rows as any[]) {
      const userId = String(row.user_id || "");
      const quantity = Number(row.quantity);

      if (!userId || !Number.isFinite(quantity) || quantity <= 0) {
        continue;
      }

      totals.set(
        userId,
        (totals.get(userId) ?? 0) + quantity
      );
    }

    if (rows.length < INVENTORY_PAGE_SIZE) break;

    offset += INVENTORY_PAGE_SIZE;
  }

  return sortLeaderboardEntries(
    [...totals].map(([userId, total]) => ({
      userId,
      total,
    }))
  );
}

async function fetchIdolOrGroupLeaderboard(
  type: "idol" | "group",
  name: string
): Promise<LeaderboardEntry[]> {
  const { data: inv, error } = await supabase
    .from("inventory")
    .select(`
      user_id,
      quantity,
      cards (
        idol,
        group
      )
    `);

  if (error) throw error;
  if (!inv) return [];

  const totals = new Map<string, number>();
  const searchName = name.toLowerCase();

  for (const item of inv as InventoryCardRow[]) {
    if (!item.cards || !item.user_id) continue;

    const cardName =
      type === "idol"
        ? item.cards.idol
        : item.cards.group;

    const matches = cardName
      ?.toLowerCase()
      .includes(searchName);

    if (!matches) continue;

    const quantity = Number(item.quantity) || 0;
    if (quantity <= 0) continue;

    totals.set(
      item.user_id,
      (totals.get(item.user_id) ?? 0) + quantity
    );
  }

  return sortLeaderboardEntries(
    [...totals].map(([userId, total]) => ({
      userId,
      total,
    }))
  );
}

async function fetchDisplayNames(
  interaction: ChatInputCommandInteraction,
  entries: readonly LeaderboardEntry[]
): Promise<Map<string, string>> {
  const names = await Promise.all(
    entries.map(async ({ userId }) => {
      try {
        const user = await interaction.client.users.fetch(userId);

        return [
          userId,
          user.globalName ?? user.username,
        ] as const;
      } catch {
        return [
          userId,
          `Unknown (${userId.slice(0, 6)})`,
        ] as const;
      }
    })
  );

  return new Map<string, string>(names);
}

async function buildLeaderboardEmbed(
  interaction: ChatInputCommandInteraction,
  type: LeaderboardType,
  name?: string
): Promise<EmbedBuilder> {
  let entries: LeaderboardEntry[] = [];

  if (type === "berries") {
    entries = await fetchBerryLeaderboard();
  } else if (type === "cards") {
    entries = await fetchCardCopyLeaderboard();
  } else {
    entries = await fetchIdolOrGroupLeaderboard(
      type,
      name || ""
    );
  }

  const names = await fetchDisplayNames(interaction, entries);

  const lines = entries.map(
    ({ userId, total }, index) => {
      const displayName = names.get(userId) ?? "Unknown";

      const label =
        type === "berries"
          ? `${total.toLocaleString()} berries`
          : `${total.toLocaleString()} cards`;

      const medal =
        index === 0
          ? "🥇"
          : index === 1
            ? "🥈"
            : index === 2
              ? "🥉"
              : `**${index + 1}.**`;

      return `${medal} **${displayName}** — ${label}`;
    }
  );

  const title =
    type === "berries"
      ? "Berry Leaderboard"
      : type === "cards"
        ? "Card Copies Leaderboard"
        : `${type === "idol" ? "Idol" : "Group"} Leaderboard — ${name}`;

  return new EmbedBuilder()
    .setColor(0xff6b81)
    .setTitle(`${EMOJIS.strawberryA1} ${title}`)
    .setDescription(
      lines.length > 0
        ? lines.join("\n")
        : "No data yet."
    )
    .setFooter({
      text:
        type === "berries" || type === "cards"
          ? "Use the buttons to switch views"
          : `Top collectors of ${name}`,
    });
}

export async function execute(
  interaction: ChatInputCommandInteraction
) {
  const type =
    (interaction.options.getString("type") as LeaderboardType) ||
    "berries";

  const name =
    interaction.options.getString("name") || undefined;

  if ((type === "idol" || type === "group") && !name) {
    return interaction.reply({
      content: `${EMOJIS.strawberry} Please provide a name when using idol or group leaderboard.`,
      flags: MessageFlags.Ephemeral,
    });
  }

  await interaction.deferReply();

  try {
    const embed = await buildLeaderboardEmbed(
      interaction,
      type,
      name
    );

    if (type === "berries" || type === "cards") {
      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId("leaderboard:berries")
          .setLabel("Berries")
          .setStyle(
            type === "berries"
              ? ButtonStyle.Primary
              : ButtonStyle.Secondary
          ),
        new ButtonBuilder()
          .setCustomId("leaderboard:cards")
          .setLabel("Card Copies")
          .setStyle(
            type === "cards"
              ? ButtonStyle.Primary
              : ButtonStyle.Secondary
          )
      );

      const message = await interaction.editReply({
        embeds: [embed],
        components: [row],
      });

      const collector = message.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: LEADERBOARD_TIMEOUT,
        filter: (i) => i.user.id === interaction.user.id,
      });

      collector.on("collect", async (i) => {
        const newType: LeaderboardType =
          i.customId === "leaderboard:cards"
            ? "cards"
            : "berries";

        await i.deferUpdate();

        const newEmbed = await buildLeaderboardEmbed(
          interaction,
          newType
        );

        const newRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId("leaderboard:berries")
            .setLabel("Berries")
            .setStyle(
              newType === "berries"
                ? ButtonStyle.Primary
                : ButtonStyle.Secondary
            ),
          new ButtonBuilder()
            .setCustomId("leaderboard:cards")
            .setLabel("Card Copies")
            .setStyle(
              newType === "cards"
                ? ButtonStyle.Primary
                : ButtonStyle.Secondary
            )
        );

        await interaction.editReply({
          embeds: [newEmbed],
          components: [newRow],
        });
      });

      collector.on("end", async () => {
        await interaction.editReply({
          components: [],
        }).catch(() => {});
      });
    } else {
      await interaction.editReply({
        embeds: [embed],
      });
    }
  } catch (error) {
    console.error("Leaderboard error:", error);

    await interaction.editReply({
      content: `${EMOJIS.strawberry} Failed to load leaderboard.`,
      embeds: [],
      components: [],
    });
  }
}
