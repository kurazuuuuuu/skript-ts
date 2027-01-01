# Cloudflare

Part of the [supported subset](../reference.md), and an
[addon](addons.md): import it from `skript-ts/addons/cloudflare`.

## Cloudflare: D1 queries

`cfD1Query(id, handle, sql, store?, opts?)` runs one SQL statement on a
D1 database (**engine-only**). It returns at once; the outcome arrives
as a `cfResponse` event, read through `cfId()`, `cfOk()` and `cfError()`.

The handle resolves from `SKRIPTTS_CF_<H>_ACCOUNT_ID`,
`SKRIPTTS_CF_<H>_D1_DATABASE_ID` and `SKRIPTTS_CF_<H>_TOKEN`, in the same
way as for R2 below.

The literal parts of `sql` are your own SQL. Every expression in a
`fmt(...)` becomes a `?` parameter, as in `dbExecute`, so a value is never
read as SQL. Text, numbers and booleans are sent as they are. Anything
else, such as a player or a location, is sent as the text that the script
shows for it. To find a player again after a change of name, store
`uuidOf(player())` instead of `player()`.

`store` receives the rows as `<var>::<column>::<row>`, counted from 1, and
the number of rows in the variable itself. For a statement without a
result it is the number of changed rows.

## Cloudflare: R2 objects (CF-3)

The R2 client extends the CF-1 common base (handles, the async
completion discipline, the `cfResponse` event, and the fixed
error vocabulary) with S3-compatible object operations. All of
it is **engine-only**: every kind below is registered in
`ENGINE_ONLY_KINDS`, so a script using any of them builds IR
only and Skript-mode deployment skips it.

Handles resolve from environment variables, exactly as in CF-1
(the handle is uppercased, non `[A-Z0-9]` characters fold to
`_`): for handle `H`, `SKRIPTTS_CF_<H>_ACCOUNT_ID`,
`SKRIPTTS_CF_<H>_R2_ACCESS_KEY_ID` and
`SKRIPTTS_CF_<H>_R2_SECRET_ACCESS_KEY`. The handle named
`default` additionally falls back to the unprefixed
`SKRIPTTS_CF_ACCOUNT_ID` / `SKRIPTTS_CF_R2_ACCESS_KEY_ID` /
`SKRIPTTS_CF_R2_SECRET_ACCESS_KEY`. A handle that cannot be
fully resolved completes with error kind `policy`, naming the
missing variables in the server log (values are never logged).
Scripts name a handle, a bucket and a key — never a URL or a
credential. The destination is fixed to
`https://<accountId>.r2.cloudflarestorage.com` with
virtual-host-style addressing (`<bucket>.<host>/<key>`).

`SKRIPTTS_CF_<H>_R2_ENDPOINT`, when set, replaces the endpoint
for that handle and switches addressing to **path-style**
(`<endpoint>/<bucket>/<key>`); the plugin and the client both
log a loud warning, because the override exists for
verification stubs only.

Signing is AWS Signature V4 (region `auto`, service `s3`),
JDK-only. Operations are asynchronous: the statement returns
immediately and the outcome arrives as a `cfResponse` event
read through `cfId()`, `cfError()` and `cfOk()` (the CF-1
accessors). The completion restores the player whose context
started the operation (a join handler, a command executor) as
the event's player when they are still online, so a
`cfResponse` handler can use `player()` — CF-1's D1 path
created a playerless context, and carrying the originator
through is backward compatible because D1 scripts never read
`player()` there.

| TS builder                                             | Meaning                                                                                                                                                                                    |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cfR2Put(id, handle, bucket, key, path, opts?)`        | upload the server file at `path` to `bucket`/`key` (Class A)                                                                                                                               |
| `cfR2Get(id, handle, bucket, key, path, opts?)`        | download `bucket`/`key` to `path`, via a `.part-<seq>` file renamed into place (Class B)                                                                                                   |
| `cfR2Head(id, handle, bucket, key, opts?)`             | read the object's size; the completion carries it in `cfR2Size()` (Class B)                                                                                                                |
| `cfR2Delete(id, handle, bucket, key, opts?)`           | delete the object (Class A)                                                                                                                                                                |
| `cfR2List(id, handle, bucket, prefix?, store?, opts?)` | list keys under `prefix` (first page, at most 1000 keys); the store variable receives `<var>::1..<n>` key texts and the count as its own value, the database list convention (Class A)     |
| `cfR2Presign(id, handle, bucket, key, ttlSeconds)`     | sign a GET URL locally — no request is sent; the completion carries it in `cfSignedUrl()` (Class B, charged as the download proxy). A literal ttl is build-validated to 60..604800 seconds |
| `cfSignedUrl()`                                        | the presigned GET URL of a `cfR2Presign` completion; no value for other operations                                                                                                         |
| `cfR2Size()`                                           | the object size in bytes of a `cfR2Head` completion; no value otherwise                                                                                                                    |

`opts` accepts `{ timeoutSeconds }` with the CF-1 / HTTP range
(1..120, default 15). File paths are relative to the engine
data folder root (`plugins/skript-ts/`); absolute paths and
`..` escapes complete with error kind `policy` and nothing is
read or written.

Error mapping (onto the CF-1 vocabulary `policy | network |
timeout | size | io | busy | auth | notfound | quota | api`):
S3 `401`/`403`, `SignatureDoesNotMatch`, `AccessDenied`,
`InvalidAccessKeyId`, `AuthFailure` → `auth`; `404`,
`NoSuchKey`, `NoSuchBucket` → `notfound`; `429`, `SlowDown`,
`TooManyRequests` → `quota`; anything else → `api`. Transport
failures follow the phase-26 discipline (`timeout`, `network`,
`io`, `size` for an over-8 MiB non-download body, `busy` past 8
concurrent operations).

**The quota breakwater (mandatory).** R2 bills overages, so
every operation is counted _before dispatch_ in a persistent
monthly counter, `plugins/skript-ts/cf-r2-usage.json`
(`{"month": "YYYY-MM", "classA": n, "classB": n}`, UTC month,
reset when the month changes, written via temp file + rename
under a lock). Put / Delete / List are Class A; Get / Head /
presign issuance are Class B. The limits come from
`plugins/skript-ts/config.json`:
`"cloudflare": { "r2MonthlyClassALimit": 100000,
"r2MonthlyClassBLimit": 1000000 }` — 10% of the R2 free tier
(1M / 10M operations a month). An operation that would exceed
its class limit is never sent: it completes with error kind
`quota` and a SEVERE log line.

`examples/behavior/packdist.behavior.ts` verifies the client
against a local S3 stub (signatures unverified there); the
real-account connection is verified separately by the
coordinator, never by the behavior suite.

## Cloudflare: integration sample and free-tier audit (CF-4)

CF-1/CF-2 (D1) and CF-3 (R2) are separate clients over one
common base. `examples/cfjournal.ts` is the sample that joins
them into one practical flow — a join journal with
resource-pack distribution:

- On join it creates its D1 table if needed
  (`pack_events (id, player, kind)`), journals the join as a
  bound-parameter insert, and uploads the deployed
  `packs/example.zip` to R2 under a second handle
  (`journal`), exactly like the RP-3 reference flow.
- The put's completion presigns the pack; the presign's
  completion offers it with `sendResourcePack`. Each client
  answer comes back through `onResourcePackStatus`, and a
  `successfully_loaded` answer is journaled as a second event
  kind.
- `/cfjstats` reads both counts back out of D1 and broadcasts
  them (`cfjournal joins N`, `cfjournal pack loads N`).
- Error completions are deliberately silent (a journal must
  not spam chat when the infrastructure is down);
  `examples/cloudflare.ts` remains the diagnostic counterpart
  that reports every error kind.

`examples/behavior/cfjournal.behavior.ts` verifies the whole
flow with both stubs up at once (the cloudflare suite's D1
stub design plus the packdist suite's S3 stub): the join is
journaled with the player name proven bound, the offered
pack's SHA-1 matches the manifest, the three status
transitions are observed, and the stats command reads back
exactly the two journaled events. Like the other CF suites it
is environment-gated and never touches a real account.

**Operation ids are a server-wide namespace.** A `cfResponse`
completion is delivered to _every_ loaded script's handler;
handlers tell completions apart by `cfId()` alone. Two
scripts that reuse one id therefore react to each other's
operations — found in this phase's verification, where the
sample's original `packup` id collided with the packdist
sample's: in the packdist suite (R2 stub up, journal stub
down) cfjournal's handler treated the packdist put's success
as its own and presigned a URL on the dead endpoint, and the
hijacked offer won the race to the test bot. The sample now
prefixes every id with `cfj-`; scripts that use Cloudflare
operations should namespace their ids the same way.

**Free-tier audit of the 2026-11-14 real-account
verification.** The RP-3/CF-3 verification ran against the
project's real Cloudflare account (Free plan, no payment
method). Every operation it performed, and its size against
the free tier:

| Operation                                        | Count                                                                                                       | Notes                                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R2 bucket create (REST)                          | 1                                                                                                           | dedicated bucket `skript-ts-packs`; the tsumu-press thumbnail bucket was not touched                                                                                                                                                                                        |
| R2 API token issue                               | 1                                                                                                           | Bucket Item Read/Write; the value is stored only in a mode-600 file beside the connector and is never logged or recorded                                                                                                                                                    |
| Credential probe (coordinator)                   | PUT 1 / GET 1 / DELETE 1                                                                                    | PUT 200, unauthenticated presigned GET 200 with a byte-identical body, DELETE 204; proved the S3 derivation (Access Key ID = token id, Secret = SHA-256 hex of the token value) before the engine run                                                                       |
| Engine real flow (`realpack`)                    | Put 1 (Class A), presign 1 (Class B), plus the earlier failed Put attempts that exposed the double-hash bug | join → upload → presigned URL → pack offer → SHA-1 matched both the build manifest and the offered hash → accepted / downloaded / successfully_loaded observed through the script; the engine's monthly counter afterwards read `{"month":"2026-11","classA":2,"classB":2}` |
| Cleanup of the test object                       | HEAD 1, DELETE 1                                                                                            | `example.zip` (1,529 bytes) confirmed present, then deleted; the bucket was left empty                                                                                                                                                                                      |
| D1 real flow (`reald1`, on a throwaway database) | create / insert (bound) / read back, plus three error probes                                                | malformed SQL → `api`, unconfigured handle → `policy`, wrong token → `auth`, all against the live endpoint; the verification table was dropped afterwards and its absence confirmed via REST; the tsumu-press database was not touched                                      |

Totals: a few dozen API calls overall and at most 1,529
bytes stored at any moment. Against the R2 free tier
(1,000,000 Class A and 10,000,000 Class B operations per
month, 10 GB of storage) and the D1 free plan, the whole
verification sits within rounding error of zero, and no
billable usage was incurred. Two standing rules fall out of
the audit and stay in force: scripts use the dedicated
`skript-ts-packs` bucket (never the tsumu-press resources),
and the monthly-counter breakwater described in the CF-3
section remains mandatory for script-side R2 use, because
R2 alone can overage-bill. Placing the R2 key pair into a
resident server's environment is the operator's job; scripts
and IR never carry credentials.

The audit also records why the real-account run matters: the
engine's first R2 Put implementation double-hashed the
payload digest and failed with `XAmzContentSHA256Mismatch`
(HTTP 400) on every Put. The S3 stub does not verify
signatures, so stub verification could not see it; only the
real endpoint surfaced it. Fixed in 6ba056b and re-verified
end to end.
