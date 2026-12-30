"use client";
import { BRAND } from "@testabc/shared";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/Logo/Logo";
import styles from "./MemberNav.module.css";

/** A member's own token stays in the links, so that the way back to the chat is never lost. */
export function MemberNav({ token, isStaff }: { token: string | null; isStaff: boolean }) {
  const path = usePathname();
  const own = token ? `/${token}` : "";
  const links = [{ href: `/leaderboard${own}`, name: "Leaderboard" }, ...(token || isStaff ? [{ href: `/chat${own}`, name: "Group chat" }] : [])];
  return (
    <nav className={styles.bar} aria-label="Members">
      <span className={styles.brand}><Logo />{BRAND.network}</span>
      {links.map(({ href, name }) => <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{name}</Link>)}
      {isStaff && !token && <Link href="/leads">Back to the app</Link>}
    </nav>
  );
}
