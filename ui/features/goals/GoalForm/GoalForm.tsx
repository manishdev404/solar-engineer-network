"use client";
import { hasSources } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useKept } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { SourcePicker } from "../SourcePicker/SourcePicker";
import { useChosenSources } from "../useChosenSources/useChosenSources";

const FOR_CHOSEN = "Invite the companies that are ready to join us.";
const EXAMPLES = ["Find 20 reliable solar installers near Warangal and get them to join us.", "Top 10 solar companies in Telangana", "Find 5 solar contractors in Pune with a website"];

export function GoalForm() {
  const openPage = useOpenPage();
  const [goal, setGoal, clearGoal] = useKept("goal", "");
  const { sources, setSources, clear } = useChosenSources();
  const { busy, error, run } = useAction("goal.start");
  const chosen = hasSources(sources);
  return (
    <>
      <h1>What do you want to do?</h1>
      <form onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const { runId } = await api.startRun({ goal: goal.trim() || FOR_CHOSEN, ...sources });
          clearGoal();
          clear();
          openPage(`/goals/${runId}`);
        });
      }}>
        <label>Goal
          <textarea required={!chosen} minLength={5} maxLength={1000} rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={chosen ? FOR_CHOSEN : EXAMPLES[0]} />
        </label>
        {!chosen && !goal && <p className="row">{EXAMPLES.map((one) => <button key={one} type="button" onClick={() => setGoal(one)}>{one}</button>)}</p>}
        <SourcePicker sources={sources} onChange={setSources} />
        <button className="primary" disabled={busy}>{busy ? "Starting…" : "Start"}</button>
        <ErrorText>{error}</ErrorText>
      </form>
    </>
  );
}
