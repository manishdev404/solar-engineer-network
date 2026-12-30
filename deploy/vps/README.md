# Run the backend and ai on a rented Ubuntu server

For any VPS (virtual server) with a fixed or hourly price. `ui` stays on Vercel and the database on Supabase, both free. It uses the same script as AWS, `deploy/aws/setup.sh`.

## Before you pay

- Ubuntu 24.04, KVM, full root access, its own public IPv4 address. **4 GB of memory**; 2 GB can work, but is tight.
- The price is for **one month or by the hour**, not a monthly price that is paid for 12 or 24 months at once.
- Ask the support: "Are outgoing ports 465 and 993 open?" The app needs them to send and read Gmail.
- Turn off automatic renewal after you pay.

## 1. A free address

Log in on https://www.duckdns.org and add a name, for example `testabc-network`. Keep the page open for the token.

## 2. The ui on Vercel

Import the GitHub repository with `ui` as the root directory and `main` as the branch. Set these variables:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | `https://YOUR-NAME.duckdns.org` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The same as in `ui/.env` |

## 3. Prepare the server

The host gives you an IPv4 address and a root password. In PowerShell, with your address:

```powershell
ssh root@1.2.3.4
```

On the server, make a normal user for the app, and close every port except SSH, HTTP and HTTPS:

```bash
adduser --disabled-password --gecos "" app
apt-get update && apt-get install -y ufw
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
exit
```

If the host has a firewall page of its own, open ports 22, 80 and 443 there too.

## 4. Copy the project

In PowerShell, in the project folder:

```powershell
$server = "root@1.2.3.4"
git -c core.autocrlf=false archive -o "$env:TEMP\app.tar.gz" main
scp "$env:TEMP\app.tar.gz" "${server}:/home/app/app.tar.gz"
ssh $server "cd /home/app && mkdir -p project && tar -xzf app.tar.gz -C project && mkdir -p project/ai/.cache"
scp backend\.env "${server}:/home/app/project/backend/.env"
scp ai\.env "${server}:/home/app/project/ai/.env"
scp -r ai\.cache\overture "${server}:/home/app/project/ai/.cache/"
ssh $server "chown -R app:app /home/app"
```

The map line copies 260 MB that is already downloaded. Making it needs more memory than anything else.

## 5. Set it up

```powershell
ssh root@1.2.3.4
```

```bash
HOURS_LIMIT=0 bash /home/app/project/deploy/aws/setup.sh YOUR-NAME https://your-app.vercel.app
```

`HOURS_LIMIT=0` turns off the hours limit, which is only for AWS. The script asks for the DuckDNS token. At the end, open `https://YOUR-NAME.duckdns.org/health`. The first time, HTTPS can need a minute.

Then log in on the Vercel address, send one test email, and run one small goal. Close `npm run dev` on your own computer: two backends would work on the same runs and emails.

For an update, repeat steps 4 and 5 without the map line.

## 6. Until the interview

- After a restart of the server, everything starts by itself.
- Log: `journalctl -u testabc-ai -u testabc-backend -f`
- A free Supabase project pauses after about a week without use. Open its dashboard a day before the interview.

## 7. Afterwards

Delete the server at the host. Then make new keys for Supabase, the AI providers and the Gmail app password, because copies of them were on it.
