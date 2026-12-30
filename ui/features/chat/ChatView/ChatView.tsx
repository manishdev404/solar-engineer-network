"use client";
import { BRAND } from "@testabc/shared";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { ErrorText } from "@/components/ErrorText/ErrorText";
import { Loading } from "@/components/Loading/Loading";
import { api } from "@/lib/api/api";
import { useLoad } from "@/lib/useLoad/useLoad";
import { ChatBox } from "../ChatBox/ChatBox";
import { ChatMessages } from "../ChatMessages/ChatMessages";

const ASK_AGAIN_MS = 5_000;

/** One room for all members and our team. A member comes with their own token, the team with its login. */
export function ChatView() {
  const { token = null } = useParams<{ token?: string }>();
  const { data, error, reload } = useLoad(`chat:${token ?? "staff"}`, () => api.chat(token));
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) void reload(); }, ASK_AGAIN_MS);
    return () => clearInterval(timer);
  }, [reload]);
  if (!data) return <Loading error={error} />;
  return (
    <>
      <h1>Group chat</h1>
      <p className="muted">{BRAND.notice} Every member can read this, so do not write bank details, ID numbers or passwords here.</p>
      <ChatMessages messages={data} onHide={token ? null : async (id) => { await api.hideMessage(id); await reload(); }} />
      <ErrorText>{error}</ErrorText>
      <ChatBox token={token} onSent={reload} />
    </>
  );
}
