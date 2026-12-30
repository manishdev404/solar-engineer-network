"use client";
import type { ChangeEvent } from "react";
import { useKept } from "../useKept/useKept";

type Box = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/** A half-filled form that is still there when the person comes back. `field("name")` connects one box to it. */
export function useKeptForm<T extends Record<string, string>>(key: string, empty: T) {
  const [values, setValues, clear] = useKept(`form:${key}`, empty);
  const set = (change: Partial<T>) => setValues((old) => ({ ...old, ...change }));
  const field = (name: keyof T & string) => ({
    name, value: values[name],
    onChange: (event: ChangeEvent<Box>) => set({ [name]: event.target.value } as Partial<T>),
  });
  return { values, field, set, clear };
}

export type Field<T extends Record<string, string>> = ReturnType<typeof useKeptForm<T>>["field"];
