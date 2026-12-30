import { ErrorText } from "../ErrorText/ErrorText";

/** Shown until the first data arrives, or if it cannot be loaded. */
export function Loading({ error }: { error: string | null }) {
  return error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>;
}
