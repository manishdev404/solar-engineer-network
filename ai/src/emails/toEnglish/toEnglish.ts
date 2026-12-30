import { logger } from "../../core/log/log";
import { messageOf } from "../../core/util/util";
import { detectLanguage, sarvamReady, translate } from "../../tools/sarvam/sarvam";

const ENGLISH = "en-IN";

/** Which language a reply is in, and what it says in English. A problem here never stops the reading of the reply. */
export async function toEnglish(text: string): Promise<{ language: string | null; english: string | null }> {
  let language: string | null = null;
  if (!sarvamReady()) return { language, english: null };
  try {
    language = await detectLanguage(text);
    if (!language || language === ENGLISH) return { language, english: null };
    return { language, english: await translate(text, { from: language, to: ENGLISH, style: "chat" }) };
  } catch (error) {
    await logger(null, "email")("failed", `The reply could not be translated: ${messageOf(error)}`);
    return { language, english: null };
  }
}
