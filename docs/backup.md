# Backup and restore

The store holds work that exists nowhere else: the wiki, tasks, outlines as
edited, notes, links, tags, news subscriptions, blog posts and the change
log. Three layers keep it safe:

1. **A snapshot** on this machine, every night: `bin/backup.js`, run by
   `bin/backup-nightly.sh` from a systemd timer (below).
2. **A check** of that snapshot, every night: `bin/restore.js latest --check`.
3. **A copy somewhere else**, encrypted: restic (or rsync).

The first two guard against mistakes (a bad import, a deleted page). Only
the third survives a dead disk or a lost laptop. You need all three.

## What a backup holds

`data/backups/<time>/`:

| File | What | Why |
|---|---|---|
| `store.trig.gz` | every named graph, as TriG | the data itself; readable by any RDF tool, no DIM needed |
| `data/dim.index`, `data/related.index` (+ `.json`), `data/related.state.json` | the vector indexes | can be rebuilt, but embedding everything again takes hours on a CPU |
| `cache/` (with `--with-cache`) | enrichment and retrieval caches | saves refetching and re-summarising pages |
| `manifest.json` | when it was made, what's in it, the store file's checksum | restore and check refuse a file that doesn't match |

What it doesn't hold: `.env`. That file has the store password and
`DIM_WRITE_TOKEN`, and shouldn't sit beside the data. Keep a copy in a
password manager. `data/workflowy.md` is in git.

## Making backups

```sh
node bin/backup.js                  # → data/backups/<time>/, keeps the newest 14
node bin/backup.js --keep 30
node bin/backup.js --with-cache
BACKUP_DIR=/mnt/backups/dim node bin/backup.js
```

With Docker, backups go to `./backups` on the host (`BACKUP_HOST_DIR`). The
directory must be writable by the container's user:

```sh
mkdir -p backups && sudo chown 1001:1001 backups
docker compose run --rm app node bin/backup.js
```

## Checking them

```sh
node bin/restore.js --list              # every backup, its age and size
node bin/restore.js latest --check      # checksum, parse, triples per graph beside the live store
```

`--check` changes nothing. It reads the store file and prints each graph's
triple count next to the live store's; differences show since when the store
has moved on (or what a backup is missing). Straight after a backup every
line should match. It exits non-zero when the backup is unreadable, so a
nightly chain stops there rather than copying a bad backup off the machine.

`/health` shows how old the newest backup is (`backups.status` is `stale`
after 48 hours, `BACKUP_STALE_HOURS`). It doesn't make the app "degraded";
that would make Docker restart a healthy app over a missed backup.

## Restoring

Every restore first saves the current state as a `…-pre-restore` backup, so
a restore can itself be undone. Restart the server afterwards: it caches in
memory. `latest` means the newest regular backup, never a pre-restore copy.

**One facet, leaving the rest as it is.** You broke the wiki on Tuesday; put
back Monday's wiki without losing Tuesday's tasks:

```sh
node bin/restore.js latest --check                   # see what differs
node bin/restore.js latest --graph wiki              # shows what it would replace
node bin/restore.js latest --graph wiki --yes
```

A name matches every graph ending in it (`news` is both `graph:facet/news`,
your subscriptions, and `graph:source/news`, the items); a full IRI matches
just that graph. Repeat `--graph` for several. The vector indexes are left
alone (the next related sync picks up any changed text).

**Everything.** The whole store is replaced, and the vector indexes too:

```sh
node bin/restore.js 20260927-031700Z             # shows what it would replace
node bin/restore.js 20260927-031700Z --yes
node bin/restore.js 20260927-031700Z --yes --store-only    # leave the indexes
node bin/restore.js 20260927-031700Z --yes --with-cache
```

## Every night, automatically

`bin/backup-nightly.sh` runs the layers in turn: the snapshot, its
check, the copy to another disk (below), then the copy off this machine (restic, below; skipped, and the log
says so, until `~/.config/dim/backup.env` names a repository). Each step
runs only if the one before worked, so a backup that fails its check is
never copied. It exits non-zero on any failure.

A systemd timer runs it at about 03:17. If the machine was off then, it
runs soon after the next start (cron would just skip that night). Edit
`User`, `WorkingDirectory`, `ExecStart` and the `node` path in
`deploy/dim-backup.service` first, as for `deploy/dim.service`; the user
must be in the `docker` group.

```sh
sudo cp deploy/dim-backup.service deploy/dim-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dim-backup.timer
sudo systemctl start dim-backup          # one now, to see it work
systemctl list-timers dim-backup         # when the next one runs
journalctl -u dim-backup                 # what each run said
```

It starts Fuseki if it isn't up. Watch `/health` too: it says when
backups have stopped.

Without systemd, the same from cron (`crontab -e`; misses nights the
machine is off):

```
17 3 * * *  NODE=/path/to/node /path/to/dim/bin/backup-nightly.sh >> /path/to/dim/data/backups/backup.log 2>&1
```

With the app in Docker instead (its indexes are in the `app-data` volume,
not `./data`), use `deploy/dim-backup-docker.service`: the same script with
`DIM_DOCKER=1`, so the snapshot and the check run in a throwaway app
container (`docker compose run --rm app …`) and the backups land in
`./backups` on the host (`BACKUP_HOST_DIR`), which restic then copies. The
container's user (uid 1001, `APP_UID`) must be able to write there. The
unit runs as root, as only root can use Docker unless your user is in the
`docker` group.

```sh
sudo chown 1001:1001 backups
sudo cp deploy/dim-backup-docker.service /etc/systemd/system/dim-backup.service
sudo cp deploy/dim-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dim-backup.timer
sudo systemctl start dim-backup
journalctl -u dim-backup
```

## To another disk

In `~/.config/dim/backup.env`, with a folder that exists on an external drive:

```sh
BACKUP_COPY_DIR=/backup/dim
BACKUP_COPY_KEEP=60
```

```sh
mkdir -m 700 /backup/dim
bin/backup-copy.sh backups /backup/dim      # one now; the nightly run does it from here on
node bin/restore.js /backup/dim/<time> --check
```

Each night, after the check, `bin/backup-copy.sh` copies the backups there, compares
the newest byte for byte, and keeps the newest 60. If the drive isn't mounted the
folder isn't there, and the night's run fails and says so. The copy isn't encrypted,
and a drive in the same room doesn't survive a fire or a theft: restic does both.

**Backups never go in git.** `backups/` and `data/backups/` are ignored: they hold the
whole store.

## Off this machine: restic

[restic](https://restic.net) encrypts, deduplicates (nightly dumps are
mostly the same, so they cost little) and keeps history, to another machine
over SFTP, a USB disk, or cloud storage (Backblaze B2, S3, …). This is
personal data, so encryption matters.

Once:

```sh
sudo apt install restic
export RESTIC_REPOSITORY=sftp:you@otherbox:/srv/restic/dim   # or b2:bucket:dim, /media/usb/restic-dim, …
export RESTIC_PASSWORD_FILE=~/.config/dim/restic-password    # keep this password in your password manager too
restic init
```

Tell the nightly backup where to copy to, in `~/.config/dim/backup.env`
(not in git; `chmod 600` it):

```sh
RESTIC_REPOSITORY=sftp:you@otherbox:/srv/restic/dim
RESTIC_PASSWORD_FILE=/home/you/.config/dim/restic-password
```

Getting it back on a new machine:

```sh
restic snapshots --tag dim
restic restore latest --tag dim --target /tmp/dim-restore
node bin/restore.js /tmp/dim-restore/path/to/dim/data/backups/<time> --yes
```

Plainer, if restic is too much: `rsync -a data/backups/ otherbox:dim-backups/`
(or `rclone sync` to cloud storage). Neither encrypts nor keeps history
beyond the 14 backups, so point them only at storage you trust.

## Restore drill

Rehearse once, and again after upgrades:

1. `node bin/backup.js`, then `node bin/restore.js latest --check`: every line matches.
2. Break something:
   `curl -s -u admin:$SPARQL_PASSWORD localhost:3031/dim/update --data-urlencode 'update=DROP GRAPH <graph:facet/wiki>'`.
3. `node bin/restore.js latest --check` shows the wiki missing.
4. `node bin/restore.js latest --graph wiki --yes`; check again: every line matches.
5. Once in a while, the whole thing from the off-machine copy, onto a spare
   store.

(Rehearsed 2026-09-27 on a 16-graph, 146k-triple store: deleted wiki
titles came back while a task added after the backup stayed; the check
showed both differences beforehand. A whole-store restore of 17 graphs,
2026-09-26, took about 11 s.)
