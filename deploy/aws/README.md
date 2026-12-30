# Run the backend and ai on AWS, below 20 dollars

One EC2 server runs `backend` and `ai`. `ui` stays on Vercel and the database on Supabase, both free.

| Cost | About |
|---|---|
| Server switched on (server, address, disk) | $0.02 an hour, $0.45 a day |
| Server switched off (only the disk) | $0.06 a day, $1.80 a month |

Prices are for `t4g.small` in Mumbai. Compare them with the AWS page before you start.

Two limits keep it below 20 dollars, and both switch the server off:

- The server counts its own running hours and stops at 750, which is about $14.
- An AWS budget stops it at $15. AWS updates costs only a few times a day, so the total can end a little higher.

A stopped server still costs its disk. **Delete it after the interview (step 8).**

## 1. A free address

Log in on https://www.duckdns.org and add a name, for example `testabc-network`. Keep the page open for the token.

## 2. The ui on Vercel

Import the GitHub repository with `ui` as the root directory and `main` as the branch. Set these variables:

Vercel publishes only commits whose email belongs to a GitHub account. Check it with `git config user.email`, or the deployment is blocked.

| Name | Value |
|---|---|
| `NEXT_PUBLIC_BACKEND_URL` | `https://YOUR-NAME.duckdns.org` |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | The same as in `ui/.env` |

## 3. The server

In the AWS console choose the region **Mumbai**, then **EC2 > Launch instance**:

| Setting | Value |
|---|---|
| Image | Ubuntu Server 24.04 LTS, **64-bit (Arm)** |
| Instance type | `t4g.small` |
| Key pair | Create one, and keep the `.pem` file outside of the project folder |
| Network | Auto-assign public IP: on. Allow SSH from **My IP**, and HTTP and HTTPS from anywhere |
| Storage | 20 GB, gp3 |
| Advanced details > Shutdown behavior | **Stop** |
| Advanced details > Credit specification | **Standard** |

**Standard is important.** With "Unlimited", AWS asks for extra money when the processor is busy for long. Do not open ports 4000 and 4001, and do not add an Elastic IP: it costs money while the server is off.

## 4. The budget that stops the server

1. **IAM > Roles > Create role > AWS service > Budgets.** Attach the managed policy whose name starts with `AWSBudgetsActions` and has `ResourceAdministration` in it.
2. **Billing > Budgets > Create budget > Customize > Cost budget.** Period: annually. Amount: 20.
3. In the advanced options, **leave out credits**. Otherwise your free credit hides the costs, and the budget never acts.
4. Add an alert at $5 (actual), with your email.
5. Add an alert at $15 (actual), with your email. Attach an action with the role of point 1: stop this EC2 instance, and run it automatically.

## 5. Copy the project

In PowerShell, in the project folder. Put in the path of your key and the public IPv4 address of the server:

```powershell
$key = "C:\path\to\key.pem"
$server = "ubuntu@1.2.3.4"
git -c core.autocrlf=false archive -o "$env:TEMP\app.tar.gz" main
scp -i $key "$env:TEMP\app.tar.gz" "${server}:app.tar.gz"
ssh -i $key $server "mkdir -p app && tar -xzf app.tar.gz -C app && mkdir -p app/ai/.cache"
scp -i $key backend\.env "${server}:app/backend/.env"
scp -i $key ai\.env "${server}:app/ai/.env"
scp -i $key -r ai\.cache\overture "${server}:app/ai/.cache/"
```

The last line copies the maps that are already downloaded (260 MB). Making them needs more memory than anything else.

## 6. Set it up

```powershell
ssh -i $key $server
```

Then on the server:

```bash
sudo bash app/deploy/aws/setup.sh YOUR-NAME https://your-app.vercel.app
```

It asks for the DuckDNS token. At the end, open `https://YOUR-NAME.duckdns.org/health`. The first time, HTTPS can need a minute.

Then log in on the Vercel address, send one test email, and run one small goal. Close `npm run dev` on your own computer: two backends would work on the same runs and emails.

For an update, repeat steps 5 and 6 without the map line.

## 7. For the review and the interview

- **Off:** EC2 > Instance state > **Stop**. **On:** **Start**. Everything starts by itself in about 2 minutes, and the address stays the same. Its IPv4 address for `ssh` is a new one.
- The ui opens while the server is off, but it shows no data. So leave the server on while the reviewers may look.
- A free Supabase project pauses after about a week without use. Open its dashboard a day before the interview, and restore it if needed.

| On the server | |
|---|---|
| `testabc-hours` | Hours used |
| `journalctl -u testabc-ai -u testabc-backend -f` | Log |
| `sudo systemctl restart testabc-ai` | Restart one service |

## 8. After the interview

EC2 > Instance state > **Terminate**. Then check that **Volumes** and **Elastic IPs** are empty.
