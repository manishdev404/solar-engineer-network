"use client";
import { useParams, usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { useSession } from "@/features/auth/useSession/useSession";
import { MemberNav } from "../MemberNav/MemberNav";

/** The pages that members see: a bar at the top and never the sidebar, also not for our own team. */
export function MemberShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { token } = useParams<{ token?: string }>();
  const { status } = useSession();
  // Without a member's link the chat is the one of the team, and that needs a login.
  const needsLogin = usePathname() === "/chat";
  useEffect(() => {
    if (needsLogin && status === "out") router.replace("/login");
  }, [needsLogin, status, router]);
  return (
    <>
      <MemberNav token={token ?? null} isStaff={status === "in"} />
      <main>{needsLogin && status !== "in" ? <p>Loading…</p> : children}</main>
    </>
  );
}
