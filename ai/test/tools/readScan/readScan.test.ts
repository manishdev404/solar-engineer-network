import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";
import { readersFor, readScan as readWith } from "../../../src/tools/readScan/readScan";
import { openScan } from "../../../src/tools/readScan/scanReader/scanReader";

// The real reader downloads its model once, so the tests use a stand-in. The PDF is really turned into a picture.
const { recognize, destroy } = vi.hoisted(() => ({ recognize: vi.fn(), destroy: vi.fn(async () => {}) }));
vi.mock("ppu-paddle-ocr", () => ({ PaddleOcrService: class { initialize = async () => {}; recognize = recognize; destroy = destroy; } }));
// Without threads, because a stand-in does not reach into a thread.
const readScan = (body: Buffer, pages: number[]) => readWith(body, pages, openScan, 1);
const scan = readFileSync(new URL("../../fixtures/scan.pdf", import.meta.url));
beforeEach(() => { recognize.mockReset(); destroy.mockClear(); });

it("gives the reader a sharp picture of the page, and keeps its text", async () => {
  recognize.mockResolvedValue({ text: "1 Example Surya Solar 9000000001" });
  expect(await readScan(scan, [1])).toEqual(new Map([[1, "1 Example Surya Solar 9000000001"]]));
  expect(recognize.mock.calls[0]?.[0].width).toBeGreaterThan(1500);
  expect(destroy).toHaveBeenCalledOnce();
});

it("tells an empty page from one that cannot be read, and fails when it has none", async () => {
  recognize.mockResolvedValueOnce({ text: " " });
  expect(await readScan(scan, [1])).toEqual(new Map([[1, " "]]));
  recognize.mockResolvedValueOnce({ text: "one" });
  expect([...(await readScan(scan, [1, 7])).keys()]).toEqual([1]);
  recognize.mockRejectedValueOnce(new Error("the reader stopped"));
  await expect(readScan(scan, [1])).rejects.toThrow("the reader stopped");
  expect(destroy).toHaveBeenCalledTimes(3);
});

it("reads one file at a time, and goes on after a failure", async () => {
  let running = 0;
  recognize.mockImplementation(async () => {
    expect(++running).toBe(1);
    await new Promise((done) => setTimeout(done, 20));
    running--;
    return { text: "x" };
  });
  const [first, broken, third] = await Promise.allSettled([readScan(scan, [1]), readScan(Buffer.from("%PDF-1.4 broken"), [1]), readScan(scan, [1])]);
  expect([first.status, broken.status, third.status]).toEqual(["fulfilled", "rejected", "fulfilled"]);
});

it("chooses the readers by cores, memory and pages, and always has one", () => {
  const GB = 1024 ** 3;
  expect(readersFor(50, 4, 8 * GB)).toBe(2);
  expect(readersFor(50, 4, 0.5 * GB)).toBe(1);
  expect(readersFor(50, 64, 64 * GB)).toBe(8);
  expect(readersFor(1, 16, 32 * GB)).toBe(1);
});

it("shares the pages between the readers, and the others go on when one breaks", async () => {
  let opened = 0;
  const texts = await readWith(scan, [1, 2, 3, 4, 5, 6], async () => {
    const mine = ++opened;
    let broken = false;
    return {
      read: async (page) => {
        await new Promise((done) => setTimeout(done, 2));
        if (mine === 1) { broken = true; throw new Error("out of memory"); }
        return `page ${page} by ${mine}`;
      },
      isBroken: () => broken, close: async () => {},
    };
  }, 3);
  expect(opened).toBe(3);
  // Only the page that the broken one had is missing, and the order is the order of the file.
  expect([...texts.keys()]).toEqual([2, 3, 4, 5, 6]);
});
