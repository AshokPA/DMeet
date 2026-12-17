# Deploy DMeet on Google Cloud

This guide puts the whole stack on one public server, so clients can open `https://<name>.duckdns.org` from any network. The stack is the web app, the DMeet server, the media server and a TURN relay.

**Cost:** paid from the Google Cloud free-trial credit. The e2-medium VM uses about ₹2,500 a month, so the credit lasts the whole 90-day trial. DuckDNS gives you a free domain.

**When the trial ends:** Google **stops** the VM and doesn't charge you. You then have about 30 days to upgrade before the VM is deleted. Only clicking **Upgrade** turns on billing, so don't click it until you mean to pay.

**Time:** about 45 minutes, most of it waiting for the media server build.

## Quick way: one script

`deploy-gcloud.ps1` does steps 1 to 6 from your laptop.

1. On <https://www.duckdns.org>, sign in, add a subdomain such as `dmeet-demo`, and copy the **token** shown at the top of the page.
2. Put the domain in `apps/web/.env.production`. This is the only place it's set: the web app, https and TURN all read it from there.

   ```
   VITE_DMEET_SERVER_URL=wss://dmeet-demo.duckdns.org/ws
   ```

3. In PowerShell, run:

```powershell
cd C:\Users\Ashok\Docs\DMeet
npm run deploy -- -DuckDnsToken <your-token>
```

The first run:
- installs the Google Cloud CLI;
- opens your browser so you can sign in;
- creates the static IP, the firewall rules and the VM;
- points DuckDNS at the VM;
- uploads the project and installs it.

**The first staff account.** Accounts are made only from invitation links, so after the first install make one DMeet staff account on the VM, then create companies from the portal's Platform page:

```bash
sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/create-account.ts you@example.com --name "Your Name" --staff
```

Type the password and press Enter (it is not shown as a prompt), or pipe it in. This loads the settings exactly as the DMeet services do; `env $(cat … | xargs)` mangles them and the database refuses the login. `REGISTRATION_MODE=invite` in `/etc/dmeet/dmeet.env` keeps sign-up invite-only; `open` also allows accounts with just a personal workspace.

After code changes, run `npm run deploy`. It uploads the code and updates the app. The token is only needed when DuckDNS must be pointed at the VM again.

**Environments:**

| File | Used by | Server URL |
|---|---|---|
| `apps/web/.env.development` | `npm run dev:web` (local) | `ws://localhost:4000` |
| `apps/web/.env.production` | `npm run build:web`, `npm run preview:web`, `npm run deploy` | `wss://<domain>/ws` |

To move to a new domain, change `.env.production` and run `npm run deploy -- -DuckDnsToken <token>`. The server notices the change and redoes https and TURN.

Day-to-day commands, from the repo root:

| Command | What it does |
|---|---|
| `npm run server:start` | Start the VM. DMeet comes up by itself, and the command waits until `/health` answers. |
| `npm run server:stop` | Stop the VM to save credit. The IP and setup are kept. |
| `npm run server:status` | Show whether the VM is running, and DMeet's health |
| `npm run deploy` | Upload the latest code and update the app (domain from `apps/web/.env.production`) |

The steps below are the same work, done by hand in the console.

## 1. Create the VM

In the [Google Cloud console](https://console.cloud.google.com), click **Create a VM**. If it asks you to enable the **Compute Engine API**, click **Enable** and wait about a minute.

| Section | Setting |
|---|---|
| **Machine configuration** | Name `dmeet`. Region **asia-south1 (Mumbai)**, any zone. Series **E2**, machine type **e2-medium** (2 vCPU, 4 GB). |
| **OS and storage** | **Change**, then Operating system **Ubuntu**, Version **Ubuntu 24.04 LTS** (x86/64, *not* "Minimal"), Size **20 GB**, then **Select** |
| **Networking** | Tick **Allow HTTP traffic** and **Allow HTTPS traffic**. Under **Network tags**, add `dmeet`. |

Click **Create**. After a minute the VM shows a green tick under **Compute Engine → VM instances**.

## 2. Make the IP address static

Without this, the IP changes whenever the VM restarts, and the domain stops working.

1. Go to **☰ → VPC network → IP addresses**.
2. Find the VM's external IP and click **⋮ → Promote to static IP address**. Name it `dmeet-ip`.
3. Copy the IP. This is `VM_IP` in the rest of this guide.

## 3. Open the ports for video

The HTTP and HTTPS ticks from step 1 cover the web app. Audio, video and the TURN relay need one more rule.

Go to **☰ → VPC network → Firewall → Create firewall rule**:

| Field | Value |
|---|---|
| Name | `dmeet-media` |
| Direction / Action | **Ingress** / **Allow** |
| Targets | **Specified target tags**, then `dmeet` |
| Source IPv4 ranges | `0.0.0.0/0` |
| Protocols and ports | ✔ **TCP** `3478` · ✔ **UDP** `443,3478,20000-41000` |

Click **Create**.

## 4. Get a free domain

Browsers only allow the camera and mic on **https**, and https needs a domain name.

1. Go to <https://www.duckdns.org> and sign in with Google or GitHub.
2. Type a subdomain, for example `dmeet-demo`, and click **add domain**.
3. In the **current ip** box, replace your home IP with **VM_IP** and click **update ip**.

Check it from PowerShell: `Resolve-DnsName dmeet-demo.duckdns.org` must show VM_IP.

## 5. Pack the project (on your laptop)

```powershell
cd C:\Users\Ashok\Docs\DMeet
tar.exe -czf $HOME\Desktop\dmeet.tgz --exclude=node_modules --exclude=dist --exclude=tests/e2e/shots .
```

This leaves `dmeet.tgz` on your Desktop. It's only a few MB.

## 6. Upload and install

1. Go to **Compute Engine → VM instances** and click **SSH** next to `dmeet`. A terminal opens in your browser, with no keys to set up.
2. In that window, click **Upload file** and choose `dmeet.tgz` from your Desktop.
3. Run these, using your own domain:

```bash
sudo mkdir -p /opt/dmeet && sudo tar -xzf ~/dmeet.tgz -C /opt/dmeet
sudo sed -i 's/\r$//' /opt/dmeet/deploy/*.sh
sudo bash /opt/dmeet/deploy/install.sh
```

The script takes 10 to 20 minutes. It ends by printing the `/health` result and your link.

It sets up:
- the media server, listening only on 127.0.0.1, with an admin key;
- the DMeet server on port 4000, also local only;
- TURN, with a generated password;
- Caddy, which gets the https certificate itself;
- systemd services, so everything starts again after a reboot.

The generated secrets are in `/etc/dmeet/secrets`.

## 7. Check it before the demo

1. Open `https://dmeet-demo.duckdns.org/health`. It must show `"status":"ok"` and `"mediaServer":true`.
2. On your laptop, open `https://dmeet-demo.duckdns.org`, click **New meeting**, and allow the camera.
3. On your **phone, using mobile data (Wi-Fi off)**, open the same meeting link. You must see and hear each other both ways. This proves media works across networks, as it will for clients.
4. Try a meeting with 3 or 4 people, and test screen share.

## Updating after code changes

1. Pack the project again (step 5).
2. In the browser SSH window, upload the new `dmeet.tgz`, which replaces the old one.
3. Run:

```bash
sudo bash /opt/dmeet/deploy/update.sh
```

This restarts the DMeet server. Don't run it during a client's meeting.

## Email

DMeet sends invitations, password reset links and "your password was changed" emails from a mailbox you give it. Until you do, email is off: everything else works, invitation links are copied by hand, and the forgot-password page says resets aren't available. Setting it up takes about 15 minutes.

**The first deploy with this feature** runs the full installer, which restarts everything, including the media server, and **ends meetings in progress**. Do it when nobody is in a call. Email stays off until you finish the steps below; those don't touch meetings.

### 1. Make the mailbox

1. Create a new Gmail or Google Workspace account used only for DMeet. Don't use a personal one: anyone who takes over the server could send from it.
2. Sign in to it and open <https://myaccount.google.com/security>. Turn on **2-Step Verification**.
3. Open <https://myaccount.google.com/apppasswords>, type `DMeet` as the name and click **Create**. Google shows a 16-letter **app password** once. Keep that window open for the next step.
4. Decide who reads this mailbox. Emails that can't be delivered come back to it, and so do Google's security alerts.

### 2. Put it on the server

1. In the Google Cloud console, open **Compute Engine → VM instances** and click **SSH** next to `dmeet`.
2. Open the settings file:

   ```bash
   sudo nano /etc/dmeet/mail.env
   ```

3. Fill in these three lines (your new address twice, and the app password without spaces) and leave the rest:

   ```
   SMTP_USER=<the new address>
   SMTP_PASSWORD=<the app password>
   MAIL_FROM=<the new address>
   ```

4. Press **Ctrl+O**, **Enter**, then **Ctrl+X** to save and close. Always type the password in this editor, never in a command: commands are kept in the shell's history.
5. Check that only root can read the file. This must show `-rw------- 1 root root`:

   ```bash
   sudo ls -l /etc/dmeet/mail.env
   ```

### 3. Turn it on and test it

```bash
sudo systemctl restart dmeet-worker
sudo dmeet-mail-test you@example.com
```

The test sends one email and prints what the mail server said, never the password. Add `ar` at the end for the Arabic one. Look in your inbox and in spam; if it is in spam, mark it as not spam.

Then open **Platform** in the portal as DMeet staff: there must be no "Email isn't set up" banner. Try **Forgot password?** on the sign-in page with your own account.

### If it doesn't work

| What you see | What to do |
|---|---|
| "The mailbox refused the sign-in" | Make a new app password and put it in the file. If Google sent a security alert to the mailbox, confirm it was you. Changing the Google password cancels app passwords. |
| "SMTP_PASSWORD is missing or not valid" (or another name) | That line in `/etc/dmeet/mail.env` is empty or wrong. |
| "The mailbox has reached its sending limit" | Gmail allows about 500 emails a day, and DMeet stops at `MAIL_DAILY_LIMIT` (400). Sending goes on by itself when the limit clears. |
| "The mail server can't be reached" | Check `SMTP_HOST` and `SMTP_PORT` (smtp.gmail.com and 465). |
| "The email service isn't running" | `sudo systemctl status dmeet-worker` and `sudo journalctl -u dmeet-worker -n 50` |

After every change to the file: `sudo systemctl restart dmeet-worker`.

**Someone is locked out while email is down.** Make sure it is really them, then make a link by hand. It works once, for an hour, and is recorded in the audit log:

```bash
sudo systemd-run --quiet --pipe --wait --uid=dmeet -p EnvironmentFile=/etc/dmeet/dmeet.env -p WorkingDirectory=/opt/dmeet/services/api /usr/bin/npx tsx src/scripts/reset-link.ts person@example.com
```

**To turn email off,** empty `SMTP_USER` and `SMTP_PASSWORD` and restart the worker.

**Moving to your own domain later** needs no new code: set the domain up at an email provider and in DNS (SPF, DKIM, DMARC), change the values in this file, restart the worker and send a test. Do it before inviting a company of more than about 100 people, because a mailbox covers only about 200 password resets a day.

## Production setup

`install.sh` sets these up. An existing server gets them on its next `update.sh`, which re-runs the install when the install version changes (it restarts every service, so not during a meeting).

- **TURN:** each participant gets their own TURN credential, valid 12 hours (`TURN_SECRET` in `/etc/dmeet/secrets`, shared with coturn's `static-auth-secret`). There is no fixed TURN password any more.
- **Backups:** `dmeet-backup.timer` dumps PostgreSQL every night at 02:30 into `/var/backups/dmeet` and keeps 7 days. To copy them off the VM, create a Cloud Storage bucket and put `BACKUP_BUCKET=gs://<bucket>` in `/etc/dmeet/backup.env`. Check with `sudo systemctl list-timers dmeet-backup` and `ls /var/backups/dmeet`.
- **Restore:** `sudo -u postgres pg_restore --clean --if-exists -d dmeet /var/backups/dmeet/<file>.dump`, then `sudo systemctl restart dmeet-api dmeet-worker`.
- **Metrics:** Prometheus text on the machine only: `curl -s 127.0.0.1:9400/metrics` (DMeet server: connections, meetings, participants, requests, rate limits), `:9401` (API: requests, errors, response times) and `:9402` (worker: queue length, events stored, failures).
- **Security headers:** Caddy sends HSTS, a Content-Security-Policy and the usual hardening headers. If you add a script or connect to another site, update the CSP in `install.sh` and in `tests/e2e/prod.test.mjs`.
- **Data retention:** the worker deletes old data every night; the periods are in [docs/plan.md](../docs/plan.md#data-retention).

## Troubleshooting

| Problem | Check |
|---|---|
| The site doesn't load, or shows a certificate error | DuckDNS points to VM_IP (step 4). HTTP and HTTPS are ticked on the VM (**Edit** the VM, then **Networking**). Run `sudo journalctl -u caddy -n 50`. |
| `/health` shows 503 or `mediaServer:false` | `sudo systemctl status dmeet-media` and `sudo journalctl -u dmeet-media -n 50` |
| The meeting joins but there's no video between networks | The `dmeet-media` firewall rule exists and the VM has the `dmeet` network tag (step 3). Run `sudo journalctl -u coturn -n 50`. |
| The server's own logs | `sudo journalctl -u dmeet-server -f` |
| Restart everything | `sudo systemctl restart dmeet-media dmeet-server coturn caddy` |

## Good to know

- **Credit:** check **Billing → Overview** now and then. Video traffic is the main cost after the VM itself: one 30-minute meeting with 4 people is about 4 GB.
- **Budget alert:** set one at about ₹3,000 (**Billing → Budgets & alerts**). It only emails you; it never stops the VM.
- **Meetings live in memory.** A server restart ends meetings in progress, and clients reconnect within about 30 seconds.
- **Email is off until you set up a mailbox:** see [Email](#email).
- **Size:** e2-medium comfortably handles a couple of meetings of around 5 people at once. For bigger demos, stop the VM, change the machine type to e2-standard-4, and start it again.
