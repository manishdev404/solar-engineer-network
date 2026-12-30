import type { ReactNode } from "react";
import { MemberShell } from "@/features/members/MemberShell/MemberShell";

export default function MembersLayout({ children }: { children: ReactNode }) {
  return <MemberShell>{children}</MemberShell>;
}
