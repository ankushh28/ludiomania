# Put Ludomania online: GitHub + AWS EC2 (step by step)

This guide takes you from "the code is on my computer" to **https://ludomania.in is live**. Follow the parts in order. Do not skip steps.

**What you will end up with**

```
 Your PC ──push──> GitHub (private repo)
                       │ git clone / git pull
                       ▼
               AWS EC2 server (Ubuntu, one machine, Mumbai)
               ├─ Caddy      → free HTTPS certificates, sends traffic to the right place
               ├─ web        → the website            https://ludomania.in
               ├─ server     → the game server (API)  https://api.ludomania.in
               ├─ mongo      → the database (not reachable from the internet)
               └─ redis      → fast helper store      (not reachable from the internet)
```

**Time:** about 1.5 hours the first time. **Cost:** roughly 15 to 35 USD per month for the server and its fixed IP (check the AWS price calculator for today's exact price), plus your domain renewal.

> **Honest note.** The Docker files and this guide were prepared and checked piece by piece, but the full Docker build has **not been run end to end** in the place where the code was written. If a step fails, copy the exact error text and ask for help. Part 12 lists the most likely problems.

**Words you will meet**
- **SSH:** a way to type commands on the remote server from your PC.
- **Docker:** a tool that runs the whole app in boxes ("containers") so setup is the same everywhere.
- **Elastic IP:** a fixed public address for your server that does not change when you restart it.
- **DNS:** the phone book that connects `ludomania.in` to your server's address.

---

## Part 1. What you need before starting

| You need | Notes |
|---|---|
| The domain `ludomania.in` | Already bought. You must be able to edit its DNS records at the place you bought it. |
| A GitHub account | Free: https://github.com/signup |
| An AWS account | https://aws.amazon.com (needs a bank card and a phone for verification) |
| Git on your Windows PC | Check: open PowerShell and type `git --version`. If missing, install from https://git-scm.com/download/win |
| Your project folder on your PC | The folder that contains `package.json`, `apps`, `packages`, `docs` |

---

## Part 2. Put the code on GitHub (from your Windows PC)

### 2.1 Create an empty repository
1. Sign in to GitHub. Click the **+** at the top right, then **New repository**.
2. Repository name: `ludomania`.
3. Choose **Private**.
4. **Do not** tick "Add a README", ".gitignore" or "license" (the project already has files).
5. Click **Create repository**. Keep the page open: it shows your repository address, like `https://github.com/YOUR_NAME/ludomania.git`.

### 2.2 Push your code
Open **PowerShell** and go to your project folder (replace the path with yours):

```powershell
cd "C:\path\to\your\ludomania-folder"
```

Tell Git who you are (only once on this PC):

```powershell
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

Start the repository and look at what will be uploaded:

```powershell
git init -b main
git add .
git status
```

**Stop and check the list.** You must **not** see `.env`, `node_modules`, `.next` or any `.pem` file. (They are blocked by `.gitignore`.) You **should** see `package-lock.json`. If you see a secret file, do not continue and ask for help.

Save and upload:

```powershell
git commit -m "Ludomania first version"
git remote add origin https://github.com/YOUR_NAME/ludomania.git
git push -u origin main
```

A browser window opens asking you to sign in to GitHub: approve it. When it finishes, refresh the GitHub page. You should see your files.

> **Every time you change the code later:** `git add .`, `git commit -m "what I changed"`, `git push`. Then update the server (Part 10).

---

## Part 3. Create the server on AWS

### 3.1 Protect your AWS account (5 minutes, important)
1. Sign in at https://console.aws.amazon.com as the root user.
2. Click your name (top right) → **Security credentials** → **Multi-factor authentication** → add an authenticator app. This stops anyone from stealing your account.
3. Search **Billing** → **Budgets** → create a **monthly cost budget** of, for example, 40 USD with an email alert. This warns you if costs surprise you.

### 3.2 Choose the region
Top right of the console, click the region name and choose **Asia Pacific (Mumbai) ap-south-1**. This is closest to players in India. Keep this region for everything below.

### 3.3 Launch the instance
1. Search **EC2** → **Instances** → **Launch instances**.
2. **Name:** `ludomania`.
3. **Application and OS image:** choose **Ubuntu**, then **Ubuntu Server 24.04 LTS**, 64-bit (x86).
4. **Instance type:** `t3.small` (2 GB memory) is enough to start. If you expect many players from day one, choose `t3.medium` (4 GB). You can change it later.
5. **Key pair (login):** click **Create new key pair**. Name: `ludomania-key`. Type **RSA**, format **.pem**. Click create. A file `ludomania-key.pem` downloads. **Keep it safe.** Without it you cannot log in, and anyone who has it can. Never upload it to GitHub.
6. **Network settings → Edit:**
   - Firewall: **Create security group**, name `ludomania-sg`.
   - Rule 1: **SSH**, Source type **My IP** (only your current internet address can log in).
   - Click **Add security group rule**: Type **HTTP**, Source **Anywhere**.
   - Click **Add security group rule**: Type **HTTPS**, Source **Anywhere**.
   - Do **not** open any other ports (not 3000, 4000, 27017, 6379).
7. **Configure storage:** change the size to **30 GiB**, type **gp3**.
8. Click **Launch instance**. Wait until **Instance state** says **Running**.

### 3.4 Give it a fixed address (Elastic IP)
1. EC2 left menu → **Elastic IPs** → **Allocate Elastic IP address** → **Allocate**.
2. Select the new address → **Actions** → **Associate Elastic IP address** → pick your `ludomania` instance → **Associate**.
3. Write down this address. Below it is called `YOUR_SERVER_IP`.

(AWS charges a small fee for public IPv4 addresses. That is normal.)

---

## Part 4. Point your domain at the server

Go to the website where you bought `ludomania.in` and open **DNS settings** (sometimes called "Manage DNS", "DNS zone" or "Name servers/records"). Add **three A records**. If there are old `A` records for `@` or `www`, delete them first.

| Type | Host / Name | Value | TTL |
|---|---|---|---|
| A | `@` (sometimes shown as blank or `ludomania.in`) | `YOUR_SERVER_IP` | 300 |
| A | `www` | `YOUR_SERVER_IP` | 300 |
| A | `api` | `YOUR_SERVER_IP` | 300 |

Notes:
- If your DNS is on **Cloudflare**, set each record to **DNS only** (grey cloud), not proxied.
- Do not add any `AAAA` records.

Check from PowerShell after 5 to 30 minutes:

```powershell
nslookup ludomania.in
nslookup www.ludomania.in
nslookup api.ludomania.in
```

All three must show `YOUR_SERVER_IP`. Do not continue until they do (the free HTTPS certificate needs this).

---

## Part 5. Log in to the server and prepare it

### 5.1 Connect
In PowerShell (use the real path to your `.pem` file):

```powershell
ssh -i "$HOME\Downloads\ludomania-key.pem" ubuntu@YOUR_SERVER_IP
```

Type `yes` when it asks about the fingerprint. You should now see a prompt like `ubuntu@ip-172-...:~$`. Every command in Parts 5 to 11 is typed **on the server** unless it says "on your PC".

If Windows says **"UNPROTECTED PRIVATE KEY FILE"**, run this once on your PC, then try again:

```powershell
$key = "$HOME\Downloads\ludomania-key.pem"
icacls $key /inheritance:r
icacls $key /grant:r "$($env:USERNAME):(R)"
```

### 5.2 Update the system and add swap memory
Swap is spare memory on disk. It stops the build from running out of memory on a small server.

```bash
sudo apt-get update && sudo apt-get -y upgrade
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

`free -h` should show about 2 GB of Swap.

### 5.3 Install Docker
```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
```

Keep Docker's logs from filling your disk:

```bash
sudo tee /etc/docker/daemon.json > /dev/null <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
EOF
sudo systemctl restart docker
```

Now **log out and log in again** so the group change works:

```bash
exit
```

Then on your PC run the same `ssh -i ...` command from 5.1. Check:

```bash
docker --version
docker compose version
```

Both must print a version (Compose must be **2.24 or newer**).

---

## Part 6. Download the code onto the server

The repository is private, so the server needs a read-only key to download it (a "deploy key").

### 6.1 Make the key (on the server)
```bash
ssh-keygen -t ed25519 -C "ludomania-ec2" -f ~/.ssh/ludomania_deploy -N ""
cat ~/.ssh/ludomania_deploy.pub
```

Select and copy the whole line that starts with `ssh-ed25519`.

### 6.2 Give the key to GitHub
1. GitHub → your `ludomania` repository → **Settings** → **Deploy keys** → **Add deploy key**.
2. Title: `ec2-server`. Paste the line. **Leave "Allow write access" unticked.** Click **Add key**.

### 6.3 Tell the server to use the key, then download (on the server)
```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/ludomania_deploy
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config
git clone git@github.com:YOUR_NAME/ludomania.git
cd ludomania
ls
```

Type `yes` for the GitHub fingerprint question. `ls` must show `docker-compose.yml`, `apps`, `docs` and more.

---

## Part 7. Write the settings file (`.env`)

The `.env` file holds your secrets. It lives **only on the server** and is never uploaded to GitHub.

### 7.1 Make two random secrets
```bash
openssl rand -hex 32
openssl rand -hex 32
```

Copy both results somewhere for a minute. The first is `JWT_SECRET`, the second is `METRICS_TOKEN`.

### 7.2 Create and edit the file
```bash
cd ~/ludomania
cp .env.example .env
chmod 600 .env
nano .env
```

Change (or add) these lines so they match. Use **your** secrets and **your** email:

```
JWT_SECRET=PASTE_THE_FIRST_RANDOM_VALUE
METRICS_TOKEN=PASTE_THE_SECOND_RANDOM_VALUE
CLIENT_ORIGIN=https://ludomania.in
PUBLIC_API_URL=https://api.ludomania.in
WEB_DOMAIN=ludomania.in
API_DOMAIN=api.ludomania.in
COOKIE_AUTH=true
NODE_ID=ludomania-1
ADMIN_EMAILS=you@example.com
```

Leave every other line as it is. To save in nano: press **Ctrl+O**, **Enter**, then **Ctrl+X**.

Rules to remember:
- `JWT_SECRET` must be at least 32 characters. **Never change it later**: it logs everyone out and breaks 2-step codes. Keep a copy in your password manager.
- `PUBLIC_API_URL` is built into the website. If you ever change it, rebuild (Part 8).
- `ADMIN_EMAILS` is the email you will sign up with to become the admin.

### 7.3 Make plain `docker compose` use the production settings
```bash
echo 'export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml' >> ~/.bashrc
source ~/.bashrc
```

---

## Part 8. Start everything

```bash
cd ~/ludomania
docker compose up -d --build
```

The first build downloads and builds everything. It can take **5 to 15 minutes**. When it ends:

```bash
docker compose ps
```

You should see `mongo`, `redis`, `server`, `web` and `caddy` all **running** (some say `healthy`). Now test:

```bash
curl https://api.ludomania.in/ready
```

You should see `{"ready":true}`. (The first time, Caddy needs a few seconds to get the certificate. If it fails, wait a minute and try again.)

Open **https://ludomania.in** in your browser. You should see the Ludomania landing page with a padlock. Click **Play as guest**, then **Play vs Computer**, and play a move. Also try **https://www.ludomania.in** (it should jump to ludomania.in).

---

## Part 9. Make your admin account

1. On https://ludomania.in click **Sign up**, and use the **same email** you put in `ADMIN_EMAILS`.
2. After signing in you see an **Admin** link in the menu.
3. Open **Profile** → **Security** → **Set up two-factor**. Scan or type the key in an authenticator app, enter the code, and **save the 8 recovery codes** in your password manager.
4. Optional but recommended later: add `REQUIRE_STAFF_2FA=true` to `.env` so staff can only sign in with a 2-step code. Then run `docker compose up -d` and sign in again.

---

## Part 10. Updating the website later

On your PC, after changing code: `git add .`, `git commit -m "message"`, `git push`.

Then on the server:

```bash
cd ~/ludomania
git pull
docker compose up -d --build
```

Games in progress are saved and come back after the restart. Players only see a short reconnect.

**Go back to an older version** if an update breaks something:

```bash
git log --oneline            # find the id of the last good version
git checkout GOOD_ID
docker compose up -d --build
```

(When you are ready to return to the newest: `git checkout main && git pull`.)

---

## Part 11. Backups, the email address and monitoring

### 11.1 Daily database backup
On the server, test it once:

```bash
cd ~/ludomania
bash deploy/backup.sh
ls -lh backups
```

Then schedule it every night at 02:30:

```bash
crontab -e
```

(choose `nano` if asked) and add this line at the bottom, then save:

```
30 2 * * * bash /home/ubuntu/ludomania/deploy/backup.sh >> /home/ubuntu/backup.log 2>&1
```

Backups on the same server are lost if the server is lost. Do **one** of these as well:
- **EBS snapshots (easiest):** AWS console → EC2 → **Lifecycle Manager** → create a policy that snapshots your volume daily and keeps 7.
- **Copy to S3:** create a private S3 bucket; create an IAM role for EC2 that is allowed `s3:PutObject` on that bucket; attach it to your instance (EC2 → Actions → Security → Modify IAM role); on the server run `sudo snap install aws-cli --classic`; add `S3_BACKUP_BUCKET=your-bucket-name` to `.env`. The backup script then uploads each dump.

**Restore a backup** (this replaces the current data):

```bash
cd ~/ludomania
docker compose exec -T mongo mongorestore --archive --gzip --drop < backups/ludo-DATE-TIME.gz
```

Do a test restore once, so you know it works before you need it.

### 11.2 Make the `support@ludomania.in` mailbox
The website and legal pages tell people to write to `support@ludomania.in`, so it must exist. Easiest options:
- **Email forwarding** at the place you bought the domain: forward `support@ludomania.in` to your own Gmail. (Often free.)
- **Zoho Mail free plan** or **Google Workspace**: real mailbox. They give you MX records to add in your DNS.

If you want a different address, change it in one file: `apps/web/src/lib/site.ts` (`supportEmail`), then push and update the server.

### 11.3 Watch your site
- Free uptime alerts: create a monitor at https://uptimerobot.com for `https://ludomania.in` and `https://api.ludomania.in/ready`.
- Charts and alerts (optional): see `docs/CONFIGURATION.md`, section "Tools".
- Look at logs when something is wrong: `docker compose logs --tail 100 server` (also `web`, `caddy`).
- Disk and memory: `df -h` and `free -h`.

---

## Part 12. When something goes wrong

| Problem | What to do |
|---|---|
| `ssh` says "Connection timed out" | Your home internet address changed. EC2 → Security Groups → `ludomania-sg` → Edit inbound rules → SSH → source **My IP** → Save. |
| `ssh` says "Permission denied (publickey)" | Wrong key file or user. The user is `ubuntu`. Use the `.pem` you downloaded. |
| `docker: permission denied` | You did not log out and in after Part 5.3. Type `exit` and connect again. |
| Build stops with "Killed" or out of memory | Check swap (`free -h`). Or stop the instance, change type to `t3.medium` (EC2 → Actions → Instance settings → Change instance type), start it, and run `docker compose up -d --build` again. |
| `docker compose` says "!reset" is unknown | Compose is too old. Reinstall Docker (Part 5.3) and check `docker compose version` is 2.24 or newer. |
| Site shows a certificate error or does not load | DNS is not ready or ports are closed. Check Part 4 (nslookup) and that HTTP and HTTPS are open in the security group. Then `docker compose logs caddy`. |
| `ludomania.in` loads but "Play as guest" fails | The website was built with the wrong API address. Check `PUBLIC_API_URL=https://api.ludomania.in` in `.env`, then `docker compose up -d --build web`. |
| Login works but you are logged out on refresh | `CLIENT_ORIGIN` must be exactly `https://ludomania.in` (no slash at the end) and `COOKIE_AUTH=true`. Both domains must end in `ludomania.in`. Then `docker compose up -d`. |
| Server container keeps restarting | `docker compose logs --tail 50 server`. A message about `JWT_SECRET` means it is too short or still the sample value. |
| Disk is full | `docker system prune -f` removes old build leftovers. Old backups are deleted after 14 days by the script. |
| I changed `.env` | Run `docker compose up -d` (add `--build` if you changed `PUBLIC_API_URL`). |

---

## Part 13. Before you tell the public

- [ ] https://ludomania.in, the `www` address and https://api.ludomania.in/ready all work with a padlock.
- [ ] You played a full game on your phone over mobile data.
- [ ] Your admin account has two-factor on, and the recovery codes are saved.
- [ ] A backup ran and you tested a restore.
- [ ] The `support@ludomania.in` mailbox works (send it a test mail).
- [ ] You read the **Privacy Policy** and **Terms** pages (`/privacy`, `/terms`). They are plain-language drafts written to match what the app really does. **Have a lawyer review them** before launch, and name a grievance contact if Indian rules require it for your business.
- [ ] AWS: root MFA on, budget alert set.
- [ ] Not built yet, so tell players honestly: password reset by email and email verification (they need an email-sending service).

### Costs in one place (approximate, check AWS pricing)
| Item | Roughly per month |
|---|---|
| EC2 `t3.small` (or `t3.medium` about double) | 15 to 35 USD |
| 30 GB disk | 2 to 3 USD |
| Public IPv4 address | 4 USD |
| Data out | free for the first 100 GB, then small |
| Domain | about 10 to 15 USD per **year** |

---

## Part 14. What comes next

- **Android app:** you chose a real native app (not a website wrapper). Later, the app will use the same servers: nothing here needs to change. Google Play needs your privacy policy link: `https://ludomania.in/privacy`.
- **Email features** (verification, password reset): choose an email service (AWS SES is cheap) and ask to have them built.
- **Growing bigger:** one server holds a good number of players. When you outgrow it, the app is already built to run several servers with Redis; ask for a scaling plan.
