"""Build a disposable SQLite copy of the private hunt-data branch. Standard library only."""
import argparse
import csv
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile


def compact(record):
    return json.dumps(record, ensure_ascii=False, separators=(",", ":"))


def merge_run(previous, row):
    if previous is None:
        return row
    capture = row.get("source") == previous.get("source") == "Capture"

    def order(item):
        return (item.get("duration", 0) if capture else 0, item.get("date") or 0, compact(item))

    kept = max((row, previous), key=order).copy()
    for key in ("finished", "huntComplete", "palace"):
        if previous.get(key) or row.get(key):
            kept[key] = True
    return kept


def import_batch(db, path):
    body = path.read_bytes()
    if hashlib.sha256(body).hexdigest() != path.stem:
        raise ValueError(f"Checksum mismatch in {path}")
    lines = iter(body.decode("utf-8").splitlines())
    if json.loads(next(lines)) != {"format": "idletk-shared-hunts", "version": 1}:
        raise ValueError(f"Unknown archive format in {path}")
    for line in lines:
        kind, row = json.loads(line)
        if kind == "runs":
            previous = db.execute("SELECT data FROM runs WHERE id=?", (row["id"],)).fetchone()
            row = merge_run(json.loads(previous[0]) if previous else None, row)
            db.execute("INSERT OR REPLACE INTO runs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", (
                row["id"], row["hunt"], row["actor"], row.get("cave"), row.get("weapon"),
                row.get("duration"), row.get("damage"), row.get("source"), compact(row)))
        elif kind == "profiles":
            old = db.execute("SELECT data FROM profiles WHERE name=?", (row["name"],)).fetchone()
            merged = json.loads(old[0]) if old else {"name": row["name"], "fieldTimes": {}}
            for field in ("role", "portrait", "kit", "weapon"):
                stamp = (row.get("fieldTimes") or {}).get(field, 0)
                if row.get(field) and (stamp, row[field]) >= (merged["fieldTimes"].get(field, 0), merged.get(field, "")):
                    merged[field] = row[field]
                    merged["fieldTimes"][field] = stamp
            db.execute("INSERT OR REPLACE INTO profiles VALUES (?, ?)", (row["name"], compact(merged)))
        elif kind == "sharedSnapshots":
            db.execute("INSERT OR IGNORE INTO snapshots VALUES (?, ?, ?)", (row["id"], row["name"], compact(row)))
        else:
            raise ValueError(f"Unknown hunt record type in {path}")


def build(source, destination):
    if not ((source / "observations").is_dir() or (source / "batches").is_dir()):
        raise ValueError("Select the hunt-data checkout containing observations/ or batches/")
    handle, temporary = tempfile.mkstemp(prefix=".hunt-export-", dir=destination.parent)
    os.close(handle)
    try:
        with closing(sqlite3.connect(temporary)) as db, db:
            db.executescript("""
                CREATE TABLE runs(id TEXT PRIMARY KEY, hunt TEXT, actor TEXT, cave TEXT, weapon TEXT,
                    duration_ms REAL, damage REAL, source TEXT, data TEXT NOT NULL);
                CREATE INDEX runs_by_hunt ON runs(hunt);
                CREATE VIEW hunt_timing AS
                WITH segments AS (
                    SELECT hunt, duration_ms, source, data,
                           ROW_NUMBER() OVER (PARTITION BY hunt, COALESCE(
                               NULLIF(json_extract(data, '$.segment'), ''),
                               CASE WHEN source = 'Capture' THEN substr(id, 1, length(id)-length(actor)-1)
                                    ELSE hunt END)
                               ORDER BY duration_ms DESC, id DESC) AS copy,
                           json_extract(data, '$.room') AS room
                    FROM runs
                ), measured AS (
                    SELECT hunt, duration_ms,
                           CASE WHEN duration_ms = 0 THEN 0
                                WHEN json_type(data, '$.sentryMs') IS NOT NULL THEN
                                    CASE WHEN json_type(data, '$.sentryMs') IN ('integer','real')
                                              AND json_extract(data, '$.sentryMs') BETWEEN 0 AND duration_ms
                                         THEN json_extract(data, '$.sentryMs') END
                                WHEN source = 'Capture' AND instr(room, '|') > 1
                                     AND instr(substr(room, instr(room, '|')+1), '|') = 0
                                THEN CASE WHEN substr(room, -1) = '|' THEN 0 ELSE duration_ms END
                           END AS sentry_ms
                    FROM segments WHERE copy = 1
                ), totals AS (
                    SELECT hunt, SUM(duration_ms) AS duration_ms,
                           CASE WHEN COUNT(sentry_ms) = COUNT(*) THEN SUM(sentry_ms) END AS sentry_ms
                    FROM measured GROUP BY hunt
                )
                SELECT hunt, duration_ms, sentry_ms, 100.0*sentry_ms/NULLIF(duration_ms, 0) AS sentry_percent
                FROM totals;
                CREATE TABLE snapshots(id TEXT PRIMARY KEY, name TEXT, data TEXT NOT NULL);
                CREATE TABLE profiles(name TEXT PRIMARY KEY, data TEXT NOT NULL);
            """)
            for file in sorted((source / "batches").glob("*/*.ndjson")):
                import_batch(db, file)
            for file in sorted((source / "observations").glob("*.csv")):
                with file.open(encoding="utf-8-sig", newline="") as stream:
                    rows = csv.reader(stream)
                    header = next(rows)
                    quote = lambda name: '"' + name.replace('"', '""') + '"'
                    table = quote(file.stem.replace("-", "_"))
                    columns = ", ".join(quote(name) + " TEXT" for name in header)
                    db.execute(f"CREATE TABLE {table} ({columns})")
                    db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' for _ in header)})", rows)
            count, hunts = db.execute("SELECT COUNT(*), COUNT(DISTINCT hunt) FROM runs").fetchone()
        os.replace(temporary, destination)
        print(f"{hunts} hunt IDs, {count} actor-segment records written to {destination}")
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("hunt_data", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    build(args.hunt_data, args.output)
