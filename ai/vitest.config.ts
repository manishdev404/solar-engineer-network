import { defineConfig } from "vitest/config";

// Fake settings, so no test can reach a real service or spend money.
export default defineConfig({
  test: {
    env: {
      PORT: "4001", BACKEND_URL: "http://backend.test", INTERNAL_API_KEY: "x".repeat(32),
      DATABASE_URL: "postgres://test", LLM_PROVIDER: "groq", GROQ_API_KEY: "test",
      MODEL_FAST: "fast", MODEL_SMART: "smart",
      PRICE_FAST_IN: "1", PRICE_FAST_OUT: "1", PRICE_SMART_IN: "1", PRICE_SMART_OUT: "1",
      GOOGLE_PLACES_API_KEY: "",
    },
  },
});
