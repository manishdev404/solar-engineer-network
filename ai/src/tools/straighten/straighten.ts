import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { DeskewService, ImageProcessor } from "ppu-ocv";

/** The angle is the same on a small copy, and is found there many times faster. */
const MEASURE_SIDE = 1000;
/** Less than this does not disturb the reading. More is not a page that lay a little crooked, so the measurement is wrong. */
const MIN_DEGREES = 0.3;
const MAX_DEGREES = 15;

function onWhite(width: number, height: number) {
  const canvas = createCanvas(width, height);
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, width, height);
  return { canvas, pen };
}

/** Turns a page that was scanned at an angle. Without it the lines of a table get mixed up. */
export async function straighten(page: Canvas): Promise<Canvas> {
  const { width, height } = page;
  const scale = Math.min(1, MEASURE_SIDE / Math.max(width, height));
  const small = onWhite(Math.round(width * scale), Math.round(height * scale));
  small.pen.drawImage(page, 0, 0, small.canvas.width, small.canvas.height);
  await ImageProcessor.initRuntime();
  const degrees = await new DeskewService().calculateSkewAngle(small.canvas);
  if (!(Math.abs(degrees) >= MIN_DEGREES && Math.abs(degrees) <= MAX_DEGREES)) return page;

  const { canvas, pen } = onWhite(width, height);
  pen.translate(width / 2, height / 2);
  pen.rotate((-degrees * Math.PI) / 180);
  pen.drawImage(page, -width / 2, -height / 2);
  return canvas;
}
