interface Answer { response: string | null; responded_at: string | null }
const at = (value: string | null | undefined) => (value ? Date.parse(value) : NaN);

/**
 * What a company said last in a campaign. Its emails are the truth. The note on the campaign can be older, or missing when
 * the reply came while the campaign was still being sent. It wins only if a person wrote it down after the last email.
 */
export function latestAnswer(note: Answer, emails: Answer, approvedAt: string | null): string | null {
  const isOfCampaign = at(emails.responded_at) >= at(approvedAt);
  if (!emails.response || !isOfCampaign) return note.response;
  return note.response && at(note.responded_at) > at(emails.responded_at) ? note.response : emails.response;
}
