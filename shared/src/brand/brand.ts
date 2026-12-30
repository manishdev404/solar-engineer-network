/**
 * The company that the app speaks for. It is made up, so that an email or a page sent by mistake
 * never speaks for a real one. Change the name here, and the whole app follows.
 */
export const BRAND = {
  name: "Test ABC",
  network: "Test ABC Engineer Network",
  tagline: "Trusted solar engineers, district by district",
  description: "Test ABC is a made-up solar company used to try out this app. It builds a network of trusted engineers, contractors "
    + "and agencies who install and maintain solar systems across India.",
  /** Shown wherever someone outside the team can see the app or get a message. */
  notice: "This is a test. Test ABC is not a real company.",
} as const;
