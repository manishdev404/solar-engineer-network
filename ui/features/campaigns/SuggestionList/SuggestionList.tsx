import type { Suggestion } from "@testabc/shared";

export function SuggestionList({ suggestions }: { suggestions: Suggestion[] }) {
  return (
    <>
      <h2>Suggestions for the next campaign</h2>
      {suggestions.length === 0 && <p className="muted">These results do not support a change yet.</p>}
      {suggestions.map((suggestion, i) => (
        <div className="card" key={i}>
          <strong>{suggestion.change}</strong> <span className="badge">{suggestion.signal}</span>
          <div>Based on: {suggestion.number}</div><div>How we will know: {suggestion.howWeWillKnow}</div>
        </div>
      ))}
    </>
  );
}
