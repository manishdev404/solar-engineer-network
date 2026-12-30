import type {
  Audience, AudienceClass, CampaignMetrics, CheckInput, Continuation, Dataset, EditableField, ExtractedBusiness, FieldEdit, Language, LeadResponse, LearningInput, LessonArea, MemberGroup, MetricsRow, NextStep, RequiredField, Reward, SourceRecipe, Stage, Suggestion, Template, VersionText,
} from "@testabc/shared";

export type { Dataset };

/** What the backend returns to the screens. */
export interface RunSummary { id: string; goal: string; status: string; error: string | null; created_at: string }
export interface Step {
  id: number; node: string; tool: string | null; status: string; summary: string;
  detail: Record<string, unknown>; cost_usd: number; duration_ms: number | null; created_at: string;
}
export interface RunDetail {
  /** `heartbeat_at` is the last sign of life of the work. */
  run: RunSummary & { heartbeat_at: string | null; plan: Record<string, unknown> | null; audience: Audience | null };
  steps: Step[];
  totals: { costUsd: number; tokensIn: number; tokensOut: number };
  /** `rank` 1 is the best one for a goal. Null: looked at, but not chosen. */
  leads: { id: string; name: string; district: string | null; state: string | null; website: string | null; trust_score: number | null; latest_verdict: string | null; created_at: string; rank: number | null }[];
  campaigns: { id: string; segment_name: string; status: string; total_cost: number }[];
  /** What "Continue from failure" would do. Null when it has nothing to do. */
  continuation: Continuation | null;
  /** How many of its companies are on the failure list, when the run went to its end. */
  failures: number;
}
export interface DatasetRow extends Dataset {
  created_at: string;
  /** One line for each state of its entries. A state is null when the entry gave none. */
  numbers: { state: string | null; entries: number; companies: number; failures: number }[];
  last_run: { id: string; status: string; error: string | null; created_at: string; continuation: Continuation | null } | null;
}
export interface LeadRow {
  id: string; name: string; kind: string; phone: string | null; email: string | null; website: string | null;
  address: string | null; district: string | null; state: string | null; registered_state: string | null; pincode: string | null;
  gstin: string | null; services: string[]; metadata: string;
  trust_score: number | null; latest_score: number | null; latest_verdict: string | null; needs_review: boolean; review_reasons: string[];
  opted_out_at: string | null; emailed_at: string | null; closed_at: string | null; created_at: string; updated_at: string;
  response: LeadResponse | null; response_level: string | null; responded_at: string | null;
  is_test: boolean;
  /** The test copy that has the conversation with this company. Null: there is none, or the lead has it itself. */
  talk_id: string | null;
  /** Where the lead stands, and what it still needs. The backend works both out. */
  stage: Stage; missing: RequiredField[];
  /** `new_contracts` are those that came after the company joined us. */
  contract_count: number; latest_contract_on: string | null; new_contracts: number;
  sources: { source_url: string; data_sources: { name: string; is_official: boolean } | null }[];
}
export interface LeadEmail {
  id: string; direction: "out" | "in"; address: string; subject: string; body: string; sent_at: string | null;
  response: LeadResponse | null; response_level: string | null; response_quote: string | null;
  approved_at: string | null; created_at: string; note: string | null;
  /** Where it is in the queue. Null when it never was in it. */
  delivery: "queued" | "sending" | "sent" | "failed" | null; delivery_error: string | null;
  /** `english` is what a text in another language says. */
  language: string | null; english: string | null;
}
/** One of the four first emails that a person chooses from. */
export interface EmailOption { id: string; language: Language; number: 1 | 2; subject: string; body: string; english: string | null; note: string | null }
/** What a person said about one AI output. */
export interface SavedHandCheck { businessId: string | null; outputType: "extraction" | "duplicate" | "check" | "segment"; aiOutput: string; isCorrect: boolean; correctValue: string | null; /** Where the person looked. */ note: string | null }
export interface DuplicateSide {
  id: string; name: string; gstin: string | null; phone: string | null; address: string | null;
  district: string | null; pincode: string | null; website: string | null;
}
export interface LeadDetail {
  /** Values that a person or the company itself has given, by field. */
  edits: Partial<Record<EditableField, FieldEdit>>;
  lead: Omit<LeadRow, "sources">;
  sources: {
    id: string; source_url: string; evidence_text: string; extracted: ExtractedBusiness; fetched_at: string;
    data_sources: { name: string; is_official: boolean } | null;
  }[];
  checks: {
    id: string; check_name: CheckInput["checkName"]; result: string; detail: string;
    source_url: string | null; checked_by: "ai" | "human"; checked_at: string;
  }[];
  scores: { id: string; score: number | null; verdict: string; reasons: string[]; created_at: string }[];
  duplicates: { id: string; reason: string; similarity: number | null; a: DuplicateSide; b: DuplicateSide }[];
  contracts: {
    id: string; listed_name: string; number: string | null; work: string | null; authority: string | null; value: string | null;
    given_text: string | null; given_on: string | null; details: string; source_url: string; evidence_text: string; created_at: string;
    data_sources: { name: string; is_official: boolean } | null;
  }[];
}
export interface DatasetSample { recipe: SourceRecipe; records: ExtractedBusiness[] }
export interface Tester {
  id: string; name: string; email: string; language: Language; kind: string; opted_out_at: string | null;
}
/** What a person has to do next with a segment. */
export type SegmentStage = "choose" | "write_rest" | "review" | "approved" | "sent" | "rejected" | "ended";
export interface Segment { id: string; name: string; stage: SegmentStage; companies: number; testers: number; totalCost: number; groups: Record<MemberGroup, number> }
/** All segments of one goal. */
export interface CampaignGroup { runId: string; goal: string; createdAt: string; audience: Audience | null; segments: Segment[] }
export interface Version extends VersionText { id: string; number: number; prompt: string | null; written_by: "ai" | "person"; created_at: string }
/** One email of a campaign. Without `sent_at` it is a follow-up that waits for a person. */
export type CampaignEmail = Pick<LeadEmail, "id" | "direction" | "subject" | "body" | "english" | "language" | "response" | "response_level" | "response_quote" | "sent_at" | "created_at" | "note" | "delivery" | "delivery_error">;
export interface Member {
  /** What was said in this campaign, oldest first, and what has to happen next. */
  sent: CampaignEmail[]; draft: CampaignEmail | null; step: NextStep;
  id: string; status: string; hold_reason: string | null; response: string | null; response_text: string | null; responded_at: string | null; group: MemberGroup;
  /** Where we found it, in words for a message. */
  found: string | null;
  /** The private link. Only a test entry of an approved segment has one. */
  link: string | null;
  business: { id: string; name: string; district: string | null; kind: string; latest_verdict: string | null; is_test: boolean; copy_of: string | null; language: Language | null };
}
export interface SegmentDetail {
  campaign: {
    id: string; run_id: string | null; segment_name: string; segment_reason: string; angle: string; rewards: Reward[]; version_id: string | null; language: Language | null;
    offer_reason: string; engineer_count: number; per_engineer: number; total_cost: number; stage: SegmentStage; reject_reason: string | null;
  };
  versions: Version[];
  templates: Template[];
  members: Member[];
  history: { id: number; actor: string; action: string; detail: Record<string, unknown>; created_at: string }[];
  learning: { suggestions: Suggestion[]; created_at: string } | null;
  /** The budget that is left without this segment. */
  remaining: number;
  metrics: CampaignMetrics;
  kitItems: string[];
  /** Our own test inbox, or null when no email is sent. */
  sendTo: string | null;
}
/** The test entry that stands in for a real company. */
export interface TestCopy { id: string; name: string; emailed_at: string | null }
/** `queued` is how many of the recorded ones are on their way to our test inbox. */
export interface SendResult { recorded: number; queued: number; prepared: number; already: number; skipped: { name: string; reason: string }[] }
/** The companies behind the numbers of a goal. `countedNow`: an older goal kept only the numbers. */
export interface BehindNumbers {
  countedNow: boolean;
  companies: { id: string; name: string; district: string | null; state: string | null; website: string | null; trust_score: number | null; latest_verdict: string | null; group: AudienceClass; why: string | null }[];
}
export interface GoalSource { id: string; name: string; companies: number }
/** What we know about a company that opens its registration link. */
export interface KnownCompany {
  companyName: string; kind: string; fullName: string | null; phone: string | null; email: string | null; website: string | null; gstin: string | null;
  address: string | null; state: string | null; district: string | null; pincode: string | null; services: string[]; areas: string | null;
  projects: string | null; capacity: string | null; certificates: string | null;
}
export interface GivenKit { items: string[]; postedAt: string | null }
/** `company` is null once it has registered. */
export interface Registration { language: Language; registered: boolean; standing: Standing | null; company: KnownCompany | null; offer: Offer | null }
/** The kit is named by its items, and never with what it costs. */
export interface Offer { angle: string; gifts: string[]; extras: Reward[] }
/** What a person who joined sees about themselves. */
export interface Standing {
  referralCode: string; district: string; points: number; position: number; benefit: string;
  next: { label: string; missing: number } | null;
  /** Opens the group chat for this member. */
  chatToken: string;
}
export interface LeaderboardRow { district: string; display_name: string; points: number; position: number; benefit: string }
export interface Lesson {
  id: string; area: LessonArea; instruction: string; because: string; signal: string;
  status: "active" | "retired" | "off"; status_reason: string | null; created_at: string;
  /** Results of the campaigns written before and after it. Only for campaign lessons. */
  before: MetricsRow | null; since: MetricsRow | null;
}
export interface LearningRound {
  id: string; summary: string; input: LearningInput; added: number; retired: number;
  refused: { instruction: string; reason: string }[]; created_at: string;
}
