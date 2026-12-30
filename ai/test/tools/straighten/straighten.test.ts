import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { expect, it } from "vitest";
import { straighten } from "../../../src/tools/straighten/straighten";

/** A page with black lines of words, turned by some degrees. */
function page(degrees: number): Canvas {
  const canvas = createCanvas(1400, 1000);
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, 1400, 1000);
  pen.translate(700, 500);
  pen.rotate((degrees * Math.PI) / 180);
  pen.fillStyle = "black";
  for (let y = -350; y <= 350; y += 50) for (let x = -500; x < 500; x += 125) pen.fillRect(x, y, 100, 16);
  return canvas;
}
/** Rows of the picture without any black. A straight page has them between its lines. */
function whiteRows(canvas: Canvas): number {
  const { data } = canvas.getContext("2d").getImageData(200, 150, 1000, 700);
  let rows = 0;
  for (let y = 0; y < 700; y++) if (Array.from({ length: 1000 }, (_, x) => data[(y * 1000 + x) * 4] ?? 0).every((value) => value > 128)) rows++;
  return rows;
}

it("turns a crooked page straight, whichever way it leans, and leaves a straight one alone", async () => {
  for (const degrees of [3, -3]) {
    expect(whiteRows(page(degrees))).toBeLessThan(50);
    expect(whiteRows(await straighten(page(degrees)))).toBeGreaterThan(300);
  }
  const straight = page(0);
  expect(await straighten(straight)).toBe(straight);
});
