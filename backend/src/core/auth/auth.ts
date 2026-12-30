import { createHash } from "node:crypto";
import type { RequestHandler } from "express";
import { db } from "../db/db";

declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

/** One screen asks several questions, and each would ask Supabase about the same login. So a good one counts for a minute. */
const TRUST_MS = 60_000;
const MAX_LOGINS = 100;
const logins = new Map<string, { id: string; until: number }>();

async function userOf(token: string): Promise<string | null> {
  // The token itself is not kept, only a mark of it.
  const mark = createHash("sha256").update(token).digest("hex");
  const known = logins.get(mark);
  if (known && known.until > Date.now()) return known.id;
  logins.delete(mark);
  const { user } = (await db().auth.getUser(token)).data;
  if (!user) return null;
  logins.set(mark, { id: user.id, until: Date.now() + TRUST_MS });
  const [oldest] = logins.keys();
  if (logins.size > MAX_LOGINS && oldest !== undefined) logins.delete(oldest);
  return user.id;
}

export const requireStaff: RequestHandler = async (req, res, next) => {
  const token = req.header("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  const userId = token ? await userOf(token) : null;
  if (!userId) {
    res.status(401).json({ code: "NOT_SIGNED_IN", message: "Please sign in." });
    return;
  }
  req.userId = userId;
  next();
};
