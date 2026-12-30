const PATHS = {
  goals: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  datasets: "M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0V6Zm0 0c0 4 16 4 16 0M4 12c0 4 16 4 16 0",
  map: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  failures: "M12 4 2.5 20h19L12 4ZM12 10v5M12 17.6v.1",
  leads: "M4 21V5l9-2v18M13 9h7v12M2 21h20M8 8h1M8 12h1M8 16h1",
  campaigns: "M4 10v4h3l8 4V6l-8 4H4ZM18 9.500a3.500 3.500 0 0 1 0 5M7 14l1.500 6h2.500l-1.200-4.600",
  leaderboard: "M4 20v-7h5v7M9.5 20V5h5v15M15 20v-10h5v10M2 20h20",
  chat: "M4 5h16v11H10l-5 4v-4H4V5ZM8 9h8M8 12h5",
  learning: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3Z",
  signOut: "M10 4H4v16h6M9 12h12M17 8l4 4-4 4",
} as const;
export type IconName = keyof typeof PATHS;

/** Decoration only, so screen readers skip it. The text beside it has the meaning. */
export function Icon({ name }: { name: IconName }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
  );
}
