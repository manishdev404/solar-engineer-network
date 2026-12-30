"use client";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { StaffNav } from "../StaffNav/StaffNav";
import { useSession } from "../useSession/useSession";
import styles from "./StaffShell.module.css";

/** Shows staff pages only to signed-in users. The backend does the real check on every request. */
export function StaffShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, error } = useSession();
  useEffect(() => {
    if (status === "out") router.replace("/login");
  }, [status, router]);

  if (status === "in") {
    return (
      <div className={styles.shell}>
        <StaffNav />
        <main className={styles.content}>{children}</main>
      </div>
    );
  }
  return <main>{error ? <ErrorText>{error}</ErrorText> : <p>Loading…</p>}</main>;
}
