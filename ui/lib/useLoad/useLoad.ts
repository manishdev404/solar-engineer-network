"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage } from "../errorMessage/errorMessage";
import { useMemoryStore } from "../stores/stores";

const PREFIX = "load:";
/** Every filter gives another list. Only the newest lists are kept. */
const MAX_KEPT = 30;
const requests = new Map<string, number>();

function keep(name: string, value: unknown) {
  useMemoryStore.setState(({ values }) => {
    const { [name]: _old, ...rest } = values;
    const tooOld = Object.keys(rest).filter((one) => one.startsWith(PREFIX)).slice(0, 1 - MAX_KEPT);
    for (const one of tooOld) delete rest[one];
    return { values: { ...rest, [name]: value } }; // at the end, as the newest
  });
}

/**
 * Loads data for a page. The last answer is shown at once when the person comes back, and a new one is loaded behind it.
 * `key` must name the kind of data and everything `load` depends on, because all pages share the kept answers.
 */
export function useLoad<T>(key: string, load: () => Promise<T>) {
  const name = PREFIX + key;
  const kept = useMemoryStore((state) => state.values[name]) as T | undefined;
  const [error, setError] = useState<string | null>(null);
  // While another filter loads, the page keeps showing what it had.
  const shown = useRef<T | null>(null);
  if (kept !== undefined) shown.current = kept;
  const latest = useRef({ name, load });
  latest.current = { name, load };

  const reload = useCallback(async () => {
    const { name, load } = latest.current;
    const mine = (requests.get(name) ?? 0) + 1;
    requests.set(name, mine);
    // A slower, older answer must not replace a newer one, and must not touch a page that has moved on.
    const isNewest = () => requests.get(name) === mine;
    try {
      const value = await load();
      if (!isNewest()) return;
      keep(name, value);
      if (latest.current.name === name) setError(null);
    } catch (problem) {
      if (isNewest() && latest.current.name === name) setError(errorMessage(problem));
    }
  }, []);
  useEffect(() => { void reload(); }, [name, reload]);
  return { data: shown.current, error, reload };
}
