# Single-host VPS pilot runbook

> **Database release gate** — Both Docker entrypoints migrate on startup. Before pushing to an auto-deployed branch, follow the [database security preflight and recovery guide](DATABASE_SECURITY.md). Confirm a tested backup, table ownership and API isolation. Apply the migration only after explicit approval. The separate runtime role is a design for a later cutover.

Use an **approved** Linux host, DNS name and SMTP account. This procedure is for a fresh, isolated restaurant pilot. No infrastructure is purchased by these scripts. Use a separate machine or project, domain, certificates, keys and volume for production. The host is a single point of failure. Do not use real customer data until the backup and device gates are signed off.

## 1. Prepare the host and release

Assumptions are Ubuntu 24.04, Bash, sudo, key-based SSH, Docker Engine with Compose v2 supporting --wait and an existing DNS A record pointing to the host. Check IPv6 DNS too if published. Allow TCP 443 and 80 for HTTPS and certificate renewal. Restrict SSH to administrators. Never expose the API or PostgreSQL ports. Keep port 80 free for Certbot standalone challenges. These commands run in a root shell on the approved VPS. Replace the examples when prompted.

~~~
sudo -i
set -euo pipefail
umask 077
apt-get update
apt-get install -y certbot age openssl curl
if ! command -v docker >/dev/null; then
  apt-get install -y docker.io docker-compose-v2
fi
systemctl enable --now docker
docker version
docker compose version
install -d -m 700 /etc/restaurant /etc/restaurant/tls /opt/restaurant
~~~

From the workstation, transfer the reviewed release source including new files. Example from a Bash shell with tar and a trusted SSH host alias named restaurant-vps. Review the file list first. Exclude local credentials, test certificates and databases. Do not copy the developer environment.

~~~
tar --exclude=node_modules --exclude=dist --exclude=coverage --exclude='.env*' --exclude='.local' --exclude='*.pem' --exclude='*.log' -czf - backend frontend infrastructure docker-compose.yml compose.release.yml | ssh restaurant-vps 'sudo -n tar -xzf - -C /opt/restaurant'
~~~

Use an approved artifact transfer if passwordless sudo is unavailable. On the VPS, check that the sources include the new migrations, both Dockerfiles, their ignore files, frontend/staff and frontend/dining. Never use infrastructure/staging.yml on a public host.

## 2. TLS and private settings

~~~
cd /opt/restaurant
read -rp 'Public DNS host without scheme: ' HOST
read -rp 'Public contact and certificate email: ' CONTACT
read -rp 'Verified SMTP sender address: ' SENDER
read -rp 'Notification recipient: ' TO
read -rsp 'SMTP URL with percent-encoded credentials: ' SMTP
echo
test -n "$SMTP" && test -n "$SENDER" && test -n "$TO" || exit 1
test ! -e /etc/restaurant/pilot.env || exit 1
certbot certonly --standalone --agree-tos -m "$CONTACT" -d "$HOST"
install -m 600 "/etc/letsencrypt/live/$HOST/fullchain.pem" /etc/restaurant/tls/fullchain.pem
install -m 600 "/etc/letsencrypt/live/$HOST/privkey.pem" /etc/restaurant/tls/privkey.pem
cat > /etc/restaurant/pilot.env <<EOF
POSTGRES_PASSWORD=$(openssl rand -hex 32)
JWT_ACCESS_SECRET=$(openssl rand -hex 48)
JWT_REFRESH_SECRET=$(openssl rand -hex 48)
APP_BASE_URL=https://$HOST
HTTPS_BIND=0.0.0.0:443
TLS_DIR=/etc/restaurant/tls
VITE_DEMO_EMAIL=$CONTACT
VITE_DEMO_RECEIPTS=true
SMTP_URL='$SMTP'
SMTP_FROM=$SENDER
DEMO_NOTIFY_TO=$TO
EOF
unset SMTP
chmod 600 /etc/restaurant/pilot.env
cat >/usr/local/sbin/restaurant <<'EOF'
#!/bin/sh
cd /opt/restaurant || exit 1
exec docker compose --env-file /etc/restaurant/pilot.env -p restaurantpilot -f compose.release.yml "$@"
EOF
chmod 700 /usr/local/sbin/restaurant
restaurant config --quiet
~~~

Use smtps://USER:PASSWORD@HOST:465 for implicit TLS or smtp://USER:PASSWORD@HOST:587 for required STARTTLS. Percent-encode special characters in both credentials including apostrophes. Never include credentials in VITE variables, logs or command history. Do not print resolved Compose configuration. Only trusted operators should have Docker access. The two VITE settings are public at build time. SMTP settings are server-only. With all three absent, enquiries remain stored but no email is attempted. Configuring SMTP later processes outstanding requests. Do not point a test backlog at a real mailbox.

## 3. Build and migrate

~~~
restaurant build
restaurant up -d --wait db
restaurant run --rm --no-deps api npm run migrate
restaurant run --rm --no-deps api npx --no-install prisma migrate status
restaurant up -d --wait api web
restaurant ps
restaurant exec -T web nginx -t
curl -fsS "https://$HOST/api/v1/health/ready"
curl -fsSI "https://$HOST/login"
~~~

The deployment uses the private Compose db host and persistent data volume. API startup repeats the idempotent Prisma deploy check. The pilot uses the same database account for migrations and runtime. For a larger rollout separate migration and restricted runtime credentials. Use one API instance for Socket.IO and throttling. Nginx terminates TLS and proxies API, legacy staff, polling and upgrades. The internal probe skips certificate validation only on loopback. Verify the chain externally with curl without -k. Authenticate in a browser and confirm a 101 upgrade and live status. Check /staff, /owner/dashboard and a generated QR deep link.

## 4. First platform operator

Run once on a fresh DB. Use a password manager and a unique password of 16–256 characters. No passwords are printed. The script refuses to add another operator. Store the credentials separately before continuing.

~~~
read -rp 'Operator email: ' OPERATOR
read -rsp 'Operator password: ' PASSWORD
echo
printf '%s\n%s\n' "$OPERATOR" "$PASSWORD" | restaurant exec -T api node -e "$(cat infrastructure/bootstrap.cjs)"
unset PASSWORD
~~~

At /login provision two fictional restaurants using the platform account. Use different slugs and owner emails. Sign in separately as each owner. Set timezone, prices, verified dietary labels, tables and staff. Never seed production using the development demo script. Test an enquiry with consent and compare its reference with the received message. Check pending notification count without printing customer data.

~~~
restaurant exec -T db psql -U restaurant -d restaurant -c 'SELECT count(*) AS pending FROM "DemoEnquiry" WHERE "notifiedAt" IS NULL'
~~~

SMTP acceptance records notifiedAt. A provider can still bounce or filter mail. Retry is at least once, so use the reference to identify duplicate notifications. Investigate sustained pending counts and API warnings. Do not send actual enquiries to a test account.

## 5. Renewal and backups

~~~
cat >/etc/letsencrypt/renewal-hooks/deploy/restaurant <<'EOF'
#!/bin/sh
set -eu
grep -Fxq "APP_BASE_URL=https://$(basename "$RENEWED_LINEAGE")" /etc/restaurant/pilot.env || exit 0
for f in fullchain.pem privkey.pem; do
  install -m 600 "$RENEWED_LINEAGE/$f" "/etc/restaurant/tls/$f"
done
/usr/local/sbin/restaurant exec -T web nginx -t
/usr/local/sbin/restaurant exec -T web nginx -s reload
EOF
chmod 700 /etc/letsencrypt/renewal-hooks/deploy/restaurant
systemctl enable --now certbot.timer
certbot renew --dry-run
~~~

Create an age identity **on a separate recovery machine** using age-keygen -o restaurant-recovery.key. Secure the private key offline and send only the public age1... recipient to the VPS. Use one key per environment.

~~~
read -rp 'Public age recipient: ' RECIPIENT
printf '%s\n' "$RECIPIENT" >/etc/restaurant/backup-recipients.txt
install -m 644 infrastructure/restaurant-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now restaurant-backup.timer
systemctl start restaurant-backup.service
systemctl list-timers restaurant-backup.timer
journalctl -u restaurant-backup.service -n 12
ls -lh /var/backups/restaurant/
~~~

Copy completed archives and checksums off-host daily to approved independent storage. Monitor timer failures, free space and backup age. Set retention with the owner before pruning verified copies. A backup on this server alone cannot recover a lost server. Test a restore on the recovery machine with PostgreSQL 17 tools, using a fresh, isolated database and never the live application.

~~~
set -euo pipefail
read -rp 'Archive path: ' ARCHIVE
test "$(sha256sum "$ARCHIVE" | cut -d' ' -f1)" = "$(cut -d' ' -f1 "$ARCHIVE.sha256")"
RESTORE=restaurant_check_$(date +%s)
createdb "$RESTORE"
age -d -i restaurant-recovery.key "$ARCHIVE" | pg_restore --no-owner --exit-on-error -d "$RESTORE"
psql "$RESTORE" -c 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL'
psql "$RESTORE" -c 'SELECT count(*) FROM "Restaurant"'
~~~

## 6. Updates and release decision

Before an update run systemctl start restaurant-backup.service, copy the archive off-host, verify restoration and save the previous source and image digests. Review existing slugs against the SQL constraint in 20261216090000_demo_readiness. Resolve reserved names with affected owners before migrating. Existing dishes default to unknown. Recheck after every update using step 3. If an update fails, block guest traffic, preserve the database and inspect service health. Roll back images only with compatible schema. Restore incompatible changes into a fresh volume and verify before cutover. Never run a reset or remove the database volume.

Complete [device acceptance](DEVICE_ACCEPTANCE.md) and obtain restaurant approval before any live use. Monitor failed backups, disk usage, memory, queue age and certificate expiry. Keep sample receipts enabled throughout this demonstration.
