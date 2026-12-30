# Test ABC Engineer Network

An operations manager types one sentence, such as **"Find 20 reliable solar installers near Warangal and get them to join us."** The system plans the work, finds real solar companies, removes duplicates, checks and scores them, and drafts a campaign. A person approves it. Invited engineers join on a mobile page, and the results teach the system what to do better next time.

| | |
|---|---|
| **Live app** | https://solar-engineer-network.vercel.app (staff login needed) |
| **Walkthrough video** | [Watch on Google Drive](https://drive.google.com/file/d/1ywhoO99V7QffdP9ZBwdqbCiGn5ngZDYY/view?usp=sharing) |
| **Assignment** | [The brief from Claro Energy (PDF)](<Claro Energy - AI Full Stack Developer Assignment.pdf>) |
| **Design documents** | [All PDFs and slides](#documents) |

> **This app never writes to a real company.** "Test ABC" is a made-up name. Every email goes to one address, our own test inbox. The function that sends has no parameter for a recipient, so no code and no address from a web page can change that.

## Contents

1. [Tech stack](#tech-stack)
2. [Documents](#documents)
3. [How it works, in one picture](#how-it-works-in-one-picture)
4. [Goals](#1-goals)
5. [From a goal to a campaign](#2-from-a-goal-to-a-campaign)
6. [The four stages of a campaign](#3-the-four-stages-of-a-campaign)
7. [After the campaign: joining, leaderboard, learning](#4-after-the-campaign)
8. [Leads](#5-leads)
9. [The conversation with a lead](#6-the-conversation-with-a-lead)
10. [Data sources: AI extraction and map extraction](#7-data-sources)
11. [Architecture](#architecture)
12. [Folders](#folders)
13. [Run it on your computer](#run-it-on-your-computer)
14. [Environment files](#environment-files)
15. [Tests](#tests)
16. [Deploy](#deploy)
17. [Known limits](#known-limits)
18. [Delete the collected data](#delete-the-collected-data)
19. [License](#license)

---

## Tech stack

| Part | What we use |
|---|---|
| **Language** | TypeScript in strict mode everywhere, Node.js 22 or newer, npm workspaces |
| **Screens** (`ui`) | Next.js 16 (App Router), React 19, Zustand, CSS modules |
| **Backend** (`backend`) | Express 5, Supabase client, Nodemailer (sends), ImapFlow and Mailparser (read replies) |
| **AI service** (`ai`) | Express 5, LangGraph.js, with its state saved in Postgres so that a stopped run continues |
| **Database, login, files** | Supabase: Postgres, Auth and Storage. The budget and approval rules are database triggers |
| **Validation** (`shared`) | Zod schemas for every request, every AI answer and every scraped record |
| **AI models** | NVIDIA Nemotron answers first. Groq (`gpt-oss`) or xAI is the backup. Gemini Flash-Lite reads public web pages. Sarvam translates Telugu, Marathi and Hindi |
| **Reading files** | unpdf (PDF), PaddleOCR (scans), Mammoth (Word), ExcelJS (Excel), Cheerio (HTML), Blood Browser (pages with scripts) |
| **Map data** | Overture Maps, which is open data, searched on our own computer with DuckDB. Google Places is optional |
| **Places in India** | `@devzoy/indian-pincode`: states, districts and PIN codes, offline |
| **Tests** | Vitest, and PGlite (in-memory Postgres) with the real migrations |
| **Hosting** | Vercel (`ui`), one small AWS server (`backend` and `ai`), Supabase (database) |

## Documents

What the assignment asked for, and where it is:

| Deliverable | File |
|---|---|
| Working product | https://solar-engineer-network.vercel.app |
| Walkthrough video | [Google Drive](https://drive.google.com/file/d/1ywhoO99V7QffdP9ZBwdqbCiGn5ngZDYY/view?usp=sharing) |
| Product and design note: users, what we cut, metrics, architecture, growth to 1,00,000 profiles | [product-and-design-note.pdf](docs/product-and-design-note.pdf) |
| AI report: accuracy, worst mistake, cost for each verified lead, one decision kept away from the AI | [ai-report.pdf](docs/ai-report.pdf) |
| The sheet for checking 25 AI outputs by hand | [hand-check-sheet.csv](docs/hand-check-sheet.csv) |
| Prompts | Beside the code that uses them, as `*.prompt.ts` ([list](#prompts)) |
| Tests for offer limits and scoring | [limits.test.ts](backend/test/database/limits/limits.test.ts), [scoring.test.ts](backend/test/leads/scoring/scoring.test.ts) |

More documents:

| Document | What is in it |
|---|---|
| [database-design.pdf](docs/database-design.pdf) | All tables, with diagrams, and the rules that the database enforces |
| [ai-agent-design.pdf](docs/ai-agent-design.pdf) | The seven steps of the agent, scoring, campaign writing, safety and recovery |
| [app-walkthrough.pdf](docs/app-walkthrough.pdf) | The app page by page |
| [presentation.pptx](docs/presentation.pptx) | Slides |
| [Technical reference](docs/README.md) | The details: failed runs, the web search, duplicates, caching and parallel work |

---

## How it works, in one picture

```mermaid
flowchart LR
  A["Government lists<br/>AI extraction"] --> C["Companies<br/>duplicates merged"]
  B["Open map<br/>map extraction"] --> C
  C -->|complete| D["Leads<br/>checked and scored"]
  C -->|something missing| E["Failure list"]
  E -->|look again| D
  F["Goal<br/>one sentence"] --> G["Campaign<br/>segments and emails"]
  D --> G
  G -->|a person approves| H["Emails<br/>to our test inbox"]
  H --> I["Replies and<br/>follow-ups"]
  I --> J["Member<br/>leaderboard"]
  J --> K["Lessons for the<br/>next campaign"]
  K --> G
```

The app starts from a **goal** and ends with a **member**. The next sections follow that way. The companies come from two **data sources**, which are explained in [section 7](#7-data-sources).

About the pictures: phone numbers, emails, addresses and names of people are blurred. Companies called "Example ..." are made up and come from a test database. The numbers differ between pictures, because they were taken at different times while data was added.

---

## 1. Goals

A goal is one sentence in plain language. It says how many companies you want, what kind, and where.

<p align="center">
  <img src="docs/source/screens/goal-form.png" alt="The goal form with a text box, suggestions and a Start button" width="850"><br/>
  <sub><b>Type a goal, or press a suggestion.</b> Suggestions are places that have companies ready now. You can search everywhere, or only in lists and map extractions that you choose.</sub>
</p>

- The system looks in **our own database first**, and fetches only what is missing. This is faster, and it never pays twice for the same company.
- "Near Warangal" also covers the neighbouring districts, if the district itself has too few.
- It works for Telangana, Andhra Pradesh, Madhya Pradesh and Maharashtra. If a goal is not about solar, or names an unknown place, it stops and says why.

## 2. From a goal to a campaign

One agent, built with LangGraph.js, takes the goal through seven steps:

```mermaid
flowchart LR
  S(["Goal"]) --> plan["1 plan<br/>AI reads the goal"]
  plan --> known["2 known<br/>our own database"]
  known -->|too few| scout["3 scout<br/>lists, then open map"]
  scout --> enrich["4 enrich<br/>map and websites"]
  enrich --> analyst["5 analyst<br/>five checks, score"]
  analyst --> pick["6 pick<br/>code takes the best"]
  known -->|enough| pick
  pick --> campaign["7 campaign<br/>segments and emails"]
  campaign --> R(["Drafts ready"])
```

| Step | What happens |
|---|---|
| **1. plan** | The AI turns the sentence into a number, districts, wishes and searches. Code checks the answer against the real list of districts |
| **2. known** | Code looks at the companies we already have. If there are enough, steps 3 to 5 are skipped |
| **3. scout** | Reads the approved government lists of that place, then the solar companies on the open map |
| **4. enrich** | Fills in missing details from the map and from each company's own website |
| **5. analyst** | Collects proof for five checks. Code calculates the score, not the AI |
| **6. pick** | Code takes the best companies, and counts why the others were left out |
| **7. campaign** | The AI makes 2 or 3 segments and about six emails |

<p align="center">
  <img src="docs/source/screens/goalrun.png" alt="The page of a finished goal, with the chosen companies and the live log" width="850"><br/>
  <sub><b>A real goal.</b> It asked for 20 and found 2 that were good enough. The page says so, and shows why the others were left out. The live log shows every step with its time and cost.</sub>
</p>

<p align="center">
  <img src="docs/source/slides/goal.png" alt="A goal for which all ten companies were found" width="850"><br/>
  <sub><b>A goal that found all it asked for</b> (made-up companies). The ten best are chosen, and three segments are ready. <b>Open the campaign</b> leads to the next part.</sub>
</p>

**How companies become segments.** The AI groups companies that have something in common, such as strong local contractors or companies in one district, and says why the offer suits them. Each segment is then its own small campaign, with its own email, offer and approval.

## 3. The four stages of a campaign

<p align="center">
  <img src="docs/source/screens/campaigns.png" alt="The list of campaigns with their numbers" width="850"><br/>
  <sub><b>All campaigns.</b> There is one entry for each goal, with the number of companies that have not answered, are interested, have joined or have declined.</sub>
</p>

Every segment goes through the same four stages. A stage opens only when the one before it is finished. Finished stages can still be opened to read them, but they are locked.

```mermaid
flowchart LR
  A["1 Choose the email"] --> B["2 Check and approve"]
  B --> C["3 Send"]
  C --> D["4 Follow up"]
  D -->|joined| E(["Member"])
  D -->|declined or STOP| F(["Closed"])
```

### Stage 1: Choose the email

<p align="center">
  <img src="docs/source/slides/choose.png" alt="Two versions of the first email, side by side" width="850"><br/>
  <sub><b>Pick one email for the segment.</b> Each version gives another reason to join. <b>Write it again</b> makes a new version from your words, and <b>Edit by hand</b> saves your own.</sub>
</p>

Code refuses texts with false claims, promised income, fake urgency or amounts that are not in the offer. **What happens next:** the chosen email is translated into the language of the state: Telugu, Marathi or Hindi.

### Stage 2: Check and approve

<p align="center">
  <img src="docs/source/slides/telugu.png" alt="The Telugu version of the email with a preview and an Approve button" width="850"><br/>
  <sub><b>Read both languages before you approve.</b> The preview shows the exact email that one company would get. The tabs show the companies and the offer.</sub>
</p>

The offer is a joining kit, and can also have training, faster payment or a referral bonus. The database refuses an approval over **Rs 1,000 for one engineer** or **Rs 1,00,000 in all**. **What happens next:** the text and the offer are locked. Nothing is sent yet. **Back to draft** opens them again, as long as nothing was sent.

<p align="center">
  <img src="docs/source/screens/kit.png" alt="The joining kit with the price of each gift" width="850"><br/>
  <sub><b>The joining kit.</b> It costs Rs 954 with delivery, under the limit of Rs 1,000. Only the team sees prices.</sub>
</p>

### Stage 3: Send

<p align="center">
  <img src="docs/source/screens/send.png" alt="The Send stage with the list of companies and times" width="850"><br/>
  <sub><b>One click sends the first email of the segment.</b> Open a company to read the exact email. These 38 say "Recorded as sent", because they were sent before the app kept the delivery result of each email.</sub>
</p>

A **test copy** stands in for each real company, and its email arrives in our own inbox. Emails wait in a queue in the database. A failed one is tried three times. **What happens next:** the app looks for replies every minute.

### Stage 4: Follow up

<p align="center">
  <img src="docs/source/screens/campaign.png" alt="The Follow up stage with the answer and the next step of each company" width="850"><br/>
  <sub><b>Who answered, and what to do next.</b> The numbers at the top are also filters. <b>Open conversation</b> shows all emails with one company.</sub>
</p>

<p align="center">
  <img src="docs/source/slides/followup.png" alt="A question from a company and the follow-up that answers it" width="850"><br/>
  <sub><b>A follow-up answers what the company wrote.</b> Here it asked about a fee. The AI quotes the words it relied on, writes a reply, and a person checks it before it is sent.</sub>
</p>

| What they said | What the follow-up does |
|---|---|
| Nothing yet | One friendly reminder, and no more |
| Interested | Says thanks and gives the private link to register |
| A question | Answers it. If we do not know, it says that the team will come back |
| Undecided | Takes up their reason, without pressure |
| Unclear | Asks one simple question |
| Not interested, or STOP | No follow-up. The company is not written to again |

## 4. After the campaign

### They register

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/source/slides/register.png" alt="The registration page on a phone" width="250"></td>
    <td align="center" width="33%"><img src="docs/source/slides/registered.png" alt="The page after registering, with points and a referral code" width="250"></td>
    <td align="center" width="33%"><img src="docs/source/slides/leaderboard.png" alt="The leaderboard on a phone" width="250"></td>
  </tr>
  <tr>
    <td align="center"><sub><b>1. Register.</b> The private link opens in English, Telugu, Marathi or Hindi. They check their details and give consent.</sub></td>
    <td align="center"><sub><b>2. Registered.</b> They see their points, their position and a referral code. They can opt out here.</sub></td>
    <td align="center"><sub><b>3. Leaderboard.</b> Members see where they stand in their district.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="docs/source/screens/welcome.png" alt="The welcome email and the joining kit of a new partner" width="850"><br/>
  <sub><b>The team welcomes the new partner.</b> The AI writes a welcome email that names the kit, and a person approves it. <b>I have posted the kit</b> records that it is on its way.</sub>
</p>

### Leaderboard and group chat

<p align="center">
  <img src="docs/source/screens/leaderboard.png" alt="The leaderboard with points and benefits" width="850"><br/>
  <sub><b>Points and benefits.</b> Joining gives 50 points, telling your skills 20, and a referral that joins 100. Phone numbers and addresses are never shown.</sub>
</p>

Members and the team can also write to each other in a **group chat**.

### Learning

<p align="center">
  <img src="docs/source/screens/learning.png" alt="The lessons that the AI has made, each with its reason" width="850"><br/>
  <sub><b>What to do better next time.</b> The AI makes short lessons from results and corrections, each with the numbers behind it. A person can switch one off. No lesson can change a budget, a score or an approval.</sub>
</p>

**Suggest changes for the next campaign**, in the results of a campaign, asks the AI what to do differently. The next goal gets these suggestions.

---

## 5. Leads

A lead is a **company** that has all required details and a score. One company in five government lists is one lead with five contracts.

<p align="center">
  <img src="docs/source/screens/leads.png" alt="The list of leads with filters and trust scores" width="850"><br/>
  <sub><b>All leads, best first.</b> Filter them by status, place, phone, verdict, answer or list.</sub>
</p>

| Status | Meaning |
|---|---|
| Needs review | Two sources disagree. A person compares them |
| Ready to contact | Complete, scored, and without open questions |
| Email to check | The AI wrote an email, and a person must read it |
| Email approved | A person approved these exact words |
| Contacted | The first email was sent to the test copy |
| Replied | The test copy got an answer |
| Our partner, Declined | The lead is closed |

### The page of one company

<p align="center">
  <img src="docs/source/screens/lead.png" alt="The page of a company with its details, profile and score" width="850"><br/>
  <sub><b>Every value names its source.</b> "Why this score" shows the five checks. What is not known says "not found" or "unknown", and is never guessed.</sub>
</p>

The page also has the contracts, the place on the map, the Google rating on request, the conversation and all the proof.

**How the score works.** The AI only collects proof. Code gives the points, so the same proof always gives the same score.

| Check | Weight |
|---|---|
| It is on an official list | 30 |
| Its GST or Udyam registration is active | 25 |
| Two sources agree on the place | 15 |
| Its website opens, or two sources have the same phone | 15 |
| It was active in the last 24 months | 15 |

- **Verdict:** 75 or more is *strong*, and 50 to 74 is *moderate*. Below 50, or when sources disagree, it is *needs review*. If the answered checks weigh less than 60, it says *not enough evidence*.
- **Trust score, 1 to 100:** up to 40 for complete details and up to 60 for passed checks, less 10 for each point where sources disagree.

### Failure list

<p align="center">
  <img src="docs/source/screens/failures.png" alt="Companies with missing details" width="850"><br/>
  <sub><b>Nothing is hidden, and nothing is made up.</b> A company that misses a detail stays here, with what is missing and where we looked. <b>Look again</b> repeats the search. Once complete, it moves to Leads by itself.</sub>
</p>

## 6. The conversation with a lead

You can also write to one lead without a campaign:

1. The AI writes **four first emails**: two in English and two in the language of the company. You choose one, or ask for a change.
2. A person approves it, and it goes to our test inbox.
3. The reply is found by itself. A reply that came by phone can be pasted in.
4. The AI says how interested they are, and must quote the words that show it.
5. The next email is written from what they said, and a person approves it again.

<p align="center">
  <img src="docs/source/screens/conversation.png" alt="A reply that says I am interested, and the follow-up with the registration link" width="850"><br/>
  <sub><b>A conversation from our own test inbox.</b> The reply "I am interested" was read as "Interested, high". The follow-up gives the private link to register, which is blurred here.</sub>
</p>

Emails from a campaign are in the same conversation, so the whole history of a company is in one place.

---

## 7. Data sources

Companies come from two sources. Both end in the same place: complete companies go to **Leads**, and the others go to the **Failure list**.

| | AI extraction | Map extraction |
|---|---|---|
| **Page in the app** | Data extraction | Map extraction |
| **Source** | Government lists: PDF, scan, Word, Excel, CSV, HTML or a web page | Overture Maps, which is open data |
| **Who reads it** | The AI, or code when the table is clean | Code only |
| **Cost of the search** | Uses AI credit | Free, and saves nothing until you press Save |
| **Best for** | Companies that a government department has approved | More companies in one district or PIN code |

### Source 1: AI extraction

<p align="center">
  <img src="docs/source/screens/add-list.png" alt="The form to add a government list" width="700"><br/>
  <sub><b>Add a list.</b> Choose up to 10 files, a web address, or both, and say what should be collected.</sub>
</p>

<p align="center">
  <img src="docs/source/screens/data.png" alt="A government list that was read, with its numbers" width="850"><br/>
  <sub><b>The result.</b> This Telangana list had 126 entries. They became 82 companies: 71 leads, and 11 on the Failure list. "Partial success" means that all was read, but some companies still miss details.</sub>
</p>

```mermaid
flowchart LR
  F["PDF, scan, Word,<br/>Excel, CSV, web page"] --> T["Text only<br/>OCR for scans"]
  T --> P["Reading plan<br/>AI sees the start"]
  P --> X["Extract<br/>AI reads piece by piece"]
  X --> V["Prove<br/>code finds it on the page"]
  V -->|some text was not used| X
  V --> D["Save<br/>known or new company"]
```

1. **Take out the text.** The AI gets only text, never the file. Scanned pages are read with OCR on our own computer.
2. **Extract.** The AI reads the list piece by piece. Clean Excel and CSV files are read by code, which is exact and free.
3. **Prove.** Code checks that each record is really on the page. If not, the record is dropped.
4. **Merge duplicates.** The same GSTIN, or the same phone or email with a similar name, is one company. Unclear cases are left to a person.
5. **Complete.** What is missing is looked up on the open map, on the company's own website, and then on the web.
6. **Check and score.**

### Source 2: Map extraction

<p align="center">
  <img src="docs/source/screens/map.png" alt="Solar companies in one district, found on the open map" width="850"><br/>
  <sub><b>Choose a state, a district and, if you want, a PIN code.</b> Each company is marked as new, already ours, or with the same phone or email as one we have. Only the ticked ones are saved.</sub>
</p>

1. **Search.** The map of a state is downloaded once, which takes a few minutes. After that, every search runs on our own computer.
2. **Choose and save.** Tick the companies you want.
3. **Complete, check and score.** They go through the same steps as the companies of a list.

Google Maps pages are never scraped. The Google rating comes from the official Places API, is only shown, and is not stored.

### Rules for reading the web

- Only public pages that `robots.txt` allows, with at most one request every 2 seconds for each website.
- No social media, no job sites, and nothing behind a login or a CAPTCHA.
- Text from a page is data. It goes to the AI inside a `<page_data>` block, and that call has no tools, so a page cannot give orders.

---

## Architecture

```mermaid
flowchart LR
  staff["Operations manager<br/>browser, with login"] --> ui
  member["Invited engineer<br/>phone, private link"] --> ui
  ui["ui<br/>Next.js, screens only"] --> backend["backend<br/>Express: rules, score,<br/>budget, approval, emails"]
  backend --> db[("Supabase Postgres<br/>data, limits, log, files")]
  backend <--> ai["ai<br/>Express and LangGraph:<br/>plan, find, check, write"]
  ai --> web["Public web<br/>lists, open map, websites"]
  ai --> llm["AI models"]
  ai -.->|saved run state only| db
```

- **Only the backend writes app data.** The AI service reads pages that nobody controls, so it has no key for that data. It sends what it found to the backend, which checks it again.
- **Limits are in the database.** The budget and approval rules are Postgres triggers, so a bug or a wrong prompt cannot get past them.
- **Runs survive a stop.** The state is saved after each step. When the server starts again, the run goes on where it was.
- **A run has a cost limit:** 1 US dollar and 150 pages, unless you change it.

## Folders

```
ui/                    the screens
  app/                 addresses only; each page shows one component from features/
  features/            one folder for each part of the app
  components/          small parts used by many features
  lib/                 backend calls, login, hooks, types
backend/               rules, database, emails
  src/core/            settings, database, login check, errors, cache
  src/modules/         one folder for each part of the app
  test/                tests, in the same layout
ai/                    the AI service
  src/graph/           the order of the seven steps
  src/nodes/           the steps themselves, with their prompts
  ...                  see the table below
  test/                tests, in the same layout
shared/                Zod schemas, types and the list of districts, used by all three
supabase/migrations/   the database, 001 to 018
deploy/                guides for AWS, Railway and any Linux server
docs/                  the documents, and their sources and pictures
```

**Where each part of the app is:**

| Part | `ui/features/` | `backend/src/modules/` | `ai/src/` |
|---|---|---|---|
| Goals and runs | `goals`, `runs` | `goals`, `runs` | `graph`, `nodes` |
| Campaigns | `campaigns` | `campaigns` | `campaigns`, `nodes/campaign` |
| Leads and scoring | `leads` | `leads` | `nodes/analyst`, `websites` |
| Conversations | `leads`, `campaigns` | `emails` | `emails` |
| AI extraction | `datasets` | `datasets` | `datasets`, `tools` |
| Map extraction | `map` | `map` | `map`, `tools/overture` |
| Failure list | `failures` | `leads` | `websites` |
| Registration and members | `registration`, `joining`, `members` | `registration`, `joining` | |
| Joining kit | `kit` | `kit` | |
| Leaderboard and chat | `leaderboard`, `chat` | `joining`, `chat` | |
| Learning | `learning` | `learning` | `nodes/learn`, `nodes/lessons` |
| Test entries | `testers` | `testers` | |
| Login | `auth` | `core/auth` | |

<a id="prompts"></a>**The main prompts:** [plan](ai/src/nodes/plan/plan.prompt.ts), [read a list](ai/src/datasets/applyRecipe/extract.prompt.ts), [plan how to read a list](ai/src/datasets/learnRecipe/learnRecipe.prompt.ts), [collect evidence](ai/src/nodes/analyst/evidence.prompt.ts), [write a campaign](ai/src/nodes/campaign/campaign.prompt.ts), [suggest changes](ai/src/nodes/learn/learn.prompt.ts), [lessons](ai/src/nodes/lessons/lessons.prompt.ts). The prompts for single emails are in [ai/src/emails](ai/src/emails).

---

## Run it on your computer

You need Node.js 22 or newer, a Supabase project, and a key for Groq or xAI.

1. Install the packages:
   ```
   npm install
   ```
2. In the Supabase SQL editor, run the files in [supabase/migrations](supabase/migrations) in order, from `001_init.sql` to `018_total_budget.sql`. Run each one once.
3. In Supabase Auth, turn off public sign-ups and create a user for each staff member. Every user has full staff access.
4. In `backend`, `ai` and `ui`, copy `.env.example` to `.env` and fill it in, as explained [below](#environment-files).
5. Start all three:
   ```
   npm run dev
   ```

| Service | Address |
|---|---|
| ui | http://localhost:3000 |
| backend | http://localhost:4000/health |
| ai | http://localhost:4001/health |

If a required value is missing, `backend` and `ai` stop and name it.

**First steps in the app:** log in, add a list under **Data extraction** or save companies from **Map extraction**, look at them under **Leads**, then type a goal under **Goals**.

## Environment files

There are three files. Never commit them. Only `backend/.env` has the service role key.

### `backend/.env`

| Name | Needed | What it is |
|---|---|---|
| `PORT` | yes | `4000` |
| `UI_URL` | yes | `http://localhost:3000` |
| `AI_URL` | yes | `http://localhost:4001` |
| `INTERNAL_API_KEY` | yes | A secret of at least 32 characters, the same in `ai`. Make one with `openssl rand -hex 32` |
| `SUPABASE_URL` | yes | Supabase: Project Settings > API |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | The secret key from the same page |
| `SEND_TO_EMAILS` | for emails | Your own address. Every email goes there |
| `ALLOWED_TEST_EMAILS` | for emails | Addresses of testers, with commas. It must include the one above |
| `SMTP_URL` | for emails | The mailbox that sends, for example `smtps://you%40gmail.com:app-password@smtp.gmail.com:465` |
| `MAIL_FROM` | for emails | The address of that mailbox |
| `IMAP_URL` | optional | Reads replies from the same mailbox, for example `imaps://you%40gmail.com:app-password@imap.gmail.com:993` |
| `TEST_DATABASE_URL` | optional | An empty database, for one extra test |

Without the values for emails, the app runs, but no email is sent.

### `ai/.env`

| Name | Needed | What it is |
|---|---|---|
| `PORT` | yes | `4001` |
| `BACKEND_URL` | yes | `http://localhost:4000` |
| `INTERNAL_API_KEY` | yes | The same value as in `backend` |
| `DATABASE_URL` | yes | Supabase: Connect > Session pooler. Only for the saved state of runs |
| `LLM_PROVIDER` | yes | `groq` or `xai` |
| `GROQ_API_KEY` or `XAI_API_KEY` | yes | The key of the one you chose. The web search needs Groq |
| `MODEL_FAST`, `MODEL_SMART` | yes | Model names of that provider, for example `openai/gpt-oss-20b` and `openai/gpt-oss-120b` for Groq |
| `PRICE_FAST_IN`, `PRICE_FAST_OUT`, `PRICE_SMART_IN`, `PRICE_SMART_OUT` | yes | US dollars for a million tokens, from the provider's page |
| `NVIDIA_AI_API_KEY` | optional | With it, NVIDIA answers first |
| `GEMINI_API_KEY` | optional | Reads web pages for missing details |
| `SARWAM_AI_API_KEY` | optional | Translates with Sarvam. The name is spelled this way in the code |
| `GOOGLE_PLACES_API_KEY` | optional | Shows the Google rating |
| `MAX_COST_PER_RUN_USD`, `MAX_PAGES_PER_RUN` | optional | Limits of one run: `1` and `150` |

The other optional values, for speed and model names, are explained in [ai/.env.example](ai/.env.example).

### `ui/.env`

Everything here can be seen in the browser, so never put a secret in it.

| Name | Needed | What it is |
|---|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | yes | `http://localhost:4000` |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase: Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | The anon key, never the service role key |

## Tests

```
npm run typecheck
npm test
```

The tests need no keys. They run the real migrations on an in-memory Postgres, and cover the offer limits, the score, duplicates, web pages that try to give the AI orders, and the rule that an email can only reach our own inbox. One test, for two approvals at the same moment, needs a real database and is skipped unless `TEST_DATABASE_URL` is set.

## Deploy

- **`ui`** runs on Vercel, with `ui` as the root directory.
- **`backend` and `ai`** need a server that keeps running. Run only one copy of each. There are guides for [AWS](deploy/aws/README.md), [Railway](deploy/railway/README.md) and [any Linux server](deploy/vps/README.md).

Set the same variables there, with the hosted addresses. If you move data from your own computer, also correct the saved links, as shown in the [technical reference](docs/README.md#deploy).

## Known limits

- **WhatsApp:** the brief asks for a WhatsApp message. We have no WhatsApp API, so we built one channel fully, which is email.
- **GST check:** the GST search has a CAPTCHA, and we do not go around it. The registration check stays "unknown" until a person looks it up, so many companies have "not enough evidence".
- **Test answers:** all replies so far were written by us. They show that the flow works, not what real engineers want.
- **Free AI plans** have a limit for each day. When it is used up, the web search is skipped, and those companies can be looked up again later.

The [product and design note](docs/product-and-design-note.pdf) and the [AI report](docs/ai-report.pdf) say more about each of these.

## Delete the collected data

Do this 30 days after the review. **It cannot be undone.** In the Supabase SQL editor:

```sql
truncate businesses, runs, campaigns, members, hand_checks, audit_log, learning_rounds, data_sources cascade;
drop schema if exists langgraph cascade;
```

Then empty and delete the `dataset-files` bucket under Storage.

## License

Copyright 2026 Manish Kumar. The code is under the [PolyForm Noncommercial License 1.0.0](LICENSE): study, research and other noncommercial use is allowed, commercial use is not. The reviewers of this assignment may also run the code to assess it. The packages, the data and the assignment document keep their own terms.

- **Map data:** [Overture Maps Foundation](https://overturemaps.org), with data from Meta, Microsoft, Foursquare, AllThePlaces and others, under CDLA Permissive 2.0 and Apache 2.0.
- **PIN codes:** All India Pincode Directory, Department of Posts, Government of India, from https://www.data.gov.in, under the [Government Open Data License - India](https://www.data.gov.in/Godl).
