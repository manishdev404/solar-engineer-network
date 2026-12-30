"use client";
import type { MetricsRow } from "@testabc/shared";
import { Badge } from "@/components/Badge/Badge";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { api } from "@/lib/api/api";
import { day } from "@/lib/format/format";
import type { Lesson } from "@/lib/types/types";
import { useAction } from "@/lib/useAction/useAction";

const joined = (row: MetricsRow | null) => (row ? `${row.joined} of ${row.sent} joined` : "no campaign");

export function LessonCard({ lesson, reload }: { lesson: Lesson; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction(`lesson:${lesson.id}`);
  const active = lesson.status === "active";
  return (
    <div className="card">
      <strong>{lesson.instruction}</strong> <Badge value={lesson.status} />
      <div>Because: {lesson.because}</div>
      <div className="muted">{lesson.signal} · {day(lesson.created_at)}{lesson.status_reason && ` · ${lesson.status_reason}`}</div>
      {lesson.area === "campaign" && <div className="muted">Before this lesson: {joined(lesson.before)}. Since: {joined(lesson.since)}.</div>}
      <button disabled={busy} onClick={() => void run(async () => { await api.switchLesson(lesson.id, !active); await reload(); })}>
        {active ? "Switch off" : "Switch on"}
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
