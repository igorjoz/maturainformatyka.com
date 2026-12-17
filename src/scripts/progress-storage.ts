import { emptyProgress, migrate, registry, type Attempt, type Progress, type Snapshot } from './training-progress';

const key = 'matura:progress:v2';
type Change = (state: Progress) => Attempt | void;
type Operation = { change?: Change; replace?: Snapshot; expected?: number; history?: boolean };
export class StaleProgress extends Error {}
type Listener = (state: Progress, warning: string) => void;
const listeners = new Set<Listener>();
let channel: BroadcastChannel | undefined;
let current: Progress | undefined;
let warning = '';
let alternative: Snapshot | undefined;
let invalidFallback = false;
export const alternativeProgress = () => alternative;
export function discardAlternative(expected: Snapshot) {
  const storage = local();
  if (!storage || !alternative || JSON.stringify(fallback(storage)) !== JSON.stringify(expected)) throw new StaleProgress();
  storage.removeItem(key);
  alternative = undefined;
  channel?.postMessage('cleared');
  return execute({});
}
let memory: Snapshot | undefined;
let opening: Promise<IDBDatabase | undefined> | undefined;
let queue: Promise<unknown> = Promise.resolve();

function database() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('matura-progress', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('progress');
      request.result.createObjectStore('attempts', { keyPath: 'id' });
    };
    request.onerror = request.onblocked = () => reject(new Error('IndexedDB unavailable'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
  }).catch(() => undefined);
}

function local() {
  try { localStorage.getItem(key); return localStorage; }
  catch { return undefined; }
}
function fallback(storage?: Storage): Snapshot | undefined {
  const raw = storage?.getItem(key);
  if (!raw) return;
  const data = JSON.parse(raw);
  const state = data?.state;
  if (state?.version !== 2 || !Number.isSafeInteger(state.revision) || !state.guide2027?.skills ||
      !state.guide2027.checks || !state.trainings || !state.tasks || !Array.isArray(data.attempts) ||
      data.attempts.length !== state.attemptCount) throw new Error('Invalid fallback');
  return data;
}

function apply(snapshot: Snapshot, op: Operation) {
  const { state } = snapshot;
  if (op.expected !== undefined && state.revision !== op.expected) throw new StaleProgress();
  if (op.replace) {
    const revision = state.revision;
    Object.assign(snapshot, structuredClone(op.replace));
    snapshot.state.revision = revision + 1;
    snapshot.state.migrated = true;
  } else if (op.change) {
    const attempt = op.change(state);
    state.revision++;
    return attempt;
  }
}
function removeCopied(storage: Storage | undefined, copied: Map<string, string>) {
  try {
    for (const [k,v] of copied) if (storage?.getItem(k) === v) storage.removeItem(k);
  } catch { /* The committed migration flag prevents replay. */ }
}

function transact(db: IDBDatabase, storage: Storage | undefined, op: Operation, ids: ReturnType<typeof registry>) {
  return new Promise<Snapshot>((resolve, reject) => {
    const tx = db.transaction(['progress', 'attempts'], 'readwrite');
    const summaries = tx.objectStore('progress');
    const history = tx.objectStore('attempts');
    const request = summaries.get('current');
    let result: Snapshot;
    let error: unknown;
    let copied = new Map<string, string>();
    tx.onabort = () => reject(error ?? tx.error);
    tx.oncomplete = () => { removeCopied(storage, copied); resolve(result); };
    request.onsuccess = () => {
      try {
        const saved: Progress | undefined = request.result;
        if (saved && saved.version !== 2) throw new Error('Unsupported version');
        let pending: Snapshot | undefined;
        invalidFallback = false;
        try { pending = fallback(storage); }
        catch { invalidFallback = true; }
        // A branch written without access to IndexedDB has no common revision with
        // an existing database. Keep both until the learner selects a copy.
        alternative = undefined;
        if (pending && saved && saved.revision > 0) {
          alternative = pending;
          pending = undefined;
        }
        result = pending ?? { state: saved ?? emptyProgress(), attempts: [] };
        if (pending) copied.set(key, storage!.getItem(key)!);
        const migrating = !result.state.migrated && !!storage;
        if (migrating) {
          for (const [k,v] of migrate(result.state, storage!, ids)) copied.set(k,v);
          if (copied.size) result.state.revision++;
        }
        const attempt = apply(result, op);
        if (op.replace || pending) {
          history.clear();
          for (const item of result.attempts) history.put(item);
        }
        if (attempt) history.put(attempt);
        if (migrating || pending || op.change || op.replace) summaries.put(result.state, 'current');
        if (op.history) {
          const all = history.getAll();
          all.onsuccess = () => { result.attempts = all.result; };
        }
      } catch (reason) {
        error = reason;
        tx.abort();
      }
    };
  });
}

function updateSnapshot(snapshot: Snapshot, op: Operation) {
  const attempt = apply(snapshot, op);
  if (attempt) snapshot.attempts[attempt.id - 1] = attempt;
  return snapshot;
}

function inLocalStorage(storage: Storage, op: Operation, ids: ReturnType<typeof registry>) {
  const snapshot = fallback(storage) ?? { state: emptyProgress(), attempts: [] };
  const migrated = snapshot.state.migrated;
  const copied = migrated ? new Map() : migrate(snapshot.state, storage, ids);
  if (copied.size) snapshot.state.revision++;
  updateSnapshot(snapshot, op);
  if (copied.size || op.change || op.replace) {
    const raw = JSON.stringify(snapshot);
    storage.setItem(key, raw);
    if (storage.getItem(key) !== raw) throw new StaleProgress();
    removeCopied(storage, copied);
  }
  return snapshot;
}

async function localTransaction(storage: Storage, op: Operation, ids: ReturnType<typeof registry>) {
  const write = () => inLocalStorage(storage, op, ids);
  if (!navigator.locks || (!op.change && !op.replace)) return write();

  // A full navigation may discard a queued Web Locks callback. Flush the last
  // edit synchronously on departure and avoid replay when restored from BFCache.
  let saved: Snapshot | undefined;
  const commit = () => saved ??= write();
  function leaving() {
    try { commit(); } catch { /* Leave the last successful snapshot intact. */ }
  }
  window.addEventListener('pagehide', leaving, { once: true });
  try { return await navigator.locks.request(key, commit); }
  finally { window.removeEventListener('pagehide', leaving); }
}

async function run(op: Operation, ids: ReturnType<typeof registry>) {
  const storage = local();
  const db = await database();
  let snapshot: Snapshot;
  try {
    if (memory) {
      if (op.replace || op.history) throw new Error('Storage unavailable');
      snapshot = updateSnapshot(memory, op);
    } else if (db) {
      snapshot = await transact(db, storage, op, ids);
      warning = '';
      if (invalidFallback) warning = 'Nie udało się odczytać zapisu awaryjnego. Korzystasz z głównej bazy postępu.';
      else if (alternative) warning = 'Znaleziono osobny zapis awaryjny. Możesz go pobrać w sekcji „Twój postęp” w polityce prywatności.';
      else if (!storage) warning = 'Zapis jest niedostępny w localStorage. Postęp zapisuje się w IndexedDB, ale nie można odczytać starszych danych.';
    } else if (storage) {
      warning = 'Postęp zapisuje się awaryjnie w localStorage. Wcześniejszy zapis w IndexedDB może być niedostępny.';
      snapshot = await localTransaction(storage, op, ids);
    } else throw new Error('Storage unavailable');
  } catch (error) {
    if (error instanceof StaleProgress || op.replace || op.history || op.expected !== undefined) throw error;
    // Keep unsaved changes for this document. Never export an incomplete history.
    warning = 'Zapis jest niedostępny. Zmiany mogą zniknąć po opuszczeniu strony. Sprawdź miejsce i ustawienia pamięci przeglądarki.';
    memory ??= { state: structuredClone(current ?? emptyProgress()), attempts: [] };
    snapshot = updateSnapshot(memory, op);
  }
  current = snapshot.state;
  for (const listener of listeners) listener(current, warning);
  if (!memory && (op.change || op.replace)) channel?.postMessage(current.revision);
  return snapshot;
}

function execute(op: Operation) {
  const ids = registry();
  const result = queue.then(() => run(op, ids));
  queue = result.catch(() => undefined);
  return result;
}

export const changeProgress = (change: Change, expected?: number) => execute({ change, expected });
export const readSnapshot = () => execute({ history: true });
export const replaceProgress = (replace: Snapshot, expected: number) => execute({ replace, expected });

export function watchProgress(signal: AbortSignal, listener: Listener) {
  if (!listeners.size) {
    const refresh = () => { if (listeners.size) void execute({}); };
    try {
      channel = new BroadcastChannel(key);
      channel.onmessage = refresh;
    } catch { /* Refresh on focus also works without BroadcastChannel. */ }
    window.addEventListener('focus', refresh, { signal });
    window.addEventListener('pageshow', refresh, { signal });
    window.addEventListener('storage', e => { if (e.key === key || e.key === null) refresh(); }, { signal });
    void execute({});
  } else if (current) listener(current, warning);
  listeners.add(listener);
  signal.addEventListener('abort', () => {
    listeners.delete(listener);
    if (!listeners.size) {
      channel?.close();
      channel = undefined;
      current = undefined;
    }
  }, { once: true });
}
