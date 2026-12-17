import { onPageLoad } from './page-lifecycle';
import { emptyProgress, registry, done, type Progress, type Snapshot } from './training-progress';
import { alternativeProgress, discardAlternative, watchProgress, replaceProgress, readSnapshot, StaleProgress } from './progress-storage';
import { decode, encode, maxBytes } from './progress-backup';

onPageLoad(signal => {
  const panel = document.querySelector<HTMLElement>('[data-progress-tools]');
  if (!panel) return;
  const { counts, paths } = JSON.parse(panel.querySelector('[data-progress-catalog]')!.textContent!);
  const preview = panel.querySelector<HTMLElement>('[data-progress-preview]')!;
  const message = panel.querySelector<HTMLElement>('[data-progress-message]')!;
  const file = panel.querySelector<HTMLInputElement>('[data-progress-import]')!;
  const button = (action: string) => panel.querySelector<HTMLButtonElement>('[data-progress-' + action + ']')!;
  const confirm = button('confirm');
  let current: Progress;
  let pending: { snapshot: Snapshot; revision: number; clear: boolean } | undefined;
  let selection = 0;

  function totals(p: Progress) {
    const tasks = Object.values(p.tasks);
    return {
      'Zadania': tasks.length, 'Zaliczone': tasks.filter(done).length, 'Próby': p.attemptCount,
      'Do powtórki': tasks.filter(t => t.review).length,
      'Treningi z zapisem kroku': Object.keys(p.trainings).length,
      'Samooceny inne niż „Do nauki”': Object.values(p.guide2027.skills).filter(s => s !== 'learn').length,
      'Zaznaczone na checkliście': Object.values(p.guide2027.checks).filter(Boolean).length,
      'Ścieżka': paths[p.guide2027.path] ?? 'Brak',
    };
  }
  watchProgress(signal, (state, warning) => {
    current = state;
    panel.hidden = false;
    panel.querySelector<HTMLElement>('[data-progress-alternative]')!.hidden = !alternativeProgress();
    panel.querySelector('[data-progress-warning]')!.textContent = warning;
    panel.querySelector('[data-progress-totals]')!.textContent =
      'Zapisane zadania: ' + Object.keys(state.tasks).length + ' · Próby: ' + state.attemptCount;
  });

  function hide() {
    selection++;
    file.value = '';
    preview.hidden = true;
    pending = undefined;
    message.textContent = '';
  }
  function show(snapshot: Snapshot, clear: boolean) {
    pending = { snapshot, clear, revision: current.revision };
    const title = preview.querySelector('h3')!;
    title.textContent = clear ? 'Usunąć cały postęp?' : 'Zastąpić cały postęp danymi z pliku?';
    confirm.textContent = clear ? 'Potwierdzam usunięcie postępu' : 'Zastąp mój postęp';
    const rows = preview.querySelector('tbody')!;
    rows.replaceChildren();
    const before = totals(current), after = totals(snapshot.state);
    for (const key of Object.keys(before) as (keyof typeof before)[]) {
      const row = rows.insertRow();
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = key;
      row.append(label);
      row.insertCell().textContent = String(before[key]);
      row.insertCell().textContent = String(after[key]);
    }
    preview.hidden = false;
    title.focus();
  }
  async function download(backup?: Snapshot) {
    try {
      const blob = new Blob([encode(backup ?? await readSnapshot())], { type: 'application/json' });
      if (blob.size > maxBytes) {
        message.textContent = 'Kopia przekracza obsługiwany rozmiar 20 MB. Nie usuwaj danych.';
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = (backup ? 'matura-postep-awaryjny-' : 'matura-postep-') + new Date().toLocaleDateString('sv-SE') + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    } catch { message.textContent = 'Nie udało się odczytać całego postępu. Sprawdź pamięć przeglądarki.'; }
  }
  button('export').addEventListener('click', () => void download(), { signal });
  button('recover').addEventListener('click', () => void download(alternativeProgress()), { signal });
  button('discard').addEventListener('click', async () => {
    const backup = alternativeProgress();
    if (!backup) return;
    const count = Object.keys(backup.state.tasks).length;
    if (!window.confirm(`Usunąć tylko zapis awaryjny wraz z przewodnikiem i krokami treningów? Zadania: ${count}. Próby: ${backup.attempts.length}. Główny postęp i szkice pozostaną bez zmian.`)) return;
    try { await discardAlternative(backup); }
    catch { message.textContent = 'Zapis awaryjny zmienił się lub jest niedostępny. Odśwież stronę.'; }
  }, { signal });
  button('clear').addEventListener('click', () => {
    hide();
    show({ state: emptyProgress(), attempts: [] }, true);
  }, { signal });
  button('cancel').addEventListener('click', () => {
    const target = pending?.clear ? button('clear') : file;
    hide();
    target.focus();
  }, { signal });
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    hide();
    if (!selected) return;
    const token = selection;
    try {
      if (selected.size > maxBytes) throw new Error('Plik przekracza limit 20 MB.');
      const text = await selected.text();
      if (signal.aborted || selection !== token) return;
      show(decode(text, registry(), counts), false);
    } catch (error) {
      if (selection === token) message.textContent = (error instanceof Error ? error.message : 'Błąd odczytu pliku.') + ' Postęp pozostał bez zmian.';
    }
  }, { signal });
  confirm.addEventListener('click', async () => {
    if (!pending) return;
    const { snapshot, revision, clear } = pending;
    const lock = [file, confirm, button('clear'), button('cancel')];
    lock.forEach(el => el.disabled = true);
    try {
      await replaceProgress(snapshot, revision);
      hide();
      message.textContent = clear ? 'Usunięto cały postęp.' : 'Przywrócono postęp z kopii.';
    } catch (error) {
      if (error instanceof StaleProgress) {
        await readSnapshot();
        show(snapshot, clear);
        message.textContent = 'Postęp zmienił się w innej karcie. Sprawdź aktualne dane i potwierdź ponownie.';
      } else message.textContent = 'Zapis się nie udał. Zachowano wcześniejszy postęp. Sprawdź dostępne miejsce.';
    } finally { lock.forEach(el => el.disabled = false); }
  }, { signal });
});
