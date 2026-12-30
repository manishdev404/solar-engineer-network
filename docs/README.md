# Test ABC Engineer Network

An operations manager types a goal. The system looks in its own database, finds more real solar businesses on the web, removes duplicates, checks and scores them, and drafts campaigns. A person approves them.

The documents of the assignment are in `docs/`: the product and design note, the AI report, the database design, the AI agent design, the app walkthrough with screenshots, and the slides.

Live: https://solar-engineer-network.vercel.app (staff login needed).

**This app never writes to a real company.** Every email goes to one address, our own test inbox in `SEND_TO_EMAILS`. The function that sends has no parameter for a recipient, so no code and no address from a page can change that. `backend/test/onlyOurInbox` fails if a second place in the project can send. Without the setting, nothing is sent at all.

Needs Node 22 or newer.

## Set up

1. `npm install`
2. In the Supabase SQL editor, run the files in `supabase/migrations` one after the other, from `001_init.sql` to `018_total_budget.sql`. Run each one once. `007` also moves the list entries that are already saved into the new `contracts` table.
3. In Supabase Auth, turn off public sign-ups and create one user for each staff member. Every user who can log in has full staff access.
4. Copy `.env.example` to `.env` in `backend`, `ai` and `ui`, and fill in the values. Each file explains its values. `INTERNAL_API_KEY` must be the same in `backend` and `ai`.
5. `npm run dev`

| Service | Local address |
|---|---|
| ui | http://localhost:3000 |
| backend | http://localhost:4000/health |
| ai | http://localhost:4001/health |

A service that is missing a value stops and names it.

**If the server stops in the middle of a run,** start it again. Within about 15 seconds of the services being up, the run continues where it stopped: it does not read, save, look up or check again what was finished. A run that was silent for more than a day is ended, and **Continue from failure** continues it.

**If a run ends as failed,** its reason names the step and what is left: 1 Read the list, 2 Save the companies, 3 Look on the map, 4 Websites and web, 5 Check and score. One bad company never stops the others.

A run that went to its end is a success, also when steps 3 to 5 could not finish some companies. It is then shown as **partial success**, with the number of those companies and a link to them on the Failure list, and **Look again** there is for them. Only a run that stopped, or that did not read or save the whole list, is failed. A list then has two actions:

- **Extract again** makes a new run. It reads everything again and uses AI credit again.
- **Continue from failure** goes on in the same run, at the step that failed, and skips everything that is finished. If the prompt, the files, the web address or the page layout changed since, it starts at step 1 and writes the reason in the log. Each click allows the list the AI cost limit once more.
- **Continue with the current data** is only for a goal. It ignores the failure and ends the goal with the companies we have, without AI. If none has enough proof, it takes complete ones without it, and the log says so.

## First use

The sidebar has nine tabs. The leaderboard, the group chat and the registration page are for members too, so they open without the sidebar.

1. **Data extraction:** add a government list as files (PDF, Word `.docx`, Excel `.xlsx`, CSV or HTML, up to 10 of 15 MB), a web address, or both, with its department and its state, or "All India, or not known". **Add and extract** does the rest: the AI reads every entry and compares it with our companies. A company we know gets the entry attached. A new one is looked up on the open map, then on its own website, then on the web, and gets a score. The table shows for each list how many entries it has in each state, and how many companies became leads or failed. **More** has the rarely used parts: only one place, and trying another prompt. Goals only search lists whose records a person marked as correct there.
2. **Map extraction:** choose a state, a district and, if you want, a PIN code. It lists the solar companies there from the open map, and says for each one if it is new, already ours, or has the phone or email of a company we have. Tick the ones you want and press **Save**. Only then are they stored, completed and scored.
3. **Failure list:** the companies that still miss a phone, email, address, district, state, PIN code or score after all of that, with everything we do have. **Look again** repeats the search for the companies that the filters show. A company moves to Leads by itself once it is complete.
4. **Leads:** the complete ones, with filters for the status, name, mobile number, state, district, PIN code, address, verdict, answer, government list and run. The page of a company shows its numbers, details, profile, contracts, map, customer reviews, conversation, and the proof for all of it. The conversation starts with four emails to choose from: two in English and two in the language of the company. After the first one is sent, the follow-up is written from what they answer. Emails that a campaign sent are in the same conversation.
5. **Goals:** choose one of the suggestions, which are places with companies that are ready now, or type a goal, such as "Find 20 reliable solar installers near Warangal and get them to join us". Search everywhere, or choose finished lists and map extractions; then the numbers of that group are shown before you start. The page of a goal shows what we had already, what is being fetched, the chosen companies, and why others were left out. Test entries and the joining kit are linked at the top.
6. **Campaigns:** one entry for each goal with a campaign, with the numbers of partners, not sent, no response, undecided or asking, interested, joined and declined. A company and its test copy count as one. The status follows what they wrote last. The page of a campaign shows what to do next, and one part at a time: conversations, first email, companies, offer, results and the reasons behind it.
7. **Leaderboard**, 8. **Group chat** and 9. **Learning**, which shows the lessons that the AI has made from results and corrections.

## Emails to our own inbox

Set these in `backend/.env`. If one of the first three is missing, or the inbox is not in `ALLOWED_TEST_EMAILS`, nothing is sent.

| Setting | Value |
|---|---|
| `SEND_TO_EMAILS` | The one address that gets every email. It must also be in `ALLOWED_TEST_EMAILS`. |
| `SMTP_URL` | The mailbox that sends, for example `smtps://user%40gmail.com:app-password@smtp.gmail.com:465` |
| `MAIL_FROM` | The address of that mailbox |
| `IMAP_URL` | Optional, to read replies: the same mailbox, for example `imaps://user%40gmail.com:app-password@imap.gmail.com:993`. Without it, paste a reply on the page of the company. |

**Send does not wait for the mail server.** It puts the email in a queue in the database, and the backend sends up to three at a time in the background (`backend/src/modules/emails/queue`). A failed one is tried three times in all, about 30 seconds apart. After that the conversation shows "Not sent" with **Try again**. If the server stops, the queue goes on after the next start.

## From a goal to a new member

1. A goal makes 2 or 3 segments, with about six base emails in all. Choose one for each segment. **Regenerate** writes a new version from your words, and **Edit by hand** saves your own. Older versions stay.
2. After the choice, the AI translates the first email into the regional language: Telugu, Marathi or Hindi, by state. Check both in the preview of any company. No follow-up is written yet.
3. **Approve.** From then on the texts and the offer are locked. **Back to draft** opens them again, as long as nothing was sent.
4. **Send the first email.** Each real company stays "prepared, not sent". Its **test copy** gets the email instead, which means that it arrives in our own inbox. The copy has the name, place and services of the company, but not its phone, email or address. You can also add your own test entries under **Testers**.
5. Answer the email as the company would. The backend finds the reply (every minute, or with **Check for replies**), the AI reads it, and **Conversations** shows it with what it means. **Write the follow-up** answers it: a yes gets the way to register, a question gets its answer, and a no gets nothing. Without a reply you can send one reminder. You read and approve each one. If a reply comes in between, the waiting follow-up is written again. Every follow-up goes into the same email thread, so it keeps the subject of the first email with "Re:" in front.
6. **Their link** opens the registration page of the test entry. After it is sent, the entry is a member, has points, and is on the leaderboard.
7. **They answered another way** adds a reply that came by phone or to another mailbox. **Suggest changes for the next campaign** asks the AI what to do differently. The next goal gets these suggestions.

Every partner gets the same joining kit. Its price counts for the budget and is never shown to them. A campaign can also offer training, faster payment or a referral bonus.

| Status | Meaning |
|---|---|
| Needs review | Two sources disagree. A person compares them and presses **The data is correct**. |
| Ready to contact | Complete, scored and without open questions |
| Email to check | The AI wrote an email, and a person must read it |
| Email approved | A person approved these exact words. Any change needs a new approval. |
| Contacted, Replied | The first email was sent to the test copy, or it was answered. The page of the company shows the conversation. |
| Our partner, Declined | A person closed the lead. A new contract of a partner is attached and makes no new lead. |

## Where the code is

Every component has its own folder, and the main file has the same name as the folder. Prompts sit beside the code that uses them, as `*.prompt.ts`.

```
ui/
  app/                 addresses only; each page shows one component from features/
  features/            datasets, map, failures, leads, goals, runs, campaigns, testers, registration, leaderboard, auth and more
    datasets/TestDataset/TestDataset.tsx
  components/          small parts used by many features
  lib/                 backend calls, login, hooks, types
backend/src/
  core/                env, db, login check, errors
  modules/             goals, runs, datasets, map, leads, campaigns, registration, kit, learning, internal and more
    leads/scoring/scoring.ts
ai/src/
  core/                env, model, backend client, log
  graph/               the order of the steps for a goal
  nodes/               plan, known, scout, analyst, pick, campaign, learn, lessons
  campaigns/           one more version of an email, and the texts that follow the chosen one
  datasets/            test a dataset, run it, check and save its records
  tools/               safe page reading, PDF, CSV, Google Places, the open map
  map/                 searches the open map, completes companies from it, and finds new ones
shared/src/            schemas used by all three, and the list of districts
```

Tests follow the same layout in `test/`.

## Check

- `npm run typecheck`
- `npm test`

The tests need no keys. The database rules run on an in-memory Postgres with the real migrations. The test for two approvals at the same moment needs a real one, so it is skipped unless you set it:
`TEST_DATABASE_URL=postgres://... npm test -w backend`

## The second pass

Lists have only a few columns. After a list was read, in **Look again**, and after the scout step of a goal, the `enrich` step opens each business's own website, with its contact and about pages, and adds what it finds. It uses the website we know, then the domain of a company email. The open map is asked before all of this, and Google Places only if `GOOGLE_PLACES_API_KEY` is set. The site must carry the name of the business. The AI looks there for about 50 more facts, such as team size, year founded, brands, capacity installed, certificates and warranty (`shared/src/businesses/profile`). A fact is kept only if its words are on the page. Empty fields are filled, other values go to metadata, and a different phone, GSTIN or PIN code is marked "needs review". A website that was read once is read again only if the company still misses something. The state and district first come from the India Post list, when the PIN code proves them.

For a company that still misses something, code first tries addresses made from its name, such as `suryakiransolar.com` (`ai/src/websites/guessWebsites`). Such a site is used only if it has the name and a phone, email, GSTIN or PIN code we already know. This is free, and every site found this way saves one search.

Only then it searches the web (Groq's built-in search, only with the `openai/gpt-oss` models) with the name, phone, email, address and GSTIN from the list. The search gives only page addresses. Our own code opens each page, and uses it only if it has the same name and a phone, email, GSTIN or PIN code we already know. Google result pages, maps, social media and job sites are never opened. One search uses about 30,000 tokens, so a list of 80 businesses needs a paid Groq account. If the provider asks a price for each search, put it in `PRICE_WEB_SEARCH`, so that the cost limit counts it.

## Companies and contracts

A lead is a company, not a contract. When an entry of a government list is read, the backend looks for the company first: by GSTIN, then by phone or email together with a similar name, in any district. This is done by code only, without AI.

- **New company:** it becomes a new lead, with this contract.
- **Known lead:** the contract is added to it. There is no second lead.
- **Our partner already:** the contract is added and marked as new, and the company stays a partner.
- **Same phone or email, but another name or another GSTIN:** it is kept apart, and a person decides on the company's page.
- **Only the name is similar:** it is another company.

A company can have any number of contracts. Reading the same list again adds none twice.

## The open map

`ai/src/map` looks up every company in [Overture Maps](https://overturemaps.org), which is open data that may be stored. It adds the phone, email, website, address, position and kind of business. A place is used only if its phone, email or website is the same, or if the name and the PIN code agree. Without a PIN code, it must be the only place of that name in the town. If a goal finds too few companies in the lists, the solar companies on this map are the second source.

The first run for a state downloads its places. Telangana (32 MB) took 3 minutes and Maharashtra (135 MB) took 8. The file stays in `ai/.cache` for 90 days, and all searches happen on this computer, so nothing about a company is sent to anyone. **Map extraction** (`backend/src/modules/map`, `ai/src/map/searchMap`, `ai/src/map/saveFromMap`) searches the same files. A search uses no AI and saves nothing. The first search in a state waits for its download, and goes on by itself. A company without a PIN code is found by the district or town in its address. If neither names the district, it is not shown, because it could be in another one. When a PIN code covers several districts, the company is shown and its district stays empty. The browser sends only the ids of the chosen places. The details are read from the map again, so nobody can send invented ones. The run then goes through the same steps as a list, except that a company we have already and that misses nothing is left alone.

Maps are set up for Telangana, Andhra Pradesh, Madhya Pradesh and Maharashtra.

Data: Overture Maps Foundation, https://overturemaps.org, with data from Meta, Microsoft, Foursquare, AllThePlaces and others, under CDLA Permissive 2.0 and Apache 2.0.

## Customer reviews

**Show the Google rating** on a company's page asks the official Google Places API for the rating and the number of reviews. It needs `GOOGLE_PLACES_API_KEY` in `ai/.env`, and Google may charge for each question. Google allows us to show this, but not to store it, so only the place ID is kept. The open map has no reviews.

## Trust score

`backend/src/modules/leads/scoring/trust` gives every scored lead 1 to 100, without AI: 5 points for each of phone, email, address, district, state, PIN code, website and GSTIN (40 in all), and up to 60 for passed checks. Every point where two sources disagree costs 10. The lead's page shows the sum under "Why this score". The checks score and the verdict beside it look only at the checks.

## Replies

A reply is found in the inbox of `IMAP_URL`, every minute or with **Check for replies**. Only answers to our own emails are read, and nothing in the inbox is changed. A reply that came another way can be pasted in on the page of the company or in the campaign. Both show the same conversation.

The AI then says how interested they are, and must quote the words that show it, or the reply counts as "Unclear". It never closes a lead. A reply that starts with STOP opts the business out, without AI.

## AI providers

`LLM_PROVIDER` (Groq or xAI) is always needed. If `NVIDIA_AI_API_KEY` is set too, NVIDIA answers first and the other is the backup: it takes over for a minute when NVIDIA fails or does not answer for 35 seconds (60 when it reads a list), and the run's log says so. At most `NVIDIA_REQUESTS_PER_MINUTE` (40) requests are sent; more wait their turn. Web search always uses Groq. NVIDIA is counted as free in the cost limit. It retires models often, so if the log keeps naming the backup, set a new `NVIDIA_MODEL_FAST` or `NVIDIA_MODEL_SMART`.

## Metadata

`businesses.metadata` holds everything a source says about a business that has no field of its own, with one `Label: value` on each line. It also keeps values that two sources disagree on, and a second phone number. Lines with Aadhaar, PAN or bank details are never kept there. Running a dataset again fills it in for businesses saved earlier. `members.metadata` is there for people who join, and is empty until we collect something without a field.

## Places

States, districts and PIN codes in the menus come from the npm package `@devzoy/indian-pincode`, which works offline. For the four supported states, `shared/src/places` holds the current official district names and maps the India Post spellings to them.

Data: All India Pincode Directory, Department of Posts, Government of India, from https://www.data.gov.in, under the Government Open Data License - India (https://www.data.gov.in/Godl).

## Deploy

- `ui` on Vercel, with `ui` as the root directory.
- `backend` and `ai` on a server that keeps running. Ours is one small AWS server: `deploy/aws/README.md` has the steps. Any other host works too: install from the repository root, then start with `npm start -w backend` and `npm start -w ai`.
- Links to uploaded lists use the address in `UI_URL`. If companies were saved on your own computer, correct their links once, after the move, in the Supabase SQL editor (put your address in):

```sql
update data_sources set url = replace(url, 'http://localhost:3000', 'https://YOUR-ADDRESS'),
  file_urls = array(select replace(one, 'http://localhost:3000', 'https://YOUR-ADDRESS') from unnest(file_urls) one);
update business_sources set source_url = replace(source_url, 'http://localhost:3000', 'https://YOUR-ADDRESS');
update contracts set source_url = replace(source_url, 'http://localhost:3000', 'https://YOUR-ADDRESS');
update checks set source_url = replace(source_url, 'http://localhost:3000', 'https://YOUR-ADDRESS');
```

- Set the same variables there, with the hosted addresses in `UI_URL`, `AI_URL`, `BACKEND_URL` and `NEXT_PUBLIC_BACKEND_URL`.

## How a dataset is read

1. The web page is opened in [Blood Browser](https://www.npmjs.com/package/@context-dot-dev/blood-browser), so text added by its scripts is there too. Only pages that `robots.txt` allows are opened. All its traffic goes through `ai/src/tools/guardProxy`, which keeps scripts on a page away from our own network. If the browser fails, the plain page is used.
2. The content of a file decides how it is read, not its name. The text of PDF, Word, Excel, CSV and HTML files is taken out and put together. Pages of a scanned PDF have no text, so [ppu-paddle-ocr](https://www.npmjs.com/package/ppu-paddle-ocr) reads it from the picture, on this computer (up to 100 pages, about 2 seconds each; the first scan downloads its reader of 6 MB). The AI gets only the text, never the file. The companies get the note "Read from a scan", because a digit can be misread.
3. The AI first looks at the start of every source and plans how to read them. You see the plan under "How the data is read". When a web page only links to its lists, the plan names up to 5 of those files and they are read too. Only addresses that are on the page are opened.
4. A LangGraph loop (`ai/src/datasets/extractLoop`) reads the text piece by piece. It asks again when a line with a phone, email or GSTIN was not used, and ends when no text is left.
5. If the cost limit (`MAX_COST_PER_RUN_USD`) or an AI failure ends the loop early, the records so far are saved, looked up and scored, and the run ends as failed at step 1. **Continue from failure** reads only the rest.

Clean tables are read by code instead, without AI, because that is exact and free:

- **Excel and CSV files with clear headings**, one or several: code finds the columns by their headings (`ai/src/datasets/planColumns`), so no plan by the AI is needed either. If a heading is unclear, one cell holds several things, or the prompt was changed to want only some entries, the AI reads the file.
- **One web table with steady columns:** the AI plans the columns once, and code reads the rows.

The check if a company is still active asks the AI only when its website shows a date of the last 24 months.

## What runs at the same time

Most of the work is waiting for websites, the AI and the database, so many companies are worked on together:

- **Reading a list:** the AI reads several pieces of the text. A new piece starts as soon as any one is read.
- **Saving:** several companies are saved together. Those with the same name, phone, email or GSTIN wait for each other, so that no company is saved twice.
- **Map, websites, score:** these steps are an assembly line (`ai/src/websites/completeLeads`). A company goes to the next step at once and does not wait for the others.
- **Scanned pages:** they are read in threads of their own, as many as the free memory and the cores allow.

The numbers are settings in `ai/.env`, with defaults for a small computer. On a bigger server, raise `COMPANIES_AT_ONCE` and `BROWSERS_AT_ONCE` step by step. Websites still get at most one request every 2 seconds each, and web searches stay at 3 at once. In the end the limit per minute of the AI provider decides the speed.

**Run only one copy of `backend` and one of `ai`.** The rule that the same company is not saved twice at the same moment is kept in the memory of the backend.

## What is kept in memory

The backend keeps the answers to the screens' questions (`backend/src/core/cache`) and gives them again without asking the database. It sees every change that goes through it, so an answer is dropped as soon as one of the tables behind it changes, also when a run or another person made the change. No answer is kept for more than 5 minutes, because a change made by hand in Supabase is not seen. Errors and links to files are never kept. A valid login is asked about once a minute, so a person who was removed in Supabase can still get in for up to one minute.

Long tables are shown in pages of 10. The number is chosen at the top right of each table and is remembered for each one. Leads and the failure list come from the database page by page, so there is no upper limit.

## Uploaded files

They are kept in the private Supabase Storage bucket `dataset-files`, which the backend creates on the first upload. Only signed-in staff can open them. Businesses found in a file link back to it.

## Delete the collected data

Do this 30 days after the review. It cannot be undone. In the Supabase SQL editor:

```sql
truncate businesses, runs, campaigns, members, hand_checks, audit_log, learning_rounds, data_sources cascade;
drop schema if exists langgraph cascade;
```

Then empty and delete the `dataset-files` bucket under Storage.

## License

Copyright 2026 Manish Kumar. The code is under the [PolyForm Noncommercial License 1.0.0](../LICENSE): study, research and other noncommercial use is allowed, commercial use is not.

The reviewers of this assignment may also run the code to assess it.

The license covers only the code of this project. The packages it uses, the data and the assignment document keep their own terms.
