#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/restaurant
out=/var/backups/restaurant
install -d -m 700 "$out"
name=$(date -u +%Y%m%dT%H%M%SZ)
file="$out/$name.dump.age"
test ! -e "$file"
docker compose --env-file /etc/restaurant/pilot.env -p restaurantpilot -f compose.release.yml exec -T db \
  pg_dump -U restaurant -d restaurant --no-owner -Fc | \
  age -R /etc/restaurant/backup-recipients.txt -o "$file.partial"
test -s "$file.partial"
mv --no-clobber "$file.partial" "$file"
sha256sum "$file" > "$file.sha256"
echo "Archive written to $file"
