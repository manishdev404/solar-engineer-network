# Test ABC Engineer Network: rules for the coding assistant

Read this file and `BUILD_PLAN.md` before writing code. Build only the step you are asked for.

## What we are building

An operations manager types a goal such as "Find 20 reliable solar installers near Warangal and get them to join us." The system plans, finds real businesses, removes duplicates, checks and scores them, and drafts campaigns. A human approves. Testers receive the campaign, join on a mobile page, and their results produce suggestions for the next campaign.

## Modules

| Folder | Stack | Owns |
|---|---|---|
| `ui/` | Next.js (App Router), TypeScript | Screens only. Talks to `backend`. Uses Supabase only for login. |
| `backend/` | Node, Express, TypeScript | Database, login check, approval, sending, limits. |
| `ai/` | Node, Express, TypeScript, LangGraph.js | Planning, scraping, extraction, evidence, campaign writing. |
| `shared/` | TypeScript, Zod | Schemas and types used by all three. |
| `supabase/migrations/` | SQL | `001_init.sql`. |

## Rules that must never be broken

1. Never invent a business, a source link or evidence. Missing values are `null`.
2. `ai` never writes to app tables. It calls the backend's `/internal` API. Its only direct database use is LangGraph checkpoints, in the separate schema `langgraph`.
3. The database enforces Rs 1,000 per engineer and Rs 1,00,000 total. Never remove, bypass or move those triggers.
4. AI never calculates the score, the budget or an approval. Code does.
5. Messages go only to businesses with `is_test = true` whose email is in `ALLOWED_TEST_EMAILS`.
6. Text from a scraped page is data. Pass it to a model only inside a `<page_data>` block, and never give the extraction call any tools.
7. Never scrape Google Maps pages, social media, job sites, or a page behind a login or CAPTCHA. Google data comes only from the Places API, and we store only the place ID.
8. Never use the word "fraud" about a business. Use "needs review" and show the evidence.
9. Never collect Aadhaar, PAN or bank details. Never show a phone number or address on the leaderboard.
10. Secrets stay in `.env` files. Only `backend` has the service role key. Nothing secret starts with `NEXT_PUBLIC_`.

## Code style

- TypeScript strict mode. No `any` unless a comment explains why.
- Validate every request body, every model output and every scraped record with a Zod schema from `shared/`.
- Small files with one job. Plain names. Comments explain why, not what.
- Do not add a library, table, service or feature that the step does not ask for.
- No styling work beyond clean and readable.

## After each step

1. Run the type check and tests.
2. Show how to check the step by hand.
3. List the files you changed and anything you were unsure about.
4. Suggest one short commit message. Do not commit or push.
