import { taskDraft } from './task-drafts';
import type { EditorReply, EditorRequest } from './training-runtime';
import type { mountCodeEditor } from './training-code-editor';

const executionTimeout = 10_000;
const loadTimeout = 45_000;
const unavailable = 'Edytor jest niedostępny. Pobierz pliki i rozwiąż zadanie we własnym programie.';

function resultTable(columns: string[], rows: string[][]) {
  const table = document.createElement('table');
  const caption = table.createCaption();
  caption.className = 'sr-only';
  caption.textContent = 'Wynik zapytania SQL';
  const heading = table.createTHead().insertRow();
  for (const name of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = name;
    heading.append(cell);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of row) line.insertCell().textContent = value;
  }
  return table;
}

export function mountTrainingEditor(editor: HTMLElement, signal: AbortSignal) {
  const canRun = 'Worker' in window && 'WebAssembly' in window;
  if (!canRun) {
    const notice = document.createElement('p');
    notice.textContent = unavailable;
    editor.after(notice);
  }

  const code = editor.querySelector<HTMLTextAreaElement>('[data-editor-code]')!;
  const run = editor.querySelector<HTMLButtonElement>('[data-editor-run]')!;
  const stop = editor.querySelector<HTMLButtonElement>('[data-editor-stop]')!;
  const status = editor.querySelector<HTMLElement>('[data-editor-status]')!;
  const output = editor.querySelector<HTMLElement>('[data-editor-output]')!;
  run.disabled = !canRun;
  const tool = editor.dataset.trainingEditor === 'sql' ? 'sql' : 'python';
  const files: EditorRequest['files'] = JSON.parse(editor.dataset.editorFiles ?? '[]');
  const dataset = editor.dataset.sqlDataset as EditorRequest['dataset'];
  let codeEditor: ReturnType<typeof mountCodeEditor> | undefined;
  let enhancementRequested = false;
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let running = false;

  const draft = taskDraft(editor, signal);
  const starter = code.value;
  const read = () => codeEditor?.read() ?? code.value;
  function edit(source: string) {
    code.value = source;
    draft.update({ code: source === starter ? undefined : { tool, source } });
  }
  function restore(source: string) {
    cancel();
    output.hidden = true;
    output.replaceChildren();
    status.textContent = '';
    code.value = source;
    codeEditor?.replace(source);
  }
  draft.subscribe(({ code: saved }) => {
    const source = saved?.tool === tool ? saved.source : starter;
    if (source !== read() || !saved) restore(source);
  });
  code.addEventListener('input', () => edit(code.value), { signal });
  editor.querySelector('[data-code-restore]')!.addEventListener('click', () => {
    if (!confirm('Przywrócić kod początkowy? Własne zmiany w kodzie zostaną usunięte.')) return;
    restore(starter);
    draft.update({ code: undefined }, true);
  }, { signal });
  editor.querySelector('[data-code-download]')!.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([read()], { type: 'text/plain;charset=utf-8' }));
    link.download = editor.closest<HTMLElement>('[data-task-exercise]')!.dataset.taskId + (tool === 'sql' ? '.sql' : '.py');
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, { signal });

  async function enhance() {
    await draft.ready;
    if (signal.aborted) return;
    const [{ mountCodeEditor }, language] = await Promise.all([
      import('./training-code-editor'),
      tool === 'sql'
        ? import('@codemirror/lang-sql').then(({ sql, SQLite }) => sql({ dialect: SQLite }))
        : import('@codemirror/lang-python').then(({ python }) => python()),
    ]);

    function mount() {
      if (!signal.aborted) codeEditor = mountCodeEditor(editor, code, language, signal, edit);
    }

    if (signal.aborted) return;
    if (document.activeElement === code) {
      code.addEventListener('blur', mount, { once: true, signal });
    } else {
      mount();
    }
  }

  function show() {
    if (enhancementRequested) return;
    enhancementRequested = true;
    void enhance().catch(() => {
      // The native field and runtime are still available if the editor bundle fails to load.
    });
  }

  function terminate() {
    worker?.terminate();
    worker = undefined;
  }

  function cancel() {
    terminate();
    if (running) finish('Przerwano uruchamianie.');
  }

  function finish(message: string, discardWorker = false) {
    clearTimeout(timer);
    if (discardWorker) terminate();
    running = false;
    run.disabled = false;
    stop.disabled = true;
    status.textContent = message;
  }

  function showResult(reply: EditorReply) {
    if (reply.type === 'running') {
      clearTimeout(timer);
      status.textContent = 'Trwa wykonywanie…';
      timer = setTimeout(() => finish('Przerwano wykonywanie po 10 sekundach.', true), executionTimeout);
      return;
    }
    if (reply.type === 'unavailable') {
      finish(unavailable, true);
      return;
    }
    if (reply.type === 'table') {
      output.hidden = false;
      output.append(resultTable(reply.columns, reply.rows));
      const message = reply.rows.length ? `Pobrane wiersze: ${reply.rows.length}.` : 'Zapytanie nie zwróciło wierszy.';
      finish(message + (reply.truncated ? ' Podgląd obejmuje do 100 wierszy i 20 kolumn.' : ''));
      return;
    }
    const pre = document.createElement('pre');
    pre.textContent = reply.type === 'text' ? reply.text : reply.message;
    if (pre.textContent) {
      output.hidden = false;
      output.append(pre);
    }
    if (reply.type === 'error') finish('Wystąpił błąd. Szczegóły są pod komunikatem.');
    else if (!reply.text) finish('Program nic nie wypisał. Użyj print(), żeby zobaczyć wynik.');
    else finish(reply.truncated ? 'Wydruk skrócono do 64 KB.' : 'Program zakończył działanie.');
  }

  editor.hidden = false;
  run.addEventListener('click', () => {
    if (running) return;
    output.hidden = true;
    output.replaceChildren();
    const source = codeEditor?.read() ?? code.value;
    if (!source.trim()) {
      status.textContent = tool === 'sql' ? 'Wpisz zapytanie SQL.' : 'Wpisz kod programu.';
      (codeEditor ?? code).focus();
      return;
    }

    running = true;
    run.disabled = true;
    stop.disabled = false;
    status.textContent = worker ? 'Przygotowanie danych…' : 'Ładowanie silnika i danych…';
    try {
      const current = worker ?? (tool === 'sql'
        ? new Worker(new URL('./training-sql.worker.ts', import.meta.url), { type: 'module' })
        : new Worker(new URL('./training-python.worker.ts', import.meta.url), { type: 'module' }));
      worker = current;
      current.onmessage = (event: MessageEvent<EditorReply>) => {
        if (worker === current) showResult(event.data);
      };
      current.onerror = () => { if (worker === current) finish(unavailable, true); };
      current.postMessage({ code: source, files, dataset } satisfies EditorRequest);
      timer = setTimeout(() => finish(unavailable, true), loadTimeout);
    } catch { finish(unavailable, true); }
  }, { signal });
  stop.addEventListener('click', cancel, { signal });
  signal.addEventListener('abort', () => {
    cancel();
    codeEditor?.destroy();
  }, { once: true });
  return { show, cancel };
}
