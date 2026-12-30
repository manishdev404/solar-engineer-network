import { BENEFITS, POINTS } from "@testabc/shared";

export function EarnPoints() {
  return (
    <div className="card">
      <strong>How to earn points</strong>
      <p>Join: {POINTS.join} · Tell us your skills: {POINTS.completeSkills} · Someone joins with your referral code: {POINTS.referralJoins}</p>
      <p className="muted">{[...BENEFITS].reverse().map(({ label, from }) => `${label} from ${from} points`).join(" · ")}</p>
    </div>
  );
}
