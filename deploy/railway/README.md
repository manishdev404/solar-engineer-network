# Run the backend and ai on Railway, without a card

`backend` and `ai` run on Railway, `ui` on Vercel, and the database on Supabase. **Emails are switched off there**, because Railway blocks SMTP below its Pro plan. Everything else runs. The emails are shown from your own computer.

Use the **30-day trial**: it allows 1 GB of memory for each service, and gives 5 dollars once. The Free plan after it allows only 0.5 GB. That is too little for the first download of a map (about 610 MB).

Measured on a computer with Windows: `backend` about 140 MB, `ai` about 170 MB, and up to about 280 MB while it searches the map or reads a scan.

## 1. The project

1. Log in on https://railway.com with GitHub, and allow the repository.
2. **New project > Deploy from GitHub repo.** Keep two services, with exactly these names: `backend` and `ai`. Delete `ui` and `shared` if Railway adds them.
3. In **Settings** of each service:

| Setting | `backend` | `ai` |
|---|---|---|
| Branch | `main` | `main` |
| Root directory | empty | empty |
| Custom build command | empty | empty |
| Custom start command | `npm start -w backend` | `npm start -w ai` |
| Healthcheck path | `/health` | `/health` |
| Replicas | 1 | 1 |
| Public networking | **Generate domain**, port 4000 | none |

`ai` needs no public address. Only the backend talks to it.

## 2. The variables

Use **Variables > Raw editor**. "Copy" means the value in the `.env` file on your computer.

`backend`:

```
PORT=4000
UI_URL=https://YOUR-APP.vercel.app
AI_URL=http://ai.railway.internal:4001
INTERNAL_API_KEY=copy
SUPABASE_URL=copy
SUPABASE_SERVICE_ROLE_KEY=copy
NPM_CONFIG_INCLUDE=dev
```

Do **not** add `SMTP_URL`, `IMAP_URL`, `SEND_TO_EMAILS`, `MAIL_FROM` or `ALLOWED_TEST_EMAILS`. Without them the app says clearly that emails are switched off, and leaves waiting emails to your own computer.

`ai`: copy all lines of `ai/.env`, then change or add these:

```
PORT=4001
BACKEND_URL=http://backend.railway.internal:4000
NPM_CONFIG_INCLUDE=dev
MAP_MEMORY_MB=150
BROWSERS_AT_ONCE=1
COMPANIES_AT_ONCE=4
LIST_PIECES_AT_ONCE=4
```

`NPM_CONFIG_INCLUDE=dev` is needed because `tsx`, which starts the services, is a dev dependency.

## 3. The ui on Vercel

Import the repository with `ui` as the root directory. Set `NEXT_PUBLIC_BACKEND_URL` to the address of the backend on Railway, without `/` at the end, and copy the two `NEXT_PUBLIC_SUPABASE_` values from `ui/.env`. After the first deployment, put the address of Vercel in `UI_URL` of `backend`.

## 4. Check

1. `https://YOUR-BACKEND.up.railway.app/health` answers `"ok":true`.
2. Log in on the Vercel address. The leads are there.
3. Search one district on **Map extraction**. The first search of a state downloads its map, which takes some minutes. A new deployment deletes the maps, so do this for Telangana before the review.
4. Run one small goal. Watch **Metrics > Memory** of `ai`.

Look at **Usage** every few days. When the 5 dollars are gone, the services stop.

## 5. The interview, with emails

1. On Railway, open each service, and **remove** its active deployment. Otherwise two backends work on the same runs.
2. On your own computer: `npm run dev`, and open http://localhost:3000.
3. Afterwards, press **Redeploy** on Railway.

Try this once some days before.
