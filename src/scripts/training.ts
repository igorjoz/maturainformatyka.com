import { onPageLoad } from './page-lifecycle';
import { mountTrainingEditor } from './training-editor';
import { doneCount, exerciseIds, isExerciseId, isStepId, progressKey, readProgress, type Mark, type StepId, type TrainingProgress } from './training-progress';

export interface TrainingEvent {
  id: string;
  action: 'start' | 'check' | 'complete';
  task: number | null;
}

function renderTrainingCards() {
  const cards = document.querySelectorAll<HTMLElement>('[data-training-card]');
  for (const card of cards) {
    try {
      const progress = readProgress(progressKey(card.dataset.trainingCard!));
      const count = doneCount(progress);
      if (progress.step === 'przyklad' && !count && !exerciseIds.some(id => progress.tasks[id].review)) continue;
      const link = card.querySelector<HTMLAnchorElement>('[data-training-card-link]')!;
      const complete = count === exerciseIds.length;
      const text = complete ? 'Ukończono' : 'Wznów';
      link.textContent = text;
      link.setAttribute('aria-label', `${text} · ${card.querySelector('h2')!.textContent}`);
      const step = complete ? 'podsumowanie' : progress.step;
      link.setAttribute('href', `${link.pathname}#${step}`);
    } catch {
      // The starting links still work when browser storage is unavailable.
    }
  }
}

function mountTraining(root: HTMLElement, signal: AbortSignal) {
  const slug = root.dataset.training!;
  const key = progressKey(slug);
  const pathname = location.pathname;
  const steps = [...root.querySelectorAll<HTMLElement>('[data-training-step]')];
  const planLinks = [...root.querySelectorAll<HTMLAnchorElement>('.training-plan [data-training-go]')];
  const notice = root.querySelector<HTMLElement>('[data-training-storage]')!;
  const count = root.querySelector<HTMLElement>('[data-training-count]')!;
  const editors = steps.map(step => {
    const editor = step.querySelector<HTMLElement>('[data-training-editor]');
    return editor ? mountTrainingEditor(editor, signal) : undefined;
  });
  let storageAvailable = true;
  let progress = loadProgress();
  const requested = location.hash.slice(1);
  const initialStep = isStepId(requested) ? requested : progress.step;
  let currentStep: StepId | undefined;
  let started = false;
  let completed = false;

  function storageFailed() {
    storageAvailable = false;
    notice.hidden = false;
  }

  function loadProgress() {
    try { return readProgress(key); }
    catch {
      storageFailed();
      return {
        step: 'przyklad',
        tasks: {
          'zadanie-1': { done: false, review: false },
          'zadanie-2': { done: false, review: false },
        },
      } satisfies TrainingProgress;
    }
  }

  function updateProgress(update: (state: TrainingProgress) => void) {
    if (storageAvailable) {
      try { progress = readProgress(key); }
      catch { storageFailed(); }
    }
    update(progress);
    if (storageAvailable) {
      try { localStorage.setItem(key, JSON.stringify(progress)); }
      catch { storageFailed(); }
    }
    renderMarks();
  }

  function send(action: TrainingEvent['action'], step: string) {
    const index = exerciseIds.findIndex(id => id === step);
    return !root.dispatchEvent(new CustomEvent<TrainingEvent>('matura:training', {
      bubbles: true,
      cancelable: true,
      detail: { id: slug, action, task: index === -1 ? null : index + 1 },
    }));
  }

  function start(step: string) {
    if (started) return;
    started = send('start', step);
  }

  function renderMarks() {
    count.textContent = `Sprawdzone zadania: ${doneCount(progress)} z ${exerciseIds.length}`;
    for (const id of exerciseIds) {
      const state = progress.tasks[id];
      const step = steps.find(section => section.id === id)!;
      const assessment = step.querySelector<HTMLFieldSetElement>('[data-training-assessment]')!;
      for (const marker of assessment.querySelectorAll<HTMLInputElement>('[data-training-mark]')) {
        marker.checked = state[marker.dataset.trainingMark as Mark];
      }
      assessment.hidden = false;
      const status = root.querySelector<HTMLElement>(`[data-training-summary="${id}"]`)!;
      status.textContent = [state.done ? 'Sprawdzone' : 'Do zrobienia', state.review ? 'Do powtórki' : ''].filter(Boolean).join(' · ');
      status.hidden = false;
    }
  }

  function showStep(id: StepId, moveFocus: boolean) {
    currentStep = id;
    for (const [index, section] of steps.entries()) {
      if (!section.hidden && section.id !== id) section.querySelector('[data-task-exercise]')?.dispatchEvent(new Event('draft:flush'));
      section.hidden = section.id !== id;
      if (section.hidden) editors[index]?.cancel();
      else editors[index]?.show();
    }
    for (const link of planLinks) {
      if (link.dataset.trainingGo === id) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    }
    if (moveFocus) {
      const step = steps.find(section => section.id === id)!;
      step.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
      step.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function restoreStep() {
    if (location.pathname !== pathname) return;
    const hash = location.hash.slice(1);
    const step = isStepId(hash) ? hash : initialStep;
    if (step === currentStep) return;
    updateProgress(state => { state.step = step; });
    showStep(step, true);
  }

  root.addEventListener('click', event => {
    if (!(event.target instanceof Element) || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest<HTMLElement>('[data-training-go]');
    const step = link?.dataset.trainingGo ?? '';
    if (isStepId(step)) {
      event.preventDefault();
      start(step);
      const hash = `#${step}`;
      if (location.hash !== hash) history.pushState(history.state, '', hash);
      updateProgress(state => { state.step = step; });
      showStep(step, true);
    } else if (event.target.closest('summary, [data-editor-run]')) {
      start(currentStep!);
    }
  }, { signal });

  root.addEventListener('change', event => {
    if (!(event.target instanceof HTMLInputElement)) return;
    const mark = event.target.dataset.trainingMark;
    const id = event.target.closest<HTMLElement>('[data-training-step]')?.id;
    if ((mark !== 'done' && mark !== 'review') || !id || !isExerciseId(id)) return;
    const checked = event.target.checked;
    start(id);
    updateProgress(state => { state.tasks[id][mark] = checked; });
    if (mark === 'done' && checked && !completed && doneCount(progress) === exerciseIds.length) {
      completed = send('complete', id);
    }
  }, { signal });

  root.addEventListener('matura:practice-check', event => {
    if (!(event.target instanceof HTMLElement)) return;
    const id = event.target.closest<HTMLElement>('[data-training-step]')?.id;
    if (!id || !isExerciseId(id)) return;
    start(id);
    send('check', id);
  }, { signal });

  window.addEventListener('popstate', restoreStep, { signal });
  window.addEventListener('hashchange', restoreStep, { signal });
  window.addEventListener('storage', event => {
    if (storageAvailable && (event.key === key || event.key === null)) {
      progress = loadProgress();
      renderMarks();
    }
  }, { signal });

  count.hidden = false;
  if (isStepId(requested)) updateProgress(state => { state.step = requested; });
  else renderMarks();
  showStep(initialStep, isStepId(requested));
}

onPageLoad(signal => {
  renderTrainingCards();
  const training = document.querySelector<HTMLElement>('[data-training]');
  if (training) mountTraining(training, signal);
});
