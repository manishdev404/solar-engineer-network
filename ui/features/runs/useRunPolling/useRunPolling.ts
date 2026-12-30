"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api/api";
import { errorMessage } from "@/lib/errorMessage/errorMessage";
import { read, useMemoryStore } from "@/lib/stores/stores";
import type { RunDetail, Step } from "@/lib/types/types";
import { useKeptInMemory } from "@/lib/useKept/useKept";

const EVERY_MS = 2000;
interface KeptRun { detail: RunDetail | null; steps: Step[] }
const NOTHING: KeptRun = { detail: null, steps: [] };

/** Asks for new steps every 2 seconds and stops when the run ends. It goes on from the steps it already has. `restart` is for a retry. */
export function useRunPolling(id: string) {
  const key = `run:${id}`;
  const [kept, setKept] = useKeptInMemory(key, NOTHING);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let ended = false;
      try {
        const steps = read<KeptRun>(useMemoryStore, key)?.steps ?? [];
        const last = steps.reduce((highest, step) => Math.max(highest, step.id), 0);
        const next = await api.run(id, last);
        if (stopped) return;
        setKept({ detail: next, steps: [...steps, ...next.steps.filter((step) => step.id > last)] });
        setError(null);
        // The server sends at most 500 steps at once, so an ended run may still have more.
        ended = ["completed", "failed"].includes(next.run.status) && next.steps.length === 0;
      } catch (problem) {
        if (stopped) return;
        setError(errorMessage(problem));
      }
      if (!ended) timer = setTimeout(poll, EVERY_MS);
    }
    void poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id, key, setKept, round]);

  const restart = useCallback(() => setRound((n) => n + 1), []);
  return { ...kept, error, restart };
}
