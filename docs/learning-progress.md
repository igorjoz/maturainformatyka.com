# Local learning progress

The catalog task ID is the common key for a task page, its training steps and guide reviews. The guide's recommended examples remain curated separately in `study-skills.ts`. Add every new task to `src/data/task-skills.json` after reviewing the command and grading criteria. Include each directly exercised skill once. Building the guide checks coverage, unknown IDs, duplicate skills, existing recommendations and training assignments.

## How a task earns credit

- Every explicit submission with all fields present and correctly formatted creates an attempt, including repeated answers and incompatible variants. Only a consistent full match earns automatic credit. This describes the checked answers only. The method, code and other deliverables still require comparison with CKE criteria.
- “Mam sprawdzone” records a comparison on the latest attempt, creating a manual one if necessary. “Zapisz kolejną próbę ręczną” starts a separate history entry. Unchecking the comparison keeps the entry and any automatic credit.
- A later incorrect result leaves earlier credit intact. A training is complete when both task IDs have credit. The separate review flag stays active until the learner removes it. Guide totals count distinct flagged tasks, even when a task appears under multiple skills.
- Opening hints or grading material records help for the next check. Opening grading after a check and before a new edit records a later consultation. Independence is a learner declaration on the latest attempt. No action changes a skill rating except an explicit guide edit, reset or restore.
- Running code, restoring feedback and resetting a draft do not add attempts. Drafts have their [own storage and reset controls](task-drafts.md). The progress store works independently of analytics consent.

## Storage and migration

IndexedDB database `matura-progress` uses database version 1. Its `progress` store holds the version 2 state under `current`, including task summaries, last training steps, the 2027 guide, the migration flag and a monotonic revision. The `attempts` store holds entries keyed by sequential ID. Each change loads the latest state inside a read/write transaction and commits any affected entry together with the summary. Other tabs refresh through BroadcastChannel and on focus.

The first visit with access to localStorage reads `matura:2027:study:v1` and the three original `matura:training:v1:<slug>` records. Keep the v1 step mapping in `training-progress.ts` frozen when editing training content. Old checkmarks supply manual credit without synthesizing attempts or inferring dates. Imported legacy keys are removed only after commit and only if unchanged. The migration flag survives resets and restores. Unreadable records are left in place.

If IndexedDB cannot open, the browser uses `matura:progress:v2` in localStorage. Once IndexedDB returns, an empty database accepts that snapshot. A separate existing history is protected. The privacy page offers a separate download and removal action for the fallback copy. If persistence fails, an on-page warning identifies temporary changes. No partial in-memory history is exported.

## Portable backups

Use [Twój postęp](/polityka-prywatnosci/#postep) to download, replace or remove progress. The JSON file contains `format: "matura-postep"`, `version: 2`, a millisecond export timestamp, task flags, attempts, training steps and the 2027 guide. Each attempt includes a task ID, source (catalog or training slug), time, checked field counts and match status when applicable, comparison, help and independence metadata. The file excludes drafts, learner answers, code, consent, internal revisions and derived counts.

Files up to 20 MiB are validated entirely in the browser. The decoder verifies the schema, identifiers, relationships, field counts and sequential attempt IDs, then rebuilds derived summaries. The preview compares the current and incoming data. Replacement and deletion require confirmation against the displayed revision. Concurrent changes invalidate confirmation. Failed transactions keep the previous state. No automatic merging occurs.

Run `npm run check`, `npm run tasks:test`, `npm test` and `npm run test:dev` sequentially. Run `npm test -- tests/progress.spec.ts --browser=all` with Chromium, Firefox and WebKit installed for the progress suite.
