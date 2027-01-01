
import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { Card } from "../types";
import { resolveCardImageUrl } from "./card-images";

const CARD_WIDTH = 280;
const CARD_HEIGHT = 400;
const PADDING = 20;
const GAP = 16;

// Collection grid settings (4x3)
const COLLECTION_CARD_WIDTH = 200;
const COLLECTION_CARD_HEIGHT = 280;
const COLLECTION_GAP = 12;
const COLS = 4;
const ROWS = 3;

type CardLayout = "grid" | "horizontal";

export async function mergeCards(
  cards: Card[],
  layout: CardLayout = "grid",
): Promise<Buffer> {
  const count = Math.min(cards.length, 5);
  const maxColumns = layout === "horizontal" ? 5 : 3;
  const columns = Math.min(count, maxColumns);
  const rows = count === 0 ? 0 : Math.ceil(count / maxColumns);

  const width =
    PADDING * 2 +
    columns * CARD_WIDTH +
    Math.max(columns - 1, 0) * GAP;

  const height =
    PADDING * 2 +
    rows * CARD_HEIGHT +
    Math.max(rows - 1, 0) * GAP;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  // Load card images from their resolved R2 URLs.
  const images = await Promise.all(
    cards.slice(0, count).map(async (card) => {
      try {
        const imageUrl = resolveCardImageUrl(card.image_url);
        return await loadImage(imageUrl);
      } catch (error) {
        console.error(
          `[CARDS] Could not load image for ${card.card_code}:`,
          error,
        );
        return null;
      }
    }),
  );

  for (let i = 0; i < count; i++) {
    const img = images[i];
    const column = i % columns;
    const row = Math.floor(i / columns);
    const cardsInRow = Math.min(columns, count - row * columns);
    const rowOffset = ((columns - cardsInRow) * (CARD_WIDTH + GAP)) / 2;

    const x = PADDING + rowOffset + column * (CARD_WIDTH + GAP);
    const y = PADDING + row * (CARD_HEIGHT + GAP);

    if (img) {
      roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, 16);

      ctx.save();
      ctx.clip();
      ctx.drawImage(img, x, y, CARD_WIDTH, CARD_HEIGHT);
      ctx.restore();
    } else {
      ctx.fillStyle = "#2a2a2a";
      roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, 16);
      ctx.fill();
    }
  }

  return canvas.toBuffer("image/png");
}

/**
 * Creates a 4x3 collection progress grid.
 * Owned cards = full color
 * Unowned cards = greyscale
 * Background = transparent
 * No borders
 */
export async function createCollectionGrid(
  allCards: Card[],
  ownedCodes: Set<string>,
): Promise<Buffer> {
  const width =
    COLS * COLLECTION_CARD_WIDTH + (COLS + 1) * COLLECTION_GAP;

  const height =
    ROWS * COLLECTION_CARD_HEIGHT + (ROWS + 1) * COLLECTION_GAP;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  // Load images from their resolved R2 URLs.
  const images = await Promise.all(
    allCards.slice(0, COLS * ROWS).map(async (card) => {
      try {
        const imageUrl = resolveCardImageUrl(card.image_url);
        return await loadImage(imageUrl);
      } catch (error) {
        console.error(
          `[CARDS] Could not load collection image for ${card.card_code}:`,
          error,
        );
        return null;
      }
    }),
  );

  for (
    let i = 0;
    i < Math.min(allCards.length, COLS * ROWS);
    i++
  ) {
    const card = allCards[i];
    const img = images[i];

    const col = i % COLS;
    const row = Math.floor(i / COLS);

    const x =
      COLLECTION_GAP + col * (COLLECTION_CARD_WIDTH + COLLECTION_GAP);

    const y =
      COLLECTION_GAP + row * (COLLECTION_CARD_HEIGHT + COLLECTION_GAP);

    if (img) {
      if (!ownedCodes.has(card.card_code)) {
        ctx.filter = "grayscale(100%) brightness(0.7)";
      } else {
        ctx.filter = "none";
      }

      roundRect(
        ctx,
        x,
        y,
        COLLECTION_CARD_WIDTH,
        COLLECTION_CARD_HEIGHT,
        12,
      );

      ctx.save();
      ctx.clip();
      ctx.drawImage(
        img,
        x,
        y,
        COLLECTION_CARD_WIDTH,
        COLLECTION_CARD_HEIGHT,
      );
      ctx.restore();

      ctx.filter = "none";
    } else {
      ctx.fillStyle = "#2a2a2a";

      roundRect(
        ctx,
        x,
        y,
        COLLECTION_CARD_WIDTH,
        COLLECTION_CARD_HEIGHT,
        12,
      );

      ctx.fill();
    }
  }

  return canvas.toBuffer("image/png");
}

function roundRect(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
