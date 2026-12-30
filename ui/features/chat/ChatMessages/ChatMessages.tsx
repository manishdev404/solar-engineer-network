"use client";
import type { ChatMessage } from "@testabc/shared";
import { useEffect, useRef } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { when } from "@/lib/format/format";
import { useAction } from "@/lib/useAction/useAction";
import styles from "./ChatMessages.module.css";

/** `onHide` is only there for our team. */
export function ChatMessages({ messages, onHide }: { messages: ChatMessage[]; onHide: ((id: number) => Promise<void>) | null }) {
  const list = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction("chat.hide");
  const newest = messages.at(-1)?.id;
  // Only a new message moves the list. Asking again must not pull a person away from what they read.
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [newest]);
  return (
    <>
      <div ref={list} className={styles.list} role="log" aria-label="Messages" tabIndex={0}>
        {messages.length === 0 && <p className="muted">No messages yet. Say hello!</p>}
        {messages.map((message) => (
          <div key={message.id} className={`${styles.message} ${message.mine ? styles.mine : ""}`}>
            <span className={styles.who}><strong>{message.author}</strong>{message.district && ` · ${message.district}`} · {when(message.at)}</span>
            {onHide && <button className={styles.hide} disabled={busy} onClick={() => void run(() => onHide(message.id))}>Hide</button>}
            <p>{message.body}</p>
          </div>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
