"use client";
import { type Language, type Template } from "@testabc/shared";
import { Tabs } from "@/components/Tabs/Tabs";
import type { SegmentDetail } from "@/lib/types/types";
import { useKept } from "@/lib/useKept/useKept";
import { LANGUAGE } from "../LanguageNames/languageNames";
import { MessagePreview } from "../MessagePreview/MessagePreview";
import styles from "./MessagePanel.module.css";

interface Open { language: Language; memberId: string }

/** The first message of the segment, one text at a time: what is written on the left, and what one company would read on the right. */
export function MessagePanel({ detail: { campaign, members }, templates, locked, onEdit }: {
  detail: SegmentDetail; templates: Template[]; locked: boolean; onEdit: (templates: Template[]) => void;
}) {
  const [open, setOpen] = useKept<Open>(`segment.message:${campaign.id}`, { language: "en", memberId: "" });
  const show = (change: Partial<Open>) => setOpen((old) => ({ ...old, ...change }));
  const languages = [...new Set(templates.map(({ language }) => language))];
  const language = languages.includes(open.language) ? open.language : "en";
  const template = templates.find((one) => one.language === language);
  if (!template) return null;
  const change = (part: Partial<Template>) => onEdit(templates.map((one) => (one === template ? { ...one, ...part } : one)));
  const member = members.find((one) => one.id === open.memberId) ?? members[0];
  return (
    <>
      <div className={styles.bar}>
        <Tabs label="Language" value={language} onChange={(value) => show({ language: value })} options={languages.map((one) => ({ value: one, text: LANGUAGE[one] }))} />
      </div>
      <div className={styles.panel}>
        {!locked && (
          <div className="card">
            <strong>Text</strong>
            <label>Subject<input lang={language} value={template.subject} maxLength={150} onChange={(e) => change({ subject: e.target.value })} /></label>
            <label>Email<textarea lang={language} rows={14} value={template.body} onChange={(e) => change({ body: e.target.value })} /></label>
            <p className="muted">Without greeting, link and sign-off: the program adds them.</p>
          </div>
        )}
        <div>
          <label>Preview for
            <select value={member?.id ?? ""} onChange={(e) => show({ memberId: e.target.value })}>
              {members.map(({ id, business }) => <option key={id} value={id}>{business.name}{business.is_test ? " (TEST)" : ""}</option>)}
            </select>
          </label>
          <MessagePreview template={template} member={member} />
        </div>
      </div>
    </>
  );
}
