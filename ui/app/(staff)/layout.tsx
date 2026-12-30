import type { ReactNode } from "react";
import { StaffShell } from "@/features/auth/StaffShell/StaffShell";

export default function StaffLayout({ children }: { children: ReactNode }) {
  return <StaffShell>{children}</StaffShell>;
}
