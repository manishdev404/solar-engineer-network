import { buildMessage, type Template } from "@testabc/shared";
import type { Member } from "@/lib/types/types";
import styles from "./MessagePreview.module.css";

const EXAMPLE = { name: "Example Solar", found: null };

/** The finished email for one company, made by the same code that sends it. */
export function MessagePreview({ template, member }: { template: Pick<Template, "language" | "subject" | "body">; member?: Member }) {
  const { subject, email } = buildMessage(template, {
    ...(member ? { name: member.business.name, found: member.found } : EXAMPLE), link: member?.link ?? "https://…/register/their-own-private-link",
  });
  return <article className={styles.email} lang={template.language}><div className={styles.subject}>{subject}</div><p className={styles.body}>{email}</p></article>;
}
