import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { Card } from "../types";

const CARD_WIDTH = 280;
const CARD_HEIGHT = 400;
const PADDING = 20;
const GAP = 16;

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
    PADDING * 2 + columns * CARD_WIDTH + Math.max(columns - 1, 0) * GAP;
  const height =
    PADDING * 2 + rows * CARD_HEIGHT + Math.max(rows - 1, 0) * GAP;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  for (let i = 0; i < count; i++) {
    const card = cards[i];
    const column = i % columns;
    const row = Math.floor(i / columns);
    const cardsInRow = Math.min(columns, count - row * columns);
    const rowOffset = ((columns - cardsInRow) * (CARD_WIDTH + GAP)) / 2;
    const x = PADDING + rowOffset + column * (CARD_WIDTH + GAP);
    const y = PADDING + row * (CARD_HEIGHT + GAP);

    try {
      const img = await loadImage(card.image_url);
      roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, 16);
      ctx.save();
      ctx.clip();
      ctx.drawImage(img, x, y, CARD_WIDTH, CARD_HEIGHT);
      ctx.restore();

      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, 16);
      ctx.stroke();
    } catch {
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 2;
      roundRect(ctx, x, y, CARD_WIDTH, CARD_HEIGHT, 16);
      ctx.stroke();
    }
  }

  return canvas.toBuffer("image/png");
}

function roundRect(ctx: any, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}