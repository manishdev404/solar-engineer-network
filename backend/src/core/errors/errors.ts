import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { DbError } from "../db/db";

/** An error whose message is safe and useful to show. */
export class AppError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const DB_RULES: Record<string, string> = {
  OVER_PER_ENGINEER_LIMIT: "The offer is more than Rs 1,000 per engineer.",
  OVER_TOTAL_BUDGET: "This would take approved campaigns over the Rs 1,00,000 total budget.",
  OVER_CAMPAIGN_BUDGET: "This reward is more than the campaign has left.",
  NOT_APPROVED: "This campaign has not been approved.",
  REAL_BUSINESS_CANNOT_BE_MESSAGED: "Only testers can receive messages. This is a real business.",
  OPTED_OUT: "This person has opted out and cannot be messaged.",
  APPROVED_CAMPAIGN_IS_LOCKED: "An approved campaign cannot be changed. Move it back to draft first.",
  SENT_CAMPAIGN_IS_FINAL: "This campaign has been sent, so it can no longer change.",
  INVALID_REWARD_AMOUNT: "Each reward must be a whole number of rupees from 0 to 1,000.",
  CANNOT_MIX_TEST_AND_REAL: "A tester cannot be merged with a real business.",
};

export function describeError(error: unknown): { status: number; body: Record<string, unknown> } {
  if (error instanceof ZodError) {
    const fields = Object.fromEntries(
      error.issues.map((issue) => [issue.path.join(".") || "body", issue.message]),
    );
    const message = Object.entries(fields).map(([name, text]) => `${name}: ${text}`).join("; ");
    return { status: 400, body: { code: "INVALID_INPUT", message, fields } };
  }
  if (error instanceof AppError) {
    return { status: error.status, body: { code: error.code, message: error.message } };
  }
  if (error instanceof DbError) {
    const rule = Object.keys(DB_RULES).find((code) => error.message.startsWith(code));
    // Postgres and Supabase have their own codes for a column, table, link or function that does not exist.
    if (["42703", "PGRST200", "PGRST202", "PGRST204", "PGRST205"].includes(error.code ?? "")) {
      return { status: 503, body: { code: "DATABASE_NOT_READY",
        message: "The database is missing a column or a table. In the Supabase SQL editor, run the files in supabase/migrations that you have not run yet." } };
    }
    if (rule) return { status: 409, body: { code: rule, message: DB_RULES[rule] } };
  }
  // express.json() marks bad JSON and oversized bodies with a 4xx status.
  if (error instanceof Error && "status" in error && typeof error.status === "number"
      && error.status >= 400 && error.status < 500) {
    return { status: error.status, body: { code: "BAD_REQUEST", message: "The request could not be read." } };
  }
  return { status: 500, body: { code: "INTERNAL", message: "Something went wrong. Please try again." } };
}

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const { status, body } = describeError(error);
  if (status === 500) console.error(`${req.method} ${req.path}`, error);
  res.status(status).json(body);
};
