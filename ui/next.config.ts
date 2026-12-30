import type { NextConfig } from "next";

const config: NextConfig = {
  // shared is plain TypeScript with no build step, so Next has to compile it.
  transpilePackages: ["@testabc/shared"],
  // The root AGENTS.md is the only rules file, so Next must not generate its own.
  agentRules: false,
  // The development badge would cover "Sign out" in the sidebar.
  devIndicators: { position: "bottom-right" },
  experimental: { agentUpgrade: false },
};

export default config;
