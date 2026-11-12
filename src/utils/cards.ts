import { createCanvas, loadImage } from "@napi-rs/canvas";
import type { Card } from "../types";

const CARD_WIDTH = 280;
const CARD_HEIGHT = 400;
const PADDING = 20;
const GAP = 16;

export async function mergeCards(cards: Card[]): Promise<Buffer> {
  const count = Math.min(cards.length, 3);
  const width = PADDING * 2 + count * CARD_WIDTH + (count - 1) * GAP;
  const height = PADDING * 2 + CARD_HEIGHT;

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  for (let i = 0; i < count; i++) {
    const card = cards[i];
    const x = PADDING + i * (CARD_WIDTH + GAP);
    const y = PADDING;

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