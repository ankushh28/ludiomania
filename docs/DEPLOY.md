# Put Ludomania online (AWS EC2, Amazon Linux)

Goal: **https://ludomania.in** live. Follow the parts in order. Every command is copy and paste.

```
 GitHub (public repo) ──git clone / git pull──> AWS EC2 server (Amazon Linux)
                                                 ├─ caddy   free HTTPS, sends traffic to the right place
                                                 ├─ web     the website         https://ludomania.in
                                                 ├─ server  the game server     https://api.ludomania.in
                                                 ├─ mongo   database (private, not on the internet)
                                                 └─ redis   helper store (private)
```

> Honest note: the Docker setup was written and checked piece by piece but never run all the way through where the code was written. If a step fails, copy the exact error text and ask for help. Part 11 lists the usual problems.

## Your server

| | |
|---|---|
| Name | `ludo` (instance `i-0c357c6ef72f49edf`) |
| Region | Sydney, `ap-southeast-2` |
| System | Amazon Linux (login name is **`ec2-user`**) |
| Fixed IP (Elastic IP) | **`16.178.129.166`** |
| Size now | `t3.micro` = **1 GB memory, too small** (see Part 1) |

Domain: `ludomania.in`. Addresses we will use: `ludomania.in` (site), `www.ludomania.in` (redirects to the site), `api.ludomania.in` (game server).

---

## Part 1. Make the server bigger (2 minutes, do this first)

The app needs about 2 GB while building. A `t3.micro` (1 GB) will fail with "Killed".

1. AWS console (region Sydney) → **EC2** → **Instances** → tick `ludo`.
2. **Instance state** → **Stop instance**. Wait for **Stopped**.
3. **Actions** → **Instance settings** → **Change instance type** → `t3.small` → **Change instance type**.
4. **Instance state** → **Start instance**. Wait for **Running** and **3/3 checks passed**.

The Elastic IP stays `16.178.129.166`. (Want to stay on `t3.micro` just to test? Use the 4 GB swap in Part 4, expect a build of 20 to 30 minutes, and do not launch to the public on it.)

## Part 2. Open only the right doors (security group)

EC2 → your instance → **Security** tab → click the **security group** → **Edit inbound rules**. You should have exactly these three rules and nothing else:

| Type | Source |
|---|---|
| SSH (22) | **My IP** |
| HTTP (80) | Anywhere (0.0.0.0/0) |
| HTTPS (443) | Anywhere (0.0.0.0/0) |

Never open 3000, 4000, 27017 or 6379. If SSH stops working later, your home IP changed: edit the SSH rule and choose **My IP** again.

## Part 3. Point the domain at the server

At the website where you bought `ludomania.in`, open **DNS settings**. Delete old `A` records for `@` and `www`, then add:

| Type | Name | Value |
|---|---|---|
| A | `@` | `16.178.129.166` |
| A | `www` | `16.178.129.166` |
| A | `api` | `16.178.129.166` |

(On Cloudflare, set them to **DNS only**, grey cloud. No `AAAA` records.) After 5 to 30 minutes check in PowerShell:

```powershell
nslookup ludomania.in
nslookup www.ludomania.in
nslookup api.ludomania.in
```

All three must show `16.178.129.166`. Do not continue until they do, or the HTTPS certificate cannot be created.

## Part 4. Connect and install the tools

### 4.1 Log in (from PowerShell on your PC)
Use the path of the `.pem` key file you downloaded when you made the instance:

```powershell
ssh -i "$HOME\Downloads\YOUR-KEY.pem" ec2-user@16.178.129.166
```

Type `yes` the first time. You should see a prompt like `[ec2-user@ip-172-... ~]$`. **All commands from here on are typed on the server.**

If Windows says "UNPROTECTED PRIVATE KEY FILE", run this once on your PC and try again:

```powershell
$key = "$HOME\Downloads\YOUR-KEY.pem"
icacls $key /inheritance:r
icacls $key /grant:r "$($env:USERNAME):(R)"
```

### 4.2 Update and add swap (spare memory on disk)
Use `count=16` for 2 GB (`t3.small`) or `count=32` for 4 GB (still on `t3.micro`):

```bash
sudo dnf -y update
sudo dd if=/dev/zero of=/swapfile bs=128M count=16 status=progress
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
free -h
```

`free -h` must show Swap of 2 GB (or 4 GB).

### 4.3 Install Docker, Git and the Docker add-ons
Amazon Linux does not include Docker Compose or Buildx, so we add them (one time):

```bash
sudo dnf install -y docker git nano
sudo systemctl enable --now docker
sudo usermod -aG docker ec2-user

sudo mkdir -p /usr/local/lib/docker/cli-plugins
sudo curl -SL https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64 -o /usr/local/lib/docker/cli-plugins/docker-compose
sudo curl -SL https://github.com/docker/buildx/releases/download/v0.17.1/buildx-v0.17.1.linux-amd64 -o /usr/local/lib/docker/cli-plugins/docker-buildx
sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose /usr/local/lib/docker/cli-plugins/docker-buildx
```

Stop Docker logs from filling the disk:

```bash
sudo tee /etc/docker/daemon.json > /dev/null <<'EOF'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
EOF
sudo systemctl restart docker
```

Now **log out and log in again** (the group change needs it):

```bash
exit
```

Run the `ssh` command from 4.1 again, then check:

```bash
docker --version
docker compose version
docker buildx version
```

All three must print a version.

## Part 5. Check your code on GitHub (on your PC, 2 minutes)

The repo is public, so **everyone can read every file**. Make sure no secret is in it. In PowerShell inside `D:\ludomania`:

```powershell
git status
git log --all --oneline -- .env "*.pem"
```

- The second command must print **nothing**. If it prints a line, a secret was committed once: stop and ask for help (the secret must be replaced, not just deleted).
- Anything new you changed must be pushed so the server can download it:

```powershell
git add .
git commit -m "Update deploy guide and site"
git push
```

Open your repository page on GitHub and confirm you can see `docker-compose.yml` and the `apps` folder. Remember: **never** put `.env`, passwords or `.pem` files in this repo. (`.gitignore` already blocks them.)

## Part 6. Download the code onto the server

Because the repo is public, no key or password is needed. Replace `YOUR_NAME` with your GitHub user name:

```bash
cd ~
git clone https://github.com/YOUR_NAME/ludomania.git
cd ludomania
ls
```

`ls` must show `docker-compose.yml`, `apps`, `docs` and more.

## Part 7. Write the secret settings file (`.env`)

This file stays **only on the server**.

Make two random secrets and copy both (first = `JWT_SECRET`, second = `METRICS_TOKEN`):

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Create the file:

```bash
cd ~/ludomania
cp .env.example .env
chmod 600 .env
nano .env
```

Set (or add) these lines. Use your own secrets and your own email:

```
JWT_SECRET=PASTE_FIRST_RANDOM_VALUE
METRICS_TOKEN=PASTE_SECOND_RANDOM_VALUE
CLIENT_ORIGIN=https://ludomania.in
PUBLIC_API_URL=https://api.ludomania.in
WEB_DOMAIN=ludomania.in
API_DOMAIN=api.ludomania.in
COOKIE_AUTH=true
NODE_ID=ludomania-1
ADMIN_EMAILS=you@example.com
```

Leave all other lines alone. Save in nano with **Ctrl+O**, **Enter**, then **Ctrl+X**.

Remember:
- **Never change `JWT_SECRET` later** (everyone is logged out, 2-step codes break). Keep a copy in a password manager.
- `ADMIN_EMAILS` is the email you will sign up with to become admin.
- If you ever change `PUBLIC_API_URL`, rebuild with `docker compose up -d --build`.

Make plain `docker compose` use the production settings:

```bash
echo 'export COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml' >> ~/.bashrc
source ~/.bashrc
```

### Email (password reset) with Resend
Without this, players who forget a password cannot get back in, so set it up before you invite people.
1. Create a free account at https://resend.com and make an **API key**.
2. In Resend open **Domains**, add `ludomania.in`, and create the DNS records it shows (where you manage the domain). Wait until the domain says **Verified**.
3. Put these two lines in `.env` (see `.env.example`):
```
RESEND_API_KEY=re_your_key
MAIL_FROM=Ludomania <noreply@ludomania.in>
```
4. Restart the server: `docker compose up -d --force-recreate server`. The log-in form now shows **Forgot password?**.

## Part 8. Start everything

```bash
cd ~/ludomania
docker compose up -d --build
```

The first build takes 5 to 15 minutes. Then:

```bash
docker compose ps
curl https://api.ludomania.in/ready
```

`docker compose ps` must show `mongo`, `redis`, `server`, `web` and `caddy` running. The `curl` must print `{"ready":true}` (if it fails, wait a minute: Caddy is getting the certificate).

Open **https://ludomania.in** in your browser. You should see the landing page with a padlock. Click **Play as guest**, then **Play vs Computer**, and make a move. `https://www.ludomania.in` must jump to `https://ludomania.in`.

## Part 9. Make your admin account

1. On the site click **Sign up** with the **same email** you put in `ADMIN_EMAILS`.
2. An **Admin** link appears in the menu.
3. Go to **Profile → Security → Set up two-factor**. Save the 8 recovery codes in your password manager.

## Part 10. Updating, backups, email

### Update the site later
On your PC: `git add .`, `git commit -m "what I changed"`, `git push`. Then on the server:

```bash
cd ~/ludomania
git pull
docker compose up -d --build
```

Games in progress are saved and come back after the restart.

**Go back to an older version:** `git log --oneline`, then `git checkout GOOD_ID`, then `docker compose up -d --build`. (Return later with `git checkout main && git pull`.)

### Daily database backup
Test it once, then schedule it (Amazon Linux needs the scheduler installed first):

```bash
cd ~/ludomania
bash deploy/backup.sh
ls -lh backups

sudo dnf install -y cronie
sudo systemctl enable --now crond
crontab -e
```

In the editor that opens add this line (in `nano`: save with Ctrl+O, Enter, then Ctrl+X; in `vi`: press `i`, paste, press Esc, type `:wq`, Enter):

```
30 2 * * * bash /home/ec2-user/ludomania/deploy/backup.sh >> /home/ec2-user/backup.log 2>&1
```

Backups on the same server are lost if the server is lost, so also turn on **one** of these:
- **Easiest:** AWS console → EC2 → **Lifecycle Manager** → create a policy that snapshots the server's disk every day and keeps 7.
- **S3 copy:** create a private S3 bucket, attach an IAM role to the instance that may `s3:PutObject` to it (EC2 → Actions → Security → Modify IAM role), and add `S3_BACKUP_BUCKET=your-bucket-name` to `.env`. (The AWS command line tool is already on Amazon Linux.)

Restore (this **replaces** current data; test it once before you need it):

```bash
cd ~/ludomania
docker compose exec -T mongo mongorestore --archive --gzip --drop < backups/ludo-DATE-TIME.gz
```

### Watch the site
- Free alerts: https://uptimerobot.com monitors for `https://ludomania.in` and `https://api.ludomania.in/ready`.
- Logs: `docker compose logs --tail 100 server` (also `web`, `caddy`).
- Space and memory: `df -h` and `free -h`.

## Part 11. When something goes wrong

| Problem | What to do |
|---|---|
| `ssh` timed out | Your home IP changed. Part 2: set the SSH rule to **My IP** again. |
| `ssh` says "Permission denied (publickey)" | Use the `.pem` from when you created the instance, and the user name **`ec2-user`**. |
| `docker: permission denied` | You did not log out and in after 4.3. Type `exit` and connect again. |
| `docker: 'compose' is not a docker command` | The add-on step in 4.3 was skipped or failed. Run the two `curl` and the `chmod` lines again. |
| Build says "Killed" / out of memory | Do Part 1 (`t3.small`) and check `free -h` shows swap. Then `docker compose up -d --build` again. |
| `!reset` unknown / compose too old | `docker compose version` must be 2.24 or newer. Redo the compose line in 4.3. |
| Certificate error or site will not open | Check Part 3 (nslookup) and Part 2 (ports 80 and 443). Then `docker compose logs caddy`. |
| Site opens but "Play as guest" fails | Wrong API address was built in. Check `PUBLIC_API_URL=https://api.ludomania.in`, then `docker compose up -d --build`. |
| Logged out on every refresh | `CLIENT_ORIGIN` must be exactly `https://ludomania.in` (no slash) and `COOKIE_AUTH=true`. Then `docker compose up -d`. |
| `server` keeps restarting | `docker compose logs --tail 50 server`. A message about `JWT_SECRET` means it is shorter than 32 characters or still the sample value. |
| Disk full | `docker system prune -f` |
| I edited `.env` | `docker compose up -d` |

## Part 12. Before you tell the public

- [ ] Server is `t3.small` or bigger (Part 1).
- [ ] The site, `www` and `api.ludomania.in/ready` all open with a padlock; you played a game on your phone.
- [ ] Admin account has two-factor on and recovery codes saved.
- [ ] A backup ran and you tested a restore.
- [ ] A lawyer has read `/privacy` and `/terms` (they are plain-language drafts that match what the app does).
- [ ] AWS account: multi-factor on for the root user, and a monthly budget alert set (Billing → Budgets).
- [ ] Not built yet, so be honest with players: password reset by email and email verification.

**Public repo reminder:** anyone can read your code, including how login and admin work. That is fine as long as no secrets are inside. If you later want it private, switch the repo to Private on GitHub and the server will need a read-only "deploy key" to keep pulling (ask me and I will add the steps).

**Approximate monthly cost:** `t3.small` about 15 to 20 USD, disk about 3 USD, public IP about 4 USD, plus the domain once a year. Check the AWS price calculator for today's exact numbers.
