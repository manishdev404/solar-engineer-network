"use client";
import { hasSources } from "@testabc/shared";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { useAction } from "@/lib/useAction/useAction";
import { useLoad } from "@/lib/useLoad/useLoad";
import { useKept } from "@/lib/useKept/useKept";
import { useOpenPage } from "@/lib/useOpenPage/useOpenPage";
import { SourcePicker } from "../SourcePicker/SourcePicker";
import { useChosenSources } from "../useChosenSources/useChosenSources";

const FOR_CHOSEN = "Invite the companies that are ready to join us.";
const EXAMPLE = "Find 3 solar companies in Hyderabad, Telangana";

export function GoalForm() {
  const openPage = useOpenPage();
  const [goal, setGoal, clearGoal] = useKept("goal", "");
  const { sources, setSources, clear } = useChosenSources();
  // Without an answer there are only no suggestions, so an error is not shown.
  const { data: suggestions } = useLoad("goal.suggestions", api.goalSuggestions);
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
          <textarea required={!chosen} minLength={5} maxLength={1000} rows={3} value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={chosen ? FOR_CHOSEN : EXAMPLE} />
        </label>
        {!chosen && !goal && suggestions && suggestions.length > 0 && <p className="row"><span className="muted">Ready now:</span>{suggestions.map((one) => <button key={one} type="button" onClick={() => setGoal(one)}>{one}</button>)}</p>}
        <SourcePicker sources={sources} onChange={setSources} />
        <button className="primary" disabled={busy}>{busy ? "Starting…" : "Start"}</button>
        <ErrorText>{error}</ErrorText>
      </form>
    </>
  );
}
