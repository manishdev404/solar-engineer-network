import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535),
  UI_URL: z.url(),
  AI_URL: z.url(),
  INTERNAL_API_KEY: z.string().min(32, "must be at least 32 characters"),
  SUPABASE_URL: z.url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string(),
  // Empty means nobody can be emailed, which is the safe default.
  ALLOWED_TEST_EMAILS: z
    .string()
    .default("")
    .transform((list) => list.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean)),
  // The only address that any email goes to. Empty means that no email is sent, which is the safe default.
  SEND_TO_EMAILS: z.string().trim().toLowerCase().pipe(z.email()).optional(),
  SMTP_URL: z.url({ protocol: /^smtps?$/ }).optional(),
  MAIL_FROM: z.string().optional(),
  IMAP_URL: z.url({ protocol: /^imaps?$/ }).optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  // A line like "PORT=" in .env gives an empty string, which should count as missing.
  const filled = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value?.trim()),
  );
  const result = envSchema.safeParse(filled);
  if (result.success) return result.data;

  const problems = result.error.issues.map((issue) => {
    const name = issue.path.join(".");
    return name in filled ? `  ${name}: ${issue.message}` : `  ${name}: missing`;
  });
  throw new Error(
    `backend cannot start. Fix these in backend/.env (see .env.example):\n${problems.join("\n")}`,
  );
}

let cached: Env | undefined;

export function loadEnv(): Env {
  try {
    return (cached ??= parseEnv(process.env));
  } catch (error) {
    // Only the message: a stack trace would hide which variable is wrong.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
