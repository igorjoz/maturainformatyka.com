export type Answers = Record<string, string>;
export type Draft = {
  code?: { tool: 'python' | 'sql'; source: string };
  practice?: {
    answers: Answers;
    gradingSha256: string;
    lastCheck?: { signature: string; count: number; total: number; correct: boolean };
  };
};
export type RecordV1 = Draft & { version: 1; taskId: string; updatedAt: number; writer: string; basedOn?: number };
const prefix = 'matura:draft:v1:';
const storeName = 'drafts';
const hasData = (draft: Draft) => !!(draft.code || draft.practice);
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function valid(value: unknown, id: string): value is RecordV1 {
  const d = value as RecordV1 | null;
  if (d?.version !== 1 || d.taskId !== id || typeof d.writer !== 'string' || !Number.isSafeInteger(d.updatedAt)) return false;
  const { code, practice } = d;
  if (code !== undefined && (!code || !['python', 'sql'].includes(code.tool) ||
      typeof code.source !== 'string' || code.source.length > 20000)) return false;
  if (practice !== undefined) {
    if (!practice || !practice.answers || typeof practice.answers !== 'object' || Array.isArray(practice.answers) ||
        typeof practice.gradingSha256 !== 'string' ||
        !Object.values(practice.answers).every(x => typeof x === 'string' && x.length <= 1000)) return false;
    const c = practice.lastCheck;
    if (c && (typeof c.signature !== 'string' || typeof c.correct !== 'boolean' ||
        !Number.isInteger(c.count) || !Number.isInteger(c.total) || c.count < 0 || c.count > c.total)) return false;
  }
  return true;
}

let opening: Promise<IDBDatabase> | undefined;
function database() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('matura-task-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName, { keyPath: 'taskId' });
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('blocked'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = undefined; };
      resolve(db);
    };
  });
}

function buffer(id: string) {
  const raw = localStorage.getItem(prefix + id);
  if (!raw) return;
  try {
    const data = JSON.parse(raw);
    if (valid(data, id)) return data;
  } catch { /* Ignore damaged data. */ }
}

export function backup(record: RecordV1) {
  const old = buffer(record.taskId);
  if (old && (old.updatedAt > record.updatedAt ||
      (record.basedOn !== undefined && old.writer !== record.writer && old.updatedAt > record.basedOn))) return false;
  localStorage.setItem(prefix + record.taskId, JSON.stringify(record));
  return true;
}

function newest(id: string, stored: unknown) {
  const current = valid(stored, id) ? stored : undefined;
  try {
    const pending = buffer(id);
    // A closing tab cannot replace another tab's later, committed work.
    if (pending && (!current || pending.updatedAt > current.updatedAt) &&
        (pending.basedOn === undefined || pending.basedOn === (current?.updatedAt ?? 0) ||
          current?.writer === pending.writer)) return pending;
  } catch { /* IndexedDB may still be available. */ }
  return current;
}

// Compare and update within one read/write transaction, including across tabs.
export async function accessDraft(id: string, change?: (current?: RecordV1) => RecordV1 | undefined) {
  const db = await database().catch(() => undefined);
  if (!db) {
    const current = buffer(id);
    const record = change?.(current);
    if (record) {
      if (!hasData(record)) localStorage.removeItem(prefix + id);
      else if (!backup(record)) throw new Error('Concurrent update');
    }
    return record ?? current;
  }
  return new Promise<RecordV1 | undefined>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const request = store.get(id);
    let result: RecordV1 | undefined;
    request.onsuccess = () => {
      const current = newest(id, request.result);
      const next = change?.(current);
      result = next ?? current;
      if (result && (next || result !== request.result)) {
        if (hasData(result)) {
          delete result.basedOn;
          store.put(result);
        } else store.delete(id);
      }
    };
    tx.onabort = () => {
      try {
        if (result && backup(result)) { resolve(result); return; }
      } catch (error) { reject(error); return; }
      reject(tx.error);
    };
    tx.oncomplete = () => {
      try {
        const pending = buffer(id);
        if (result && pending && pending.updatedAt <= result.updatedAt) localStorage.removeItem(prefix + id);
      } catch { /* A committed database write is sufficient. */ }
      resolve(result);
    };
  });
}

export async function manageDrafts(clear = false) {
  const ids = new Set<string>();
  const db = await database().catch(() => undefined);
  if (db) await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, clear ? 'readwrite' : 'readonly');
    const store = tx.objectStore(storeName);
    if (clear) store.clear();
    else {
      const request = store.getAllKeys();
      request.onsuccess = () => request.result.forEach(key => ids.add(String(key)));
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const id = key.slice(prefix.length);
      if (clear) localStorage.removeItem(key);
      else {
        const pending = buffer(id);
        if (pending && !hasData(pending)) ids.delete(id);
        else ids.add(id);
      }
    }
  } catch (error) { if (!db) throw error; }
  return ids.size;
}
