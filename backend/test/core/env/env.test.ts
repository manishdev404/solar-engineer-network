import { describe, expect, it } from "vitest";
import { parseEnv } from "../../../src/core/env/env";

const valid = {
  PORT: "4000",
  UI_URL: "http://localhost:3000",
  AI_URL: "http://localhost:4001",
  INTERNAL_API_KEY: "x".repeat(32),
  SUPABASE_URL: "http://localhost:54321",
  SUPABASE_SERVICE_ROLE_KEY: "test",
};

describe("parseEnv", () => {
  it("accepts complete settings and turns PORT into a number", () => {
    expect(parseEnv(valid).PORT).toBe(4000);
  });

  it("names every variable that is missing or empty", () => {
    const run = () => parseEnv({ ...valid, PORT: "", INTERNAL_API_KEY: undefined });
    expect(run).toThrow(/PORT: missing/);
    expect(run).toThrow(/INTERNAL_API_KEY: missing/);
  });

  it("rejects a wrong value without printing it", () => {
    const run = () => parseEnv({ ...valid, INTERNAL_API_KEY: "short-secret" });
    expect(run).toThrow(/at least 32 characters/);
    expect(run).not.toThrow(/short-secret/);
  });

  it("takes one address as the test inbox, and refuses a list", () => {
    expect(parseEnv({ ...valid, SEND_TO_EMAILS: " Me@Example.com " }).SEND_TO_EMAILS).toBe("me@example.com");
    expect(() => parseEnv({ ...valid, SEND_TO_EMAILS: "a@example.com,b@example.com" })).toThrow(/SEND_TO_EMAILS/);
    expect(parseEnv(valid).SEND_TO_EMAILS).toBeUndefined();
  });
});
