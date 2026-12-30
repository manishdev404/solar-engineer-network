"use client";
import type { ReactNode } from "react";
import { useKept } from "@/lib/useKept/useKept";

/** A part that folds, and stays the way the person left it. */
export function KeptDetails({ name, title, startOpen = false, className, children }: {
  name: string; title: ReactNode; startOpen?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useKept(`open:${name}`, startOpen);
  return (
    <details className={className} open={open} onToggle={(event) => { if (event.currentTarget.open !== open) setOpen(event.currentTarget.open); }}>
      <summary>{title}</summary>{children}
    </details>
  );
}
