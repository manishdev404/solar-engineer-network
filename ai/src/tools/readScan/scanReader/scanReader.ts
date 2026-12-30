import { createCanvas, loadImage } from "@napi-rs/canvas";
import { PaddleOcrService } from "ppu-paddle-ocr";
import { getDocumentProxy, renderPageAsImage } from "unpdf";
import { straighten } from "../../straighten/straighten";

/** 200 dots per inch. A PDF counts in 72. */
const SCALE = 200 / 72;

/** Reads single pages of one scanned PDF. */
export interface ScanReader {
  read(page: number): Promise<string>;
  close(): Promise<void>;
  /** True when it stopped working, so that it cannot read any other page either. */
  isBroken?(): boolean;
}
export type OpenScan = (body: Uint8Array) => Promise<ScanReader>;

export const openScan: OpenScan = async (body) => {
  // The PDF reader takes the bytes away from whoever gave them, so it gets its own copy.
  const pdf = await getDocumentProxy(new Uint8Array(body));
  // With its memory pool switched on it takes twice the memory, for the same speed.
  const reader = new PaddleOcrService({ session: { executionProviders: ["cpu"], enableCpuMemArena: false, enableMemPattern: false, intraOpNumThreads: 2 } });
  const close = async () => {
    await pdf.loadingTask.destroy();
    await reader.destroy();
  };
  try {
    await reader.initialize();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    close,
    async read(page) {
      const picture = await loadImage(await renderPageAsImage(pdf, page, { scale: SCALE, canvasImport: () => import("@napi-rs/canvas") }));
      const canvas = createCanvas(picture.width, picture.height);
      canvas.getContext("2d").drawImage(picture, 0, 0);
      return (await reader.recognize(await straighten(canvas), { noCache: true })).text;
    },
  };
};
