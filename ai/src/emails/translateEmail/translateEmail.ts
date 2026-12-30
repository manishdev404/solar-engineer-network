import { BRAND, type EmailText, type Language, moneyIn } from "@testabc/shared";
import { z } from "zod";
import { logger } from "../../core/log/log";
import { callStructured } from "../../core/model/model";
import { messageOf } from "../../core/util/util";
import { sarvamReady, translate } from "../../tools/sarvam/sarvam";

type Regional = Exclude<Language, "en">;
const LANGUAGE: Record<Regional, { name: string; code: string; letters: RegExp }> = {
  te: { name: "Telugu", code: "te-IN", letters: /[\u0C00-\u0C7F]/g },
  mr: { name: "Marathi", code: "mr-IN", letters: /[\u0900-\u097F]/g },
  hi: { name: "Hindi", code: "hi-IN", letters: /[\u0900-\u097F]/g },
};
const SIGNATURE = `${BRAND.network} team`;

/** The English text passed every check. A translation must not add what those checks forbid. */
export function translationProblem({ subject, body }: EmailText, language: Regional, english: EmailText): string | null {
  const text = `${subject}\n${body}`;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if ((text.match(LANGUAGE[language].letters)?.length ?? 0) < letters / 2) return `it is not in ${LANGUAGE[language].name}`;
  if (subject.length > 150 || body.length > 2700) return "it is too long";
  const known = moneyIn(`${english.subject}\n${english.body}`);
  if (/https?:|www\.|\{\{/i.test(text) || moneyIn(text).some((amount) => !known.includes(amount)) || (known.length === 0 && text.includes("₹"))) return "it has a link, an amount or a gap that the English text does not have";
  return null;
}

async function bySarvam({ subject, body }: EmailText, language: Regional): Promise<EmailText> {
  const how = { from: "en-IN", to: LANGUAGE[language].code, style: "formal" } as const;
  // Our name at the end stays as it is.
  const text = body.trimEnd();
  const isSigned = text.endsWith(SIGNATURE);
  const [title, words] = await Promise.all([translate(subject, how), translate(isSigned ? text.slice(0, -SIGNATURE.length) : text, how)]);
  return { subject: title, body: isSigned ? `${words}${SIGNATURE}` : words };
}

const byModel = (email: EmailText, language: Regional): Promise<EmailText> => callStructured({
  tier: "smart", schema: z.object({ subject: z.string(), body: z.string() }), runId: null, node: "email",
  prompt: {
    name: "translate_email",
    system: `Translate this email into natural, polite ${LANGUAGE[language].name}, as one professional writes to another.
Keep the meaning, the paragraphs and every fact. Add nothing and leave nothing out. Keep "${SIGNATURE}" and names of companies as they are.`,
    user: JSON.stringify(email),
  },
});

/** Sarvam knows the Indian languages best. If it does not answer, the other AI translates. */
export async function translateEmail(email: EmailText, language: Regional): Promise<EmailText> {
  const log = logger(null, "email");
  const ways = [...(sarvamReady() ? [{ name: "Sarvam", work: bySarvam }] : []), { name: "The other AI", work: byModel }];
  let problem = "";
  for (const { name, work } of ways) {
    try {
      const translated = await work(email, language);
      problem = translationProblem(translated, language, email) ?? "";
      if (!problem) {
        await log("ok", `${name} translated ${email.subject.length + email.body.length} characters into ${LANGUAGE[language].name}`);
        return translated;
      }
    } catch (error) {
      problem = messageOf(error);
    }
    await log("failed", `${name} could not translate the email: ${problem}`);
  }
  throw new Error(`The email could not be written in ${LANGUAGE[language].name}: ${problem}. Try again, or choose English.`);
}
