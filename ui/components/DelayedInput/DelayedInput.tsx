"use client";
import { useEffect, useState } from "react";

const WAIT_MS = 300;

/** A filter to type in. It waits until the person stops typing, so that not every letter asks the server. */
export function DelayedInput({ label, placeholder, value, onChange, numeric = false }: {
  label: string; placeholder: string; value: string; onChange: (text: string) => void; numeric?: boolean;
}) {
  const [text, setText] = useState(value);
  // For a filter that is cleared from outside. A space at the end is still being typed, so it stays.
  useEffect(() => setText((old) => (old.trim() === value ? old : value)), [value]);
  useEffect(() => {
    const timer = setTimeout(() => onChange(text.trim()), WAIT_MS);
    return () => clearTimeout(timer);
  }, [text, onChange]);
  return <label>{label}<input type="search" inputMode={numeric ? "tel" : undefined} value={text} maxLength={numeric ? 20 : 100} placeholder={placeholder} onChange={(e) => setText(e.target.value)} /></label>;
}
