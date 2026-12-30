import { BRAND } from "../../brand/brand";
import type { Language } from "../../common/common";
import type { Template } from "../campaign";

interface Frame { hello: string; link: string; found: string; team: string; stop: string }
/** Fixed texts, so that the link, the test notice and the way out are on every message. */
const FRAME: Record<Language, Frame> = {
  en: {
    hello: "Hello {name},", link: "See the offer and register here:", found: "We found your company on: {found}.", team: `${BRAND.network} team`,
    stop: `${BRAND.notice} If you do not want messages from us, reply with STOP or choose "Opt out" on that page.`,
  },
  te: {
    hello: "నమస్కారం {name},", link: "ఆఫర్ చూసి ఇక్కడ నమోదు చేసుకోండి:", found: "మీ కంపెనీ వివరాలు మాకు ఇక్కడ దొరికాయి: {found}.", team: `${BRAND.network} team`,
    stop: "ఇది ఒక పరీక్ష. Test ABC నిజమైన కంపెనీ కాదు. మా సందేశాలు వద్దనుకుంటే, STOP అని రిప్లై ఇవ్వండి లేదా ఆ పేజీలో \"వైదొలగండి\" ఎంచుకోండి.",
  },
  mr: {
    hello: "नमस्कार {name},", link: "ऑफर पहा आणि येथे नोंदणी करा:", found: "तुमच्या कंपनीची माहिती आम्हाला येथे मिळाली: {found}.", team: `${BRAND.network} team`,
    stop: "ही एक चाचणी आहे. Test ABC ही खरी कंपनी नाही. आमचे संदेश नको असल्यास, STOP असे उत्तर द्या किंवा त्या पानावर \"बाहेर पडा\" निवडा.",
  },
  hi: {
    hello: "नमस्ते {name},", link: "ऑफ़र देखें और यहाँ पंजीकरण करें:", found: "आपकी कंपनी की जानकारी हमें यहाँ मिली: {found}।", team: `${BRAND.network} team`,
    stop: "यह एक परीक्षण है। Test ABC कोई असली कंपनी नहीं है। हमारे संदेश नहीं चाहिए, तो STOP लिखकर जवाब दें या उस पेज पर \"बाहर निकलें\" चुनें।",
  },
};

const isShouted = (name: string) => /\p{Lu}/u.test(name) && !/\p{Ll}/u.test(name);
/** "SVS" has no vowel, so it is an abbreviation and stays as it is. */
const calm = (word: string) => (/[AEIOUY]/.test(word) ? word.charAt(0) + word.slice(1).toLowerCase() : word);

/** The name of the company itself, without the mark of its test copy. */
export const ownName = (name: string): string => name.replace(/\s*\(test copy\)\s*$/i, "");

/** "M/s. KAKATIYA ENERGIES PVT. LTD." as a person would write it: "Kakatiya Energies". */
export function greetingName(name: string): string {
  const short = ownName(name).replace(/^\s*m\s*\/\s*s\b\.?\s*/i, "").replace(/[\s,]*\(?\b(pvt|private)\b\.?\)?.*$/i, "").replace(/[\s,]*\b(ltd|limited|llp)\b\.?\s*$/i, "")
    .replace(/\s+/g, " ").trim().replace(/[,.]+$/, "") || name.trim();
  return isShouted(short) ? short.replace(/\p{L}+/gu, calm) : short;
}

/** A follow-up: what was written for this one company, then the same link and sign-off. The opt-out line is added when it is saved. */
export const followUpText = (language: Language, message: string, link: string): string =>
  [message.trim(), `${FRAME[language].link}\n${link}`, FRAME[language].team].join("\n\n");

export interface MessageFor { name: string; link: string; /** Where we found the company. Null for a test entry. */ found: string | null }
export interface BuiltMessage { subject: string; email: string }

/** The finished message for one company: the same words for everyone, with their own name, link and source. */
export function buildMessage(template: Pick<Template, "language" | "subject" | "body">, { name, link, found }: MessageFor): BuiltMessage {
  const frame = FRAME[template.language];
  // Replacement functions, because "$&" in a business name has a special meaning in a string.
  const hello = frame.hello.replace("{name}", () => greetingName(name));
  const source = found ? `${frame.found.replace("{found}", () => found)} ` : "";
  const button = `${frame.link}\n${link}`;
  return {
    subject: template.subject,
    email: [hello, template.body, button, frame.team, `${source}${frame.stop}`].join("\n\n"),
  };
}
