#!/bin/sh
# DIM's nightly backup: snapshot → check → copy to another disk → copy off
# this machine.
#
# Usage: bin/backup-nightly.sh
#
# Run by deploy/dim-backup.timer (docs/backup.md, "Every night,
# automatically"), from cron, or by hand. Each step runs only if the one
# before worked, so a backup that fails its check is never copied off the
# machine. Exits non-zero on any failure; systemd records it
# (systemctl status dim-backup), and /health shows backups going stale.
#
# Settings: .env, as for every tool (the store, BACKUP_DIR). The copy off
# the machine reads ~/.config/dim/backup.env (DIM_BACKUP_ENV to move it),
# which is not in git:
#   RESTIC_REPOSITORY=sftp:you@otherbox:/srv/restic/dim
#   RESTIC_PASSWORD_FILE=/home/you/.config/dim/restic-password
# Without RESTIC_REPOSITORY that step is skipped, and the log says so. So is
# the copy to another disk (bin/backup-copy.sh) without:
#   BACKUP_COPY_DIR=/backup/dim
#   BACKUP_COPY_KEEP=60
# NODE: the node binary, when it isn't on PATH (systemd, nvm).
# DIM_DOCKER=1: the app runs in Docker (its indexes are in the app-data
# volume, not ./data), so each step runs in a throwaway app container
# (docker compose run), and the backups are on the host in
# BACKUP_HOST_DIR (default ./backups), as docker-compose.yml mounts them.

set -eu
cd "$(dirname "$0")/.."

SETTINGS="${DIM_BACKUP_ENV:-$HOME/.config/dim/backup.env}"
if [ -f "$SETTINGS" ]; then
  set -a
  . "$SETTINGS"
  set +a
fi
NODE="${NODE:-node}"
if [ -n "${DIM_DOCKER:-}" ]; then
  dim () { docker compose run --rm -T app node "$@"; }
else
  dim () { "$NODE" "$@"; }
fi

echo "== snapshot"
dim bin/backup.js
echo "== check"
dim bin/restore.js latest --check

if [ -n "${DIM_DOCKER:-}" ]; then
  BACKUPS="$(realpath "${BACKUP_HOST_DIR:-./backups}")"
else
  BACKUPS="$("$NODE" bin/restore.js --where)"
fi

# A missing drive must not cost the off-machine copy: carry on, fail at the end.
STATUS=0
if [ -n "${BACKUP_COPY_DIR:-}" ]; then
  echo "== copy to another disk: $BACKUPS → $BACKUP_COPY_DIR"
  bin/backup-copy.sh "$BACKUPS" "$BACKUP_COPY_DIR" || STATUS=1
else
  echo "== copy to another disk: skipped, no BACKUP_COPY_DIR in $SETTINGS"
fi

if [ -z "${RESTIC_REPOSITORY:-}" ]; then
  echo "== off-machine copy: skipped, no RESTIC_REPOSITORY in $SETTINGS"
  exit "$STATUS"
fi
echo "== off-machine copy: $BACKUPS → $RESTIC_REPOSITORY"
restic backup --tag dim "$BACKUPS"
restic forget --tag dim --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
echo "== done"
exit "$STATUS"
