import { redirect } from "next/navigation";

/** Older messages have this address. Everybody registers on one page now. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  redirect(`/register/${encodeURIComponent((await params).token)}`);
}
