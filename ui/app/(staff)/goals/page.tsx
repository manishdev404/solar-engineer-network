import Link from "next/link";
import { GoalForm } from "@/features/goals/GoalForm/GoalForm";
import { RunList } from "@/features/runs/RunList/RunList";

export default function GoalsPage() {
  return (
    <>
      <p><Link href="/testers">Testers</Link> · <Link href="/kit">Joining kit</Link></p>
      <GoalForm />
      <RunList />
    </>
  );
}
