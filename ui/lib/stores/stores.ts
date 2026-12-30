import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface Kept { values: Record<string, unknown> }

/** Drafts, filters and what is open. Saved as JSON for this browser tab, so it also survives a page refresh. */
export const useJsonStore = create<Kept>()(persist((): Kept => ({ values: {} }), {
  // Raise the version when the shape of a kept value changes. Older values are then dropped.
  name: "testabc-ui", version: 1, storage: createJSONStorage(() => sessionStorage),
}));

/** Data from the server, chosen files and running actions. Never saved: it is private, large, or cannot be JSON. */
export const useMemoryStore = create<Kept>()((): Kept => ({ values: {} }));

export type Store = typeof useJsonStore | typeof useMemoryStore;

/** Each key belongs to one hook, so a value always has the type it was stored with. */
export const read = <T>(store: Store, key: string) => store.getState().values[key] as T | undefined;

export function put(store: Store, key: string, value: unknown) {
  store.setState(({ values }) => ({ values: { ...values, [key]: value } }));
}

export function forget(store: Store, key: string) {
  store.setState(({ values }) => {
    const { [key]: _gone, ...rest } = values;
    return { values: rest };
  });
}

/** For sign-out: the next person must not see anything of this one. */
export function clearStores() {
  useJsonStore.setState({ values: {} });
  useMemoryStore.setState({ values: {} });
}
