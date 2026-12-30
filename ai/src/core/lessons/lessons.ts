import type { ActiveLesson, LessonArea } from "@testabc/shared";
import { backend } from "../backendClient/backendClient";
import { messageOf } from "../util/util";

/** A list asks many questions in a row. A new lesson may wait a minute. */
const KEEP_MS = 60_000;
let kept: { at: number; lessons: Promise<ActiveLesson[]> } | null = null;

async function load(): Promise<ActiveLesson[]> {
  try {
    return await backend.lessons();
  } catch (error) {
    // Lessons make an answer better. Without them the work still goes on.
    console.error("lessons:", messageOf(error));
    return [];
  }
}

export async function lessonsFor(area: LessonArea): Promise<string[]> {
  if (!kept || Date.now() - kept.at > KEEP_MS) kept = { at: Date.now(), lessons: load() };
  return (await kept.lessons).filter((lesson) => lesson.area === area).map((lesson) => lesson.instruction);
}

/** The fixed rules stay as they are and always win. */
export const withLessons = (system: string, lessons: string[]): string => (lessons.length === 0 ? system : `${system}

Learned from earlier results. Follow these too, but every rule above is stronger:
${lessons.map((lesson) => `- ${lesson}`).join("\n")}`);
