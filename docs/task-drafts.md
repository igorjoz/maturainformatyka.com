# Local task drafts

The task page and the training step share a draft keyed by the catalog task ID. CodeMirror and the native textarea use the same editor state. The SQL and Python workers receive code only when the learner runs it. Drafts remain in the current browser profile and origin until removed or evicted. They are independent of analytics consent.

## Storage and recovery

- IndexedDB database `matura-task-drafts`, object store `drafts`, record format version 1. Code and practice answers are updated independently in a read/write transaction.
- A draft contains a tool and source, raw field values by ID, the grading checksum, the last check summary and a fingerprint of the checked answers. The fingerprint only detects edits. Restored feedback is recalculated from the current answer key. A changed grading checksum or incompatible fields invalidate feedback.
- Edits wait 400 ms before saving. Blur, checking answers, changing steps and leaving a page request an immediate save. A synchronous `localStorage` backup under `matura:draft:v1:<taskId>` covers pending changes on departure and acts as a fallback if IndexedDB is unavailable. Successful database commits remove the corresponding backup.
- Concurrent edits to the same part require choosing a version. If neither storage mechanism works, the current page remains usable and code can be downloaded. A browser crash before persistence or clearing browser data can still lose work.

## Reset behavior

“Od nowa” clears the answer fields and the draft’s last result. The [attempt history](learning-progress.md) survives all draft resets. “Przywróć kod początkowy” replaces only the code. “Usuń szkic” clears both for the task. The privacy page lists the number of drafts and clears all of them without modifying guide progress, training marks or consent. No solution is sent to analytics.

## Checks

Run `npm run check`, `npm test` and `npm run test:dev` sequentially. The draft tests exercise recovery, multiple tabs, downloads, reset and storage failures. The development suite verifies analytics with a test measurement ID.
