"use client";
import { useEffect, useRef } from "react";

/** Repeats something while the page is open and visible, such as looking for what is new. */
export function useEvery(ms: number, isOn: boolean, work: () => Promise<unknown>) {
  const latest = useRef(work);
  latest.current = work;
  useEffect(() => {
    if (!isOn) return;
    const timer = setInterval(() => { if (!document.hidden) void latest.current(); }, ms);
    return () => clearInterval(timer);
  }, [ms, isOn]);
}
