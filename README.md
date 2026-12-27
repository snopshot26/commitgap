# CommitGap

**Reproduce a PostgreSQL poller skipping row 41 because row 42 committed first.**

Session A inserts 41 and leaves its transaction open. Session B inserts 42 and commits. A poller sees 42 and saves it as its checkpoint. When A finally commits, the next query asks for `id > 42`. Row 41 is visible now, but the query skips it.

[Open the interactive replay](https://snopshot26.github.io/commitgap/) · [Inspect the recorded JSON](examples/report.json)

[![Replay the two PostgreSQL sessions and see which IDs the reader delivers](assets/commitgap.gif)](https://snopshot26.github.io/commitgap/)

Choose **Memory**, **Keep running** and **Commit**. Each selection opens at the last step. Click **Replay** to start from the first event, or use the left arrow to step back. Switch to **Restart** and watch the second poll again. The checkpoint survives, but the reader forgets to revisit 41. Select any cell in **Compare all runs** to inspect another case.

The browser replays recorded PostgreSQL runs offline. It never connects to a database.

## What the second poll reveals

Three readers, two restart settings and two transaction outcomes produce **12 runs**. In **3 of 12**, ID 41 was missing after two polls. The table shows delivery order across both polls.

| Reader | Commit, keep running | Commit, restart | Rollback, either setting |
| --- | --- | --- | --- |
| Cursor | 42 | 42 | 42 |
| Memory | 42, 41 | 42 | 42 |
| Ledger | 42, 41 | 42, 41 | 42 |

After a rollback, 42 alone is correct. A gap in the sequence can mean either a pending transaction or a rolled-back insert. Ledger records receipts in PostgreSQL and returns only newly claimed IDs. This experiment ends after two polls. It cannot establish permanent loss or exactly-once delivery to an external system.

## Run it locally

Use Node.js 22 or newer, npm and PostgreSQL server binaries. Run as a non-root user on a Unix-like system. Add the server directory containing `initdb` and `pg_ctl` to `PATH`. These commands assume you’re in the repository root and `pg_config` points to your server installation.

```sh
export PATH="$(pg_config --bindir):$PATH"
npm ci
npm run lab -- --out report.local.html
npm run lab -- --out report.local.json
```

Open `report.local.html` directly. Each `lab` command runs a fresh experiment. The CLI refuses to overwrite existing reports. Omit `--out` for JSON on stdout (`npm run --silent lab`). Use `npm run lab -- --help` for options.

By default the lab starts a temporary cluster on a private Unix socket. Alternatively, set `COMMITGAP_URL` to a **disposable test database** with permission to create schemas. Each case creates a fresh schema and drops it with `CASCADE` during cleanup. Interruptions or cleanup failures can leave schemas, a server process or temporary files behind. Check for a running server before removing any data directory.

## Test your own reader

Start with [the example adapter](examples/reader.mjs). Run only trusted modules. They execute with your account’s privileges.

```sh
npm run lab -- --adapter ./examples/reader.mjs --check
```

Export `async function createReader({client, strategy})` returning an object whose async `poll()` returns an array of safe integer IDs. The connected `pg` client targets a schema with `events(id)`, `receipts(id)` and `checkpoint(singleton, last_id)` initialized to `(true, 40)`. The strategy is `custom`. The adapter runs alone across all four cases.

For a queue that removes rows on read, run `npm run lab -- --adapter ./examples/dequeue.mjs --check`. The [dequeue adapter](examples/dequeue.mjs) returns IDs claimed by `DELETE … RETURNING`. CommitGap compares these against the IDs committed by the two producers. An empty queue alone cannot tell you whether a consumer delivered anything.

For CI, `--check` exits 1 on missing, duplicate or unexpected IDs. The built-in matrix intentionally triggers this. Execution errors exit 2.

## How to verify the replay

[The lab](src/lab.mjs) coordinates two database sessions with a [reader process](src/worker.mjs) that it kills and replaces on restart. Each step waits for the previous operation to finish. Reader initialization and each poll have a 15-second timeout.

`npm test` reproduces the saved report against PostgreSQL and checks adapter restarts, ID comparisons and HTML escaping. [CI](.github/workflows/check.yml) also runs `npm run build` to regenerate [the standalone replay](docs/index.html) from the saved JSON and checks for drift.
