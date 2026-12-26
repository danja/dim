#!/bin/sh
# Copy the backups to another disk, e.g. an external drive, and keep the
# newest BACKUP_COPY_KEEP there (default 60). Run by bin/backup-nightly.sh.
#
# Usage: bin/backup-copy.sh <backups folder> <folder on the other disk>
#
# The target must exist already: when the drive isn't mounted it doesn't, and
# this stops, rather than filling the disk underneath. Make it once, private:
#   mkdir -m 700 /backup/dim
# Not encrypted: whoever has the drive can read it.

set -eu
FROM="$1"
TO="$2"
KEEP="${BACKUP_COPY_KEEP:-60}"
case "$KEEP" in ''|*[!0-9]*|0) echo "BACKUP_COPY_KEEP must be a number above 0" >&2; exit 1 ;; esac
if [ ! -d "$TO" ]; then
  echo "No $TO: is the drive connected and mounted? Nothing copied." >&2
  exit 1
fi

# Only finished backups, named by time: 20261212-182931Z
STAMP='[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9][0-9][0-9]Z'
COPIED=0
for DIR in "$FROM"/$STAMP; do
  [ -f "$DIR/manifest.json" ] || continue
  rsync -a "$DIR" "$TO/"
  COPIED=$((COPIED + 1))
done
[ "$COPIED" -gt 0 ] || { echo "No backups in $FROM" >&2; exit 1; }

# The newest one byte for byte, not just by size and date.
NEWEST="$(cd "$FROM" && ls -d $STAMP | tail -n 1)"
diff -r "$FROM/$NEWEST" "$TO/$NEWEST"

(cd "$TO" && ls -d $STAMP | sort -r | tail -n "+$((KEEP + 1))" | while read -r OLD; do rm -r -- "./$OLD"; done)
echo "$(cd "$TO" && ls -d $STAMP | wc -l) backups in $TO, the newest $NEWEST"
