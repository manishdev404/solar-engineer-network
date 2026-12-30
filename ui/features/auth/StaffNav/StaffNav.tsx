"use client";
import { BRAND } from "@testabc/shared";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon/Icon";
import { Logo } from "@/components/Logo/Logo";
import { supabase } from "@/lib/supabase/supabase";
import styles from "./StaffNav.module.css";

/** `under` lists the pages that are opened from a tab and have no tab of their own. The leaderboard and the chat are pages for members, so they open without this sidebar. */
const LINKS: { href: string; name: string; icon: IconName; under: string[] }[] = [
  { href: "/", name: "Data extraction", icon: "datasets", under: ["/dataset-files/", "/runs/"] },
  { href: "/map", name: "Map extraction", icon: "map", under: [] },
  { href: "/failures", name: "Failure list", icon: "failures", under: [] },
  { href: "/leads", name: "Leads", icon: "leads", under: ["/leads/"] },
  { href: "/goals", name: "Goals", icon: "goals", under: ["/goals/", "/testers", "/kit"] },
  { href: "/campaigns", name: "Campaigns", icon: "campaigns", under: ["/campaigns/"] },
  { href: "/leaderboard", name: "Leaderboard", icon: "leaderboard", under: [] },
  { href: "/chat", name: "Group chat", icon: "chat", under: [] },
  { href: "/learning", name: "Learning", icon: "learning", under: [] },
];

export function StaffNav() {
  const path = usePathname();
  return (
    <nav className={styles.sidebar} aria-label="Main">
      <div className={styles.brand}><Logo /><span className={styles.text}>{BRAND.network}</span></div>
      {LINKS.map(({ href, name, icon, under }) => (
        <Link key={href} href={href} title={name} className={styles.item}
          aria-current={path === href || under.some((start) => path.startsWith(start)) ? "page" : undefined}>
          <Icon name={icon} /><span className={styles.text}>{name}</span>
        </Link>
      ))}
      <button title="Sign out" className={`${styles.item} ${styles.signOut}`} onClick={() => void supabase().auth.signOut()}>
        <Icon name="signOut" /><span className={styles.text}>Sign out</span>
      </button>
    </nav>
  );
}
