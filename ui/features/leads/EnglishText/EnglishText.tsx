import { KeptDetails } from "@/components/KeptDetails/KeptDetails";

/** For staff who cannot read the language of an email. */
export function EnglishText({ id, title, text }: { id: string; title: string; text: string | null }) {
  if (!text) return null;
  return <KeptDetails name={`email.english:${id}`} title={title} startOpen><p className="quote" lang="en">{text}</p></KeptDetails>;
}
