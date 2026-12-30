import { parentPort, workerData } from "node:worker_threads";
import { messageOf } from "../../../core/util/util";
import { openScan } from "../scanReader/scanReader";
import type { Answer } from "./scanThread";

/** The other side of `scanThread`. It reads the pages that it is asked for, one after the other. */
const port = parentPort;
if (!port) throw new Error("This file only runs as a thread");
const send = (answer: Answer) => port.postMessage(answer);
try {
  const scan = await openScan(workerData as Uint8Array);
  port.on("message", (page: number | null) => {
    const work = page === null ? scan.close().then(() => "closed") : scan.read(page);
    work.then((text) => send({ text }), (error: unknown) => send({ error: messageOf(error) }));
  });
  send({ text: "ready" });
} catch (error) {
  send({ error: messageOf(error) });
}
