#!/bin/sh
# DIM's nightly backup: snapshot → check → copy off this machine.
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
# Without RESTIC_REPOSITORY that step is skipped, and the log says so.
# NODE: the node binary, when it isn't on PATH (systemd, nvm).

set -eu
cd "$(dirname "$0")/.."

SETTINGS="${DIM_BACKUP_ENV:-$HOME/.config/dim/backup.env}"
if [ -f "$SETTINGS" ]; then
  set -a
  . "$SETTINGS"
  set +a
fi
NODE="${NODE:-node}"

echo "== snapshot"
"$NODE" bin/backup.js
echo "== check"
"$NODE" bin/restore.js latest --check

if [ -z "${RESTIC_REPOSITORY:-}" ]; then
  echo "== off-machine copy: skipped, no RESTIC_REPOSITORY in $SETTINGS"
  exit 0
fi
BACKUPS="$("$NODE" bin/restore.js --where)"
echo "== off-machine copy: $BACKUPS → $RESTIC_REPOSITORY"
restic backup --tag dim "$BACKUPS"
restic forget --tag dim --keep-daily 14 --keep-weekly 8 --keep-monthly 12 --prune
echo "== done"
