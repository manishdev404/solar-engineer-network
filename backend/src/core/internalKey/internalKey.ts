import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

// Hashing first gives equal lengths, which timingSafeEqual requires.
const digest = (value: string) => createHash("sha256").update(value).digest();

export function requireInternalKey(key: string): RequestHandler {
  const expected = digest(key);
  return (req, res, next) => {
    if (timingSafeEqual(digest(req.header("x-internal-key") ?? ""), expected)) return next();
    res.status(401).json({ code: "BAD_KEY", message: "Unauthorized." });
  };
}
