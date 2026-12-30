/** A longer piece took a free model nearly two minutes, and then its answer came too late. */
export const CHUNK_LENGTH = 2500;
/** For an account with few tokens per minute. */
export const SMALL_CHUNK_LENGTH = 1800;
export const CHUNK_OVERLAP_LINES = 12;

/** Chunks overlap by a few lines so that an entry on the border is whole in one of them. */
export function splitText(text: string, maxLength = CHUNK_LENGTH): string[] {
  const chunks: string[] = [];
  let chunk: string[] = [];
  let length = 0;
  let fresh = 0;
  const lines = text.split("\n").flatMap((line) => line.match(new RegExp(`.{1,${maxLength / 2}}`, "gs")) ?? []);
  for (const line of lines) {
    if (length + line.length > maxLength && fresh > 0) {
      chunks.push(chunk.join("\n"));
      chunk = chunk.slice(-CHUNK_OVERLAP_LINES);
      length = chunk.join("\n").length;
      if (length > maxLength / 2) { chunk = []; length = 0; }
      fresh = 0;
    }
    chunk.push(line);
    length += line.length + 1;
    fresh++;
  }
  if (fresh > 0) chunks.push(chunk.join("\n"));
  return chunks;
}
