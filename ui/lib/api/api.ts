import type { Place } from "@/lib/places/places";
import type { Audience, ChatMessage, CheckInput, completeBatchSchema, Dataset, DatasetFilter, EditCampaign, EmailText, GoalSources, Language, handCheckSchema, Kit, LeadEdit, LeadMove, LeadStage, NextStep, MapSearch, MapSearchResult, MemberAnswer, newDatasetSchema, NewGoal, newTesterSchema, Page, PageChoice, Rating, RegistrationEmail, RegistrationForm, SaveFromMap, VersionText } from "@testabc/shared";
import type { z } from "zod";
import { supabase } from "../supabase/supabase";
import type {
  BehindNumbers, CampaignGroup, DatasetRow, LeaderboardRow, LeadDetail, LeadEmail, EmailOption, SavedHandCheck, LeadRow, DatasetSample, GivenKit, TestCopy, GoalSource, LearningRound, Lesson, Registration, RunDetail, RunSummary, SegmentDetail, SendResult, Standing, Tester,
} from "../types/types";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL ?? ""}${path}`, {
      method,
      headers: {
        ...(body !== undefined && { "content-type": body instanceof Blob ? body.type : "application/json" }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "OFFLINE", "The server is not reachable. Please try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data?.code ?? "UNKNOWN", data?.message ?? "Something went wrong.");
  return data as T;
}

async function staff<T>(method: string, path: string, body?: unknown): Promise<T> {
  const { data } = await supabase().auth.getSession();
  return request<T>(method, `/api${path}`, body, data.session?.access_token);
}

/** Sends the file as it is. The backend stores it and returns the address and kind for the new dataset. */
async function sendFile<T>(path: string, file: File): Promise<T> {
  const { data } = await supabase().auth.getSession();
  return request<T>("POST", `/api${path}`, new Blob([file], { type: "application/octet-stream" }), data.session?.access_token);
}

const search = (values: Record<string, string | number>) =>
  new URLSearchParams(Object.entries(values).flatMap(([name, value]) => (value ? [[name, String(value)]] : []))).toString();

/** A text with the draft it came from, so that a newer draft is never replaced by it. */
type ReadEmail = EmailText & { draftId: string };

/** An empty value means "all". */
export interface LeadSearch extends Place {
  search: string; phone: string; address: string; verdict: string; response: string; runId: string; datasetId: string;
}

export const api = {
  runs: () => staff<RunSummary[]>("GET", "/runs"),
  startRun: (goal: NewGoal) => staff<{ runId: string }>("POST", "/runs", goal),
  run: (id: string, afterStep: number) => staff<RunDetail>("GET", `/runs/${id}?afterStep=${afterStep}`),
  /** "Continue from failure": the same run goes on with what is not finished. */
  continueRun: (id: string) => staff("POST", `/runs/${id}/retry`),

  leads: (filter: LeadSearch & PageChoice & { stage: LeadStage | "" }) => staff<Page<LeadRow>>("GET", `/leads?${search({ ...filter })}`),
  leadCounts: (filter: LeadSearch) => staff<Record<LeadStage, number>>("GET", `/leads/counts?${search({ ...filter })}`),
  moveLead: (id: string, to: LeadMove) => staff("POST", `/leads/${id}/stage`, { to }),
  failures: (filter: Place & PageChoice & { search: string; datasetId: string; runId: string }) => staff<Page<LeadRow>>("GET", `/failures?${search({ ...filter })}`),
  lookAgain: (batch: z.input<typeof completeBatchSchema>) => staff<{ runId: string }>("POST", "/failures/run", batch),
  rating: (id: string) => staff<Rating>("POST", `/leads/${id}/rating`),
  lead: (id: string) => staff<LeadDetail>("GET", `/leads/${id}`),
  editLead: (id: string, edit: LeadEdit) => staff("PATCH", `/leads/${id}`, edit),
  emails: (id: string) => staff<{ emails: LeadEmail[]; step: NextStep; registration: { registeredAt: string | null; link: string | null }; kit: GivenKit | null; copy: TestCopy | null; sendTo: string | null; inboxReady: boolean }>("GET", `/leads/${id}/emails`),
  emailOptions: (id: string) => staff<{ languages: Language[]; options: EmailOption[] }>("GET", `/leads/${id}/email-options`),
  writeOptions: (id: string) => staff("POST", `/leads/${id}/email-options`),
  rewriteOption: (id: string, optionId: string, suggestion: string) => staff("POST", `/leads/${id}/email-options/${optionId}/rewrite`, { suggestion }),
  chooseOption: (id: string, optionId: string) => staff("POST", `/leads/${id}/email-options/${optionId}/choose`),
  /** The next email after the first one, from what they answered. */
  writeNextEmail: (id: string, note: string | null) => staff("POST", `/leads/${id}/emails/follow-up`, { note }),
  saveEmail: (id: string, text: ReadEmail) => staff("PUT", `/leads/${id}/emails/draft`, text),
  approveEmail: (id: string, text: ReadEmail) => staff("POST", `/leads/${id}/emails/approve`, text),
  welcomeEmail: (id: string) => staff("POST", `/leads/${id}/emails/welcome`),
  kitPosted: (id: string) => staff("POST", `/leads/${id}/kit/posted`),
  kit: () => staff<Kit>("GET", "/kit"),
  saveKit: (kit: Kit) => staff("PUT", "/kit", kit),
  registrationLink: (id: string) => staff<{ link: string }>("POST", `/leads/${id}/registration-link`),
  registrationEmail: (id: string, options: RegistrationEmail) => staff("POST", `/leads/${id}/emails/registration`, options),
  /** Always goes to our own test inbox. `leadId` is the lead that has the conversation from then on. */
  sendEmail: (id: string) => staff<{ leadId: string }>("POST", `/leads/${id}/emails/send`),
  /** A person passes the approved email on by hand. The app sends nothing. */
  passOnEmail: (id: string) => staff<{ text: string }>("POST", `/leads/${id}/emails/passed-on`),
  pasteReply: (id: string, text: string) => staff("POST", `/leads/${id}/emails/reply`, { text }),
  retryEmail: (emailId: string) => staff("POST", `/emails/${emailId}/retry`),
  checkInbox: () => staff<{ found: number }>("POST", "/emails/check"),
  addCheck: (id: string, check: CheckInput) => staff("POST", `/leads/${id}/checks`, check),
  answerDuplicate: (id: string, answer: "merge" | "different") => staff<{ status: string }>("POST", `/duplicates/${id}`, { answer }),
  handChecks: () => staff<SavedHandCheck[]>("GET", "/hand-checks"),
  handCheck: (check: z.infer<typeof handCheckSchema>) => staff("POST", "/hand-checks", check),

  datasets: () => staff<DatasetRow[]>("GET", "/datasets"),
  addDataset: (dataset: z.input<typeof newDatasetSchema>) => staff<Dataset>("POST", "/datasets", dataset),
  uploadFile: (file: File) => sendFile<{ url: string; kind: Dataset["kind"] }>(`/dataset-files?${search({ filename: file.name })}`, file),
  datasetFile: (path: string) => staff<{ url: string }>("GET", `/dataset-files/${path}`),
  testDataset: (id: string, prompt: string, sampleSize: number) => staff<DatasetSample>("POST", `/datasets/${id}/test`, { prompt, sampleSize }),
  approveDataset: (id: string) => staff("POST", `/datasets/${id}/approve`),
  runDataset: (id: string, filter: DatasetFilter | null) => staff<{ runId: string }>("POST", `/datasets/${id}/run`, { filter }),

  /** Not ready while the map of the state is being downloaded. Ask again then. */
  searchMap: (search: MapSearch) => staff<MapSearchResult>("POST", "/map/search", search),
  saveFromMap: (chosen: SaveFromMap) => staff<{ runId: string }>("POST", "/map/save", chosen),

  goalSources: () => staff<{ lists: GoalSource[]; maps: GoalSource[] }>("GET", "/goal-sources"),
  /** Goals that our own database can answer now. */
  goalSuggestions: () => staff<string[]>("GET", "/goal-suggestions"),
  behindGoal: (runId: string) => staff<BehindNumbers>("GET", `/runs/${runId}/companies`),
  behindSources: (sources: GoalSources) => staff<BehindNumbers>("POST", "/goal-audience/companies", sources),
  goalAudience: (sources: GoalSources) => staff<Audience>("POST", "/goal-audience", sources),
  /** Ends a failed goal with the companies that we have. */
  useCurrentData: (runId: string) => staff("POST", `/runs/${runId}/use-current`),
  createCampaign: (runId: string) => staff("POST", `/runs/${runId}/campaign`),

  campaigns: () => staff<CampaignGroup[]>("GET", "/campaigns"),
  campaignOf: (runId: string) => staff<CampaignGroup>("GET", `/campaigns/of/${runId}`),
  segment: (id: string) => staff<SegmentDetail>("GET", `/campaigns/${id}`),
  editSegment: (id: string, edit: EditCampaign) => staff("PATCH", `/campaigns/${id}`, edit),
  regenerate: (id: string, versionId: string, prompt: string) => staff<{ id: string }>("POST", `/campaigns/${id}/versions`, { versionId, prompt }),
  editVersion: (id: string, versionId: string, text: VersionText) => staff<{ id: string }>("POST", `/campaigns/${id}/versions/edit`, { versionId, ...text }),
  chooseVersion: (id: string, versionId: string) => staff("POST", `/campaigns/${id}/choose`, { versionId }),
  unchooseVersion: (id: string) => staff("POST", `/campaigns/${id}/unchoose`),
  writeRest: (id: string) => staff("POST", `/campaigns/${id}/rest`),
  approve: (id: string) => staff("POST", `/campaigns/${id}/approve`),
  reject: (id: string, reason: string) => staff("POST", `/campaigns/${id}/reject`, { reason }),
  backToDraft: (id: string) => staff("POST", `/campaigns/${id}/draft`),
  /** Records the first message for the test entries. With a test inbox, the emails also come there. */
  sendSegment: (id: string) => staff<SendResult>("POST", `/campaigns/${id}/send`),
  /** The AI reads the conversation with one company and writes the next email. Nothing is sent by this. */
  writeFollowUp: (id: string, memberId: string, note: string | null) => staff<{ id: string }>("POST", `/campaigns/${id}/members/${memberId}/follow-up`, { note }),
  sendFollowUp: (id: string, memberId: string, email: EmailText & { draftId: string }) => staff("POST", `/campaigns/${id}/members/${memberId}/follow-up/send`, email),
  answerOf: (id: string, memberId: string, answer: MemberAnswer) => staff<{ response: string }>("POST", `/campaigns/${id}/members/${memberId}/answer`, answer),
  endSegment: (id: string) => staff("POST", `/campaigns/${id}/end`),
  learn: (id: string) => staff("POST", `/campaigns/${id}/learn`),
  testers: () => staff<Tester[]>("GET", "/testers"),
  addTester: (tester: z.input<typeof newTesterSchema>) => staff("POST", "/testers", tester),
  addToCampaign: (id: string, businessId: string) => staff("POST", `/campaigns/${id}/testers`, { businessId }),

  learning: () => staff<{ lessons: Lesson[]; rounds: LearningRound[] }>("GET", "/learning"),
  learnNow: () => staff<{ learned: boolean; message: string }>("POST", "/learning/run"),
  switchLesson: (id: string, on: boolean) => staff("POST", `/learning/lessons/${id}`, { on }),

  registration: (token: string) => request<Registration>("GET", `/public/registration/${encodeURIComponent(token)}`),
  register: (token: string, form: RegistrationForm) => request<{ standing: Standing | null }>("POST", `/public/registration/${encodeURIComponent(token)}`, form),
  leave: (token: string) => request("POST", `/public/registration/${encodeURIComponent(token)}/opt-out`),
  /** With a member's own token, or without one for our team. */
  chat: (token: string | null) => (token ? request<ChatMessage[]>("GET", `/public/chat/${encodeURIComponent(token)}`) : staff<ChatMessage[]>("GET", "/chat")),
  sendChat: (token: string | null, post: { body: string }) => (token ? request("POST", `/public/chat/${encodeURIComponent(token)}`, post) : staff("POST", "/chat", post)),
  hideMessage: (id: number) => staff("POST", `/chat/${id}/hide`),
  leaderboard: (districts: string[]) => request<LeaderboardRow[]>("GET", `/public/leaderboard?${search({ districts: districts.join(",") })}`),
};
