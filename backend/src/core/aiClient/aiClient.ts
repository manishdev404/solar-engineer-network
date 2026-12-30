import { loadEnv } from "../env/env";
import { AppError } from "../errors/errors";

export async function callAi(path: string, body: unknown, timeoutMs = 10_000): Promise<unknown> {
  const env = loadEnv();
  let response: Response;
  try {
    response = await fetch(new URL(path, env.AI_URL), {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-key": env.INTERNAL_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AppError(502, "AI_UNAVAILABLE", "The AI service is not reachable. Please try again.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok) return data;
  const message = data && typeof data === "object" && "message" in data ? String(data.message) : null;
  throw new AppError(502, "AI_FAILED", message ?? "The AI service could not do this.");
}
