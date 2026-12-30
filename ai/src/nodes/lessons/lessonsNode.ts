import { type LearningAnswer, learningAnswerSchema, type LearningInput } from "@testabc/shared";
import { callStructured } from "../../core/model/model";
import { lessonsPrompt } from "./lessons.prompt";

/** Only suggests. The backend checks every lesson before a prompt gets it. */
export const learnLessons = (input: LearningInput): Promise<LearningAnswer> =>
  callStructured({ tier: "smart", prompt: lessonsPrompt(input), schema: learningAnswerSchema, runId: input.runId, node: "learn" });
