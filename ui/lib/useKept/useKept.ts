"use client";
import { useCallback, useRef } from "react";
import { forget, put, read, type Store, useJsonStore, useMemoryStore } from "../stores/stores";

type Change<T> = T | ((old: T) => T);
type KeptState<T> = [value: T, set: (change: Change<T>) => void, clear: () => void];

function useStored<T>(store: Store, key: string, initial: T): KeptState<T> {
  const stored = store((state) => state.values[key]) as T | undefined;
  const first = useRef(initial);
  first.current = initial;
  const set = useCallback((change: Change<T>) => {
    const old = read<T>(store, key);
    // A kept value is plain data, so a function is always an update.
    put(store, key, typeof change === "function" ? (change as (old: T) => T)(old === undefined ? first.current : old) : change);
  }, [store, key]);
  const clear = useCallback(() => forget(store, key), [store, key]);
  return [stored === undefined ? initial : stored, set, clear];
}

/** Like useState, but the value is still there after a visit to another tab and after a refresh. Only for values that can be JSON. */
export const useKept = <T>(key: string, initial: T) => useStored(useJsonStore, key, initial);

/** The same, but a refresh clears it. For files and for data from the server. */
export const useKeptInMemory = <T>(key: string, initial: T) => useStored(useMemoryStore, key, initial);
