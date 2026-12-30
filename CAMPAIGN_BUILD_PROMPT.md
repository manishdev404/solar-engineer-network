# Build prompt: goals and campaigns

You are building the goal and campaign module of Test ABC Engineer Network. Follow `AGENTS.md` first, then this file. Where this file and `BUILD_PLAN.md` differ, this file is newer.

**The result:** a person chooses companies or types a goal, gets about six base emails in two or three segments, chooses one for each segment, approves it, sends it in one go, and follows who joined.

## 0. Rules that never bend

1. The app deals with email only, and never writes to a real company. "Send" records test entries as sent. A real company stays "prepared, not sent".
2. A test entry has `is_test = true` and an address in `ALLOWED_TEST_EMAILS`. Only a test entry can get a link and register.
3. Code decides every number: which companies are in, how many engineers, the kit price, the budget, every status. The AI only groups and writes.
4. The database limits stay: Rs 1,000 per engineer, Rs 50,000 in total. The triggers of `001_init.sql` are not touched.
5. No text names the price of the joining kit. No text promises work or income, claims a tie with the government, or creates fake urgency.
6. Company data reaches a model only inside `<page_data>`, and never a phone number or an email address.
7. A company becomes a partner only by registering, or when a person marks it.
8. Missing data is `null`. Nothing is made up to fill a count.
9. Every component has its own folder. Screen state lives in Zustand.

## 1. Choosing the companies

The goal page has a goal text and "Which companies?": **Search everywhere** (default), or any number of finished lists and map extractions.

| If | Then |
|---|---|
| Nothing is chosen | Search everywhere |
| Lists or map extractions are chosen | Only their companies are used. Nothing is fetched. The numbers are shown before the start |
| A chosen group has no ready company | The run stops and says why, with the numbers |
| The goal text is shorter than 5 characters | The form refuses it |

Every company of a group falls into exactly one class. The first line that fits wins:

| Class | When |
|---|---|
| Our partner | closed as success |
| Said no | declined or opted out |
| In another campaign | in an approved or sent campaign that has not ended |
| Needs review | sources disagree, or the verdict is needs review |
| Data missing | a required field or the score is missing |
| Not enough proof | the goal says "reliable" and the verdict is not strong or moderate |
| Does not fit | the goal asks for something it lacks, such as a website |
| Not needed | ready, but more were ready than wanted |
| **Chosen** | everything else, best trust score first |

The classes always add up to the total. They are saved with the run, so later joins do not change "our partner before".

## 2. Running a goal

`plan → known → (scout → enrich → analyst) → pick → campaign`

**plan** (AI reads the text, code checks it)

| If | Then |
|---|---|
| Not about solar companies, and nothing was chosen | Stop, and say what the system does |
| State outside the four supported ones | Stop, and name the four |
| No state, and nothing was chosen | Stop, and ask for a state or district |
| A state but no district | Use the whole state |
| A district name that is in two states, and the goal names no state | Stop, and ask which one |
| A district that is not in that state | Stop, and name it |
| "near" a place | Neighbouring districts are used too, but only if the place itself has too few |
| No number in the text | 20. For chosen groups: all that are ready |
| More than 50 | Stop, and say the limit |
| "reliable", "trusted", "verified" | Only strong and moderate |
| "get them to join", or groups were chosen | Also write the campaign |
| Something in the text cannot be used | Say so on the page. Do not guess |

**known**: code searches our database. The companies appear on the page at once.

| If | Then |
|---|---|
| Enough are ready | Go to pick. Fetch nothing, and spend nothing |
| Some are ready | "We have 4 of 20. Fetching more now" |
| None are ready | "We do not have results yet. Fetching them now" |

**scout, enrich, analyst**: approved lists, then the open map, then websites. More are fetched than are missing, so that the best can be chosen. Companies that were ready before are not paid for again.

| If | Then |
|---|---|
| One source fails | Log it and go on with the others |
| Nothing new is found | Go on with what we have |
| The AI service or backend stops | The run continues by itself, or with "Continue from failure" |
| The cost limit is reached | The run fails with that reason. What was found stays |

**pick**: code ranks and saves the best ones.

| If | Then |
|---|---|
| As many as asked | Finished |
| Fewer | "Found 6 of 20", with how many were left out and why. Never filled up |
| None | The run ends with the reason |

## 3. Writing the campaign

Starts by itself when the goal asks for it, or with **Create campaign** on a finished goal.

1. **Budget first.** The kit is part of every offer, at its real price. If the money left covers fewer engineers than were chosen, only the best ones are invited, and the log says so. If it covers none, stop and say so.
2. **Segments.** Two or three. With one company, one segment. The AI gets short numbers in the place of ids.
3. **Versions.** Three for each of two segments, two for each of three. Each has another angle. The offer is the same in all versions of a segment.
4. **Offer.** Kit, plus training, faster payment or a referral bonus. Paid extras must fit under Rs 1,000 with the kit.

| If | Then |
|---|---|
| A company is in no segment | Code puts it in the largest one |
| A company is in two segments | The first one keeps it |
| The AI names a number that does not exist | It is ignored |
| Only one segment comes back for two or more companies | Ask again once, then code splits by the kind or place of the companies |
| An email breaks a rule | Ask again with the reason. Still broken: leave that version out |
| No version of a segment is usable | The run fails and can be continued |
| The database refuses the offer | Take the paid extras out and save again |

**Rules for every text:** no link, no gap such as `[name]`, no greeting, no signature, no amount of money except a paid extra of the offer, no score, no promise of work or income, no government tie, no fake urgency.

**Code builds the final message:** greeting with the clean company name, the text, the private link, the sign-off, where we found the company, the test notice and how to opt out.

## 4. States of a segment

```
choose ──► write rest ──► review ──► approved ──► sent ──► ended
  ▲             │            │           │
  └── regenerate┘            ├► rejected │
                             └◄──────────┘ back to draft
```

| State | The person can | Turns |
|---|---|---|
| **Choose** | open a version, regenerate with a prompt, edit by hand, use one | Regenerate and edit make a new version. The old one stays. At most 10 |
| **Write rest** | wait or try again | The AI translates the first email into the regional language. No follow-up is written yet. If it fails, the choice stays and approval is closed |
| **Review** | edit texts and offer, preview any company, add test entries, remove companies, approve, reject | Unsaved changes block approval |
| **Approved** | send, or go back to draft | Nothing can be changed |
| **Sent** | record answers, follow up, add test entries, learn, end | Final |
| **Rejected** | go back to draft | The reason is shown |
| **Ended** | read | Its companies are free for the next campaign |

Approval is refused, with the reason in words, if: no version is chosen, a text is missing or breaks a rule, the segment has no company, a company is in another running campaign, or a limit is crossed.

## 5. Sending and answers

| Company | Send does |
|---|---|
| Test entry | Records the message in its language, or English, as sent |
| Test entry that opted out, joined already, or is not on the allowed list | Skips it and says why |
| Real company | "Prepared, not sent" |
| Second click | Nothing twice |

Each company in a segment has one status. The first line that fits wins:

| Status | When |
|---|---|
| Declined | opted out, or answered no |
| Joined | registered, or marked as our partner |
| Undecided or asking | not sure yet, has a question, or not clear |
| Interested | answered yes, or opened the link |
| No response yet | sent, and nothing clear came back |
| Prepared, not sent | a real company after sending |
| Not sent yet | everything else |

An answer is pasted in and read by the AI, or chosen by hand. "Stop" always means opted out, without AI. "Did not answer" records an ignored message.

**Follow-up** is written for one company at a time, only after the first email was sent, and from the whole conversation. A person reads it and sends it.

| Last thing that was said | Follow-up |
|---|---|
| Our first email, no reply | One reminder, and no more |
| Interested | Thanks them and explains how to register |
| Question | Answers it first |
| Undecided | Takes up their reason, without pressure |
| Unclear | Asks one simple question |
| Not interested, or opted out | None |
| Our follow-up | None, until they reply |

A reply that comes in before a follow-up is sent makes that draft old. It has to be written again.

## 6. Registering

The link in a campaign message opens `/register/<token>`.

| If | Then |
|---|---|
| Wrong link | "This link is not valid" |
| The campaign is not approved | "This offer is not open" |
| Opted out | "You have opted out" |
| First visit | Counted as opened. The offer is shown without prices of the kit |
| Registered already | The standing is shown, with leaderboard and chat |
| A real company sends the form | Refused |
| A wrong field, or a phone or GSTIN of somebody else | The reason in words. Nothing is saved |
| Success | In one step: company updated, partner, member with points, campaign counted as joined. Then kit, paid extras, and the thank-you draft |
| A reward would cross a limit | Not given and logged. The person still joins |

`/join/<token>` leads to the same page.

## 7. Campaigns tab

One card for each goal with a campaign: how many were our partner before, are in it, not sent, prepared, no response, interested, joined and declined. The page of a campaign shows the group's numbers, a tab for each segment with its state, and the companies of a status when its number is pressed.

## 8. Learning

The numbers of a segment, with the angle that was used, go to the AI. It suggests at most three changes. Under 30 people, code marks it as an early signal. The next campaign gets these suggestions.

## 9. Done when

- Type checks and all tests pass, with tests for the classes, statuses, text rules, message building, versions, sending, budget with kit, and registering from a campaign.
- `backend/test/noEmails` still passes.
- The screens were opened in a browser with no errors.
- One real goal ran from the text to six base emails.
