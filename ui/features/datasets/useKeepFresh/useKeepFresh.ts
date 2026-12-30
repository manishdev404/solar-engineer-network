"use client";
import { useEffect } from "react";

const EVERY_MS = 5000;

/** Loads again every 5 seconds while `active`, so the numbers grow in front of the person. */
export function useKeepFresh(active: boolean, reload: () => Promise<void>) {
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => void reload(), EVERY_MS);
    return () => clearInterval(timer);
  }, [active, reload]);
}
