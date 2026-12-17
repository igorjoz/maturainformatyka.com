import { accessDraft, backup, same, type Draft, type RecordV1 } from './draft-storage';

const sessions = new WeakMap<HTMLElement, ReturnType<typeof createSession>>();
export function taskDraft(element: HTMLElement, signal: AbortSignal) {
  const root = element.closest<HTMLElement>('[data-task-exercise]')!;
  let session = sessions.get(root);
  if (!session) {
    session = createSession(root, signal);
    sessions.set(root, session);
    signal.addEventListener('abort', () => sessions.delete(root), { once: true });
  }
  return session;
}

function createSession(root: HTMLElement, signal: AbortSignal) {
  const id = root.dataset.taskId!;
  const writer = crypto.getRandomValues(new Uint32Array(4)).join('-');
  const panel = root.querySelector<HTMLElement>('[data-draft-panel]')!;
  const status = panel.querySelector<HTMLElement>('[data-draft-status]')!;
  const notice = panel.querySelector<HTMLElement>('[data-draft-notice]')!;
  const conflict = panel.querySelector<HTMLElement>('[data-draft-conflict]')!;
  const remove = panel.querySelector<HTMLButtonElement>('[data-draft-delete]')!;
  const listeners = new Set<(data: Draft) => void>();
  let base: RecordV1 | undefined;
  let changes: Draft = {};
  let loaded = false;
  let failed = false;
  let saving = false;
  let timer: ReturnType<typeof setTimeout>;
  let remote: RecordV1 | undefined;
  const dirty = () => Object.keys(changes).length > 0;
  panel.hidden = false;

  function message(text: string, error = false) {
    if (status.textContent !== text) status.textContent = text;
    status.dataset.error = String(error);
    const current = { ...base, ...changes };
    remove.disabled = !current.code && !current.practice && !dirty();
  }
  function report(error: unknown) {
    failed = true;
    notice.hidden = true;
    message(error instanceof DOMException && error.name === 'QuotaExceededError'
      ? 'Brak miejsca na zapis. Pobierz kod lub usuń wcześniejsze szkice.'
      : 'Zapis jest niedostępny. Zmiany mogą zniknąć po opuszczeniu strony.', true);
  }
  function render() {
    if (signal.aborted) return;
    listeners.forEach(fn => fn({ ...base, ...changes }));
  }
  function record(current: RecordV1 | undefined, patch: Draft): RecordV1 {
    const { code, practice } = { ...current, ...patch };
    return { code, practice, writer, taskId: id, version: 1, updatedAt: Math.max(Date.now(), (current?.updatedAt ?? 0) + 1) };
  }
  function overlaps(current: Draft | undefined, patch: Draft) {
    return (['code', 'practice'] as const).some(key => key in patch &&
      !same(current?.[key], base?.[key]) && !same(current?.[key], patch[key]));
  }
  async function flush() {
    clearTimeout(timer);
    if (!loaded || saving || !dirty() || !conflict.hidden) return;
    saving = true;
    const patch = changes;
    try {
      const result = await accessDraft(id, current => {
        if (overlaps(current, patch)) {
          remote = current;
          conflict.hidden = false;
          message('To zadanie zostało zmienione w innej karcie.', true);
          return;
        }
        return record(current, patch);
      });
      if (!conflict.hidden) return;
      const previous = base;
      base = result;
      failed = false;
      for (const key of ['code', 'practice'] as const) {
        if (key in patch && same(changes[key], patch[key])) delete changes[key];
      }
      if ((!('code' in patch) && !same(previous?.code, base?.code)) ||
          (!('practice' in patch) && !same(previous?.practice, base?.practice))) render();
      if (!dirty()) {
        notice.hidden = !base?.practice && !base?.code;
        message(notice.hidden ? 'Usunięto szkic' : 'Zapisano na tym urządzeniu');
      }
    } catch (error) { report(error); }
    finally {
      saving = false;
      if (changes !== patch && dirty()) void flush();
    }
  }
  function update(patch: Draft, immediate = false) {
    changes = { ...changes, ...patch };
    if (!failed) notice.hidden = false;
    if (!failed && conflict.hidden) message('Zapisywanie…');
    clearTimeout(timer);
    if (immediate) void flush();
    else timer = setTimeout(flush, 400);
  }
  function leaving() {
    if (!dirty() || !conflict.hidden) return;
    try { if (loaded) backup({ ...record(base, changes), basedOn: base?.updatedAt ?? 0 }); } catch { /* Retry through IndexedDB. */ }
    void flush();
  }
  const ready = accessDraft(id).then(data => {
    base = data;
    if (data?.code || data?.practice) notice.hidden = false;
    if (!dirty()) message(data?.code || data?.practice ? 'Przywrócono zapisane rozwiązanie' : '');
  }).catch(report).finally(() => {
    loaded = true;
    render();
    if (dirty()) void flush();
  });
  remove.disabled = true;
  remove.addEventListener('click', () => {
    if (!confirm('Usunąć kod, odpowiedzi i wynik ze szkicu tego zadania? Historia prób i oznaczenia pozostaną bez zmian.')) return;
    update({ code: undefined, practice: undefined }, true);
    render();
  }, { signal });
  conflict.querySelector('[data-draft-use]')!.addEventListener('click', () => {
    base = remote;
    changes = {};
    failed = false;
    conflict.hidden = true;
    render();
    message('Wczytano wersję z innej karty');
  }, { signal });
  conflict.querySelector('[data-draft-keep]')!.addEventListener('click', () => {
    base = remote;
    conflict.hidden = true;
    render();
    void flush();
  }, { signal });
  root.addEventListener('focusout', () => void flush(), { signal });
  root.addEventListener('draft:flush', () => void flush(), { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); }, { signal });
  window.addEventListener('pagehide', leaving, { signal });
  // Let the browser handle navigation and its unload prompt when a swap would lose work.
  document.addEventListener('astro:before-preparation', event => {
    if (dirty() && (failed || !conflict.hidden)) event.preventDefault();
    else void flush();
  }, { signal });
  window.addEventListener('beforeunload', event => {
    leaving();
    if (dirty() && (failed || !conflict.hidden)) event.preventDefault();
  }, { signal });
  signal.addEventListener('abort', leaving, { once: true });
  return {
    ready, update,
    subscribe(fn: (data: Draft) => void) {
      listeners.add(fn);
      if (loaded) fn({ ...base, ...changes });
    },
  };
}
