"use client";
import { useCallback, useState } from "react";
import { errorMessage } from "../errorMessage/errorMessage";
import { forget, put, read, useMemoryStore } from "../stores/stores";

interface ActionState { busy: boolean; error: string | null }
const IDLE: ActionState = { busy: false, error: null };
let unnamed = 0;

/**
 * Runs one action at a time, so a double click does nothing extra, and keeps its error.
 * With a `key` the page still knows that it is running, or why it failed, after a visit to another tab.
 */
export function useAction(key?: string) {
  const [own] = useState(() => `unnamed ${++unnamed}`);
  const name = `action:${key ?? own}`;
  const state = (useMemoryStore((store) => store.values[name]) as ActionState | undefined) ?? IDLE;
  const run = useCallback(async (action: () => Promise<unknown>) => {
    if (read<ActionState>(useMemoryStore, name)?.busy) return;
    put(useMemoryStore, name, { busy: true, error: null });
    try {
      await action();
      forget(useMemoryStore, name);
    } catch (problem) {
      put(useMemoryStore, name, { busy: false, error: errorMessage(problem) });
    }
  }, [name]);
  return { ...state, run };
}
