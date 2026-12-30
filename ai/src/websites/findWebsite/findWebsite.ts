import type { Lead } from "../../core/lead/lead";

/** An address at one of these says nothing about the business's own website. */
const MAIL_PROVIDERS = /^(gmail|googlemail|yahoo|ymail|rocketmail|hotmail|outlook|live|msn|rediff|rediffmail|icloud|me|aol|proton|protonmail|zoho|zohomail|sify|bsnl|vsnl|airtelmail|in|mail)\.|\.(gov|nic)\.in$/i;

/** Addresses we already know or can work out for free: its website, then the domain of its email. */
export function knownWebsites(lead: Pick<Lead, "website" | "email">): string[] {
  const domain = lead.email?.split("@")[1]?.toLowerCase();
  const fromEmail = domain && !MAIL_PROVIDERS.test(domain) ? [`https://${domain}/`, `http://www.${domain}/`] : [];
  return [...(lead.website ? [lead.website] : []), ...fromEmail];
}
