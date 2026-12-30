import { POINTS } from "@testabc/shared";
import Link from "next/link";
import type { Standing } from "@/lib/types/types";
import type { JoinText } from "../joinText/joinText";

/** What a person who joined sees about themselves. */
export function StandingCard({ standing, text }: { standing: Standing; text: JoinText }) {
  const { points, position, district, benefit, next, referralCode, chatToken } = standing;
  return (
    <div className="card">
      <p><strong>{text.points}: {points}</strong> · {benefit}</p>
      <p>{text.position} ({district}): <strong>{position}</strong></p>
      {next && <p className="muted">{next.label}: +{next.missing}</p>}
      <p>{text.yourCode}: <strong>{referralCode}</strong></p>
      <p className="muted">{text.referralHelp}: +{POINTS.referralJoins}</p>
      <p><Link href={`/leaderboard/${chatToken}`}>{text.leaderboard}</Link> · <Link href={`/chat/${chatToken}`}>{text.groupChat}</Link></p>
    </div>
  );
}
