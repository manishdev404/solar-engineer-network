import { describe, expect, it } from "vitest";
import { parseEnv } from "../../../src/core/env/env";

const valid = {
  PORT: "4001",
  BACKEND_URL: "http://localhost:4000",
  INTERNAL_API_KEY: "x".repeat(32),
  DATABASE_URL: "postgres://localhost/test",
  LLM_PROVIDER: "groq",
  GROQ_API_KEY: "test",
  MODEL_FAST: "fast",
  MODEL_SMART: "smart",
  PRICE_FAST_IN: "0",
  PRICE_FAST_OUT: "0",
  PRICE_SMART_IN: "0",
  PRICE_SMART_OUT: "0",
};

describe("parseEnv", () => {
  it("accepts complete settings and turns PORT into a number", () => {
    expect(parseEnv(valid).PORT).toBe(4001);
  });

  it("names every variable that is missing or empty", () => {
    const run = () => parseEnv({ ...valid, PORT: "", INTERNAL_API_KEY: undefined });
    expect(run).toThrow(/PORT: missing/);
    expect(run).toThrow(/INTERNAL_API_KEY: missing/);
  });

  it("needs the key of the chosen provider", () =>
    expect(() => parseEnv({ ...valid, LLM_PROVIDER: "xai" })).toThrow(/XAI_API_KEY: missing/));

  it("rejects a wrong value without printing it", () => {
    const run = () => parseEnv({ ...valid, INTERNAL_API_KEY: "short-secret" });
    expect(run).toThrow(/at least 32 characters/);
    expect(run).not.toThrow(/short-secret/);
  });
});
