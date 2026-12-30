import { joinMetadata, POINTS, REGISTRATION_CONSENT, type RegistrationForm } from "@testabc/shared";
import { db, DbError, maybe, must } from "../../../core/db/db";
import { AppError } from "../../../core/errors/errors";
import { markOpened, optOutInvite } from "../../campaigns/invites/invites";
import { draftWelcome } from "../../emails/service/emails.service";
import { type Standing, standingOf } from "../../joining/standing/standing";
import { cleanGstin, cleanPhone, cleanWebsite, GSTIN_TAKEN } from "../../leads/clean/clean";
import { normalizeName, normalizePlace } from "../../leads/normalize/normalize";
import { findOpenRegistration, findRegistration, offerOf } from "../invite/invite";
import { findReferrer, thankReferrer } from "../referral/referral";
import { giveRewards } from "../rewards/rewards";

const CONTACT_LABEL = "Contact person";

/** The value of one "Label: value" line that a list or a website gave. */
const fact = (metadata: string, label: string) =>
  metadata.split("\n").find((line) => line.toLowerCase().startsWith(`${label.toLowerCase()}:`))?.slice(label.length + 1).trim() || null;

/** What the page starts with: the details we have, for the company to check. */
export async function openRegistration(token: string | undefined) {
  const { language, registered, company, invite } = await findOpenRegistration(token);
  if (invite) await markOpened(invite);
  return {
    language, registered, offer: invite && !registered ? await offerOf(invite) : null,
    standing: registered ? await standingOf("business_id", company.id) : null,
    company: registered ? null : {
      companyName: company.name, kind: company.kind, fullName: fact(company.metadata, CONTACT_LABEL),
      phone: company.phone, email: company.email, website: company.website, gstin: company.gstin,
      address: company.address, state: company.state, district: company.district, pincode: company.pincode,
      services: company.services, areas: fact(company.metadata, "Areas served"),
      projects: fact(company.metadata, "Projects completed"), capacity: fact(company.metadata, "Capacity installed"), certificates: fact(company.metadata, "Certificates"),
    },
  };
}

const ALREADY_REGISTERED = new AppError(409, "ALREADY_REGISTERED", "This company has already registered. Reload the page.");
const REFUSED: [RegExp, AppError][] = [
  [/businesses_gstin_live/, GSTIN_TAKEN],
  [/members_phone_key/, new AppError(409, "PHONE_TAKEN", "Another member already has this phone number.")],
  [/ALREADY_REGISTERED/, ALREADY_REGISTERED],
  [/NOT_APPROVED/, new AppError(409, "NOT_APPROVED", "This offer is not open.")],
];

/** Updates the company behind the link. It never makes a second record. */
export async function register(token: string | undefined, form: RegistrationForm): Promise<{ standing: Standing | null }> {
  const { token: valid, company, registered, invite } = await findOpenRegistration(token);
  // Messages go to testers only, so nobody else can have received this link.
  if (!company.is_test) throw new AppError(403, "NOT_A_TESTER", "This test is open only to testers.");
  if (registered) throw ALREADY_REGISTERED;
  const [phone, gstin, website] = [cleanPhone(form.phone), cleanGstin(form.gstin), cleanWebsite(form.website)];
  const referrer = await findReferrer(form.referralCode, { phone, businessId: company.id });

  // First, so that they stand above what a list or a website said.
  const facts = [
    `Confirmed by the company: ${new Date().toISOString().slice(0, 10)}`, `${CONTACT_LABEL}: ${form.fullName}`,
    form.engineers !== null && `Engineers and technicians: ${form.engineers}`,
    form.years !== null && `Years in business: ${form.years}`, form.areas && `Areas served: ${form.areas}`,
    form.projects && `Projects completed: ${form.projects}`, form.capacity && `Capacity installed: ${form.capacity}`,
    form.certificates && `Certificates: ${form.certificates}`, `T-shirt size: ${form.shirtSize}`,
  ].filter(Boolean).join("\n");
  const replaced = new Set(facts.split("\n").map((line) => line.split(":")[0]!.toLowerCase()));
  const kept = String(company.metadata).split("\n").filter((line) => !replaced.has(line.split(":")[0]!.toLowerCase())).join("\n");
  let memberId: string;
  try {
    // From a campaign link, the campaign counts the join in the same step.
    memberId = await must(db().rpc(invite ? "register_invited" : "register_partner", {
      ...(invite && { p_invite: invite.id }), p_token: valid,
      p_company: {
        name: form.companyName, name_normalized: normalizeName(form.companyName), kind: form.kind, phone, email: form.email, website, gstin,
        address: form.address, state: form.state, district: normalizePlace(form.district), pincode: form.pincode,
        services: form.services, metadata: joinMetadata(facts, kept),
      },
      p_member: { full_name: form.fullName, display_name: form.displayName, consent_text: REGISTRATION_CONSENT[form.language] },
      // The same reasons as for joining with a campaign, so that nobody gets these points twice.
      p_points: [{ reason: "joined", points: POINTS.join }, { reason: "completed skills", points: POINTS.completeSkills }],
    }));
  } catch (error) {
    const refused = error instanceof DbError && REFUSED.find(([pattern]) => pattern.test(error.message));
    if (refused) throw refused[1];
    throw error;
  }
  // They are registered now. If the welcome email cannot be written, a person can do it on the page of the company.
  await draftWelcome(company.id, form.language, "system").catch((error: unknown) => console.error("welcome email not written:", error instanceof Error ? error.message : error));
  // After the kit, which every partner gets. The referral bonus is not for them but for the one who refers somebody.
  const extras = async () => {
    if (invite) await giveRewards(memberId, invite.campaign_id, invite.campaigns.rewards.filter(({ kind }) => kind !== "referral_bonus"));
    if (referrer) await thankReferrer(referrer, memberId);
  };
  await extras().catch((error: unknown) => console.error("rewards not given:", error instanceof Error ? error.message : error));
  // For the same reason a problem with showing the points must not look like a failure.
  return { standing: await standingOf("business_id", company.id).catch(() => null) };
}

/** Before or after registering. It also takes the member off the leaderboard and out of the chat. */
export async function leave(token: string | undefined): Promise<void> {
  const { company, invite } = await findRegistration(token);
  const now = new Date().toISOString();
  await maybe(db().from("businesses").update({ opted_out_at: now }).eq("id", company.id).is("opted_out_at", null));
  await maybe(db().from("members").update({ opted_out_at: now }).eq("business_id", company.id).is("opted_out_at", null));
  if (invite) await optOutInvite(invite);
}
