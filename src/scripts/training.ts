import { onPageLoad } from './page-lifecycle';
import { mountTrainingEditor } from './training-editor';
import { done, exerciseIds, isStepId, registry, type StepId, type Progress } from './training-progress';
import { watchProgress, changeProgress } from './progress-storage';

export interface TrainingEvent {
  id: string;
  action: 'start' | 'check' | 'complete';
  task: number | null;
}

function mountCards(signal: AbortSignal) {
  const cards = document.querySelectorAll<HTMLElement>('[data-training-card]');
  if (!cards.length) return;
  const ids = registry().trainings;
  watchProgress(signal, (state, warning) => {
    const notice = document.querySelector<HTMLElement>('[data-training-storage]')!;
    notice.hidden = !warning;
    notice.textContent = warning;
    for (const card of cards) {
      const slug = card.dataset.trainingCard!;
      const tasks = ids[slug].map(id => state.tasks[id]);
      const link = card.querySelector<HTMLAnchorElement>('[data-training-card-link]')!;
      const complete = tasks.every(done);
      const started = tasks.some(Boolean) || !!state.trainings[slug];
      const text = complete ? 'Ukończono' : started ? 'Wznów' : 'Rozpocznij';
      link.textContent = text;
      link.setAttribute('aria-label', (started ? text + ' · ' : 'Rozpocznij trening: ') + card.querySelector('h2')!.textContent);
      const step = complete ? 'podsumowanie' : state.trainings[slug] ?? exerciseIds[tasks.findIndex(t => !done(t))];
      link.setAttribute('href', link.pathname + (started ? '#' + step : ''));
      const reviews = card.querySelector<HTMLElement>('[data-training-reviews]')!;
      const n = tasks.filter(task => task?.review).length;
      reviews.hidden = !n;
      reviews.querySelector('strong')!.textContent = 'Do powtórki: ' + n;
      for (const a of reviews.querySelectorAll<HTMLElement>('[data-review-task]')) {
        a.hidden = !state.tasks[a.dataset.reviewTask!]?.review;
      }
    }
  });
}

function mountTraining(root: HTMLElement, signal: AbortSignal) {
  const slug = root.dataset.training!;
  const ids = registry().trainings[slug];
  const pathname = location.pathname;
  const steps = [...root.querySelectorAll<HTMLElement>('[data-training-step]')];
  const planLinks = [...root.querySelectorAll<HTMLAnchorElement>('.training-plan [data-training-go]')];
  const notice = root.querySelector<HTMLElement>('[data-training-storage]')!;
  const count = root.querySelector<HTMLElement>('[data-training-count]')!;
  const editors = steps.map(step => {
    const editor = step.querySelector<HTMLElement>('[data-training-editor]');
    return editor ? mountTrainingEditor(editor, signal) : undefined;
  });
  const requested = location.hash.slice(1);
  let initialStep: StepId = isStepId(requested) ? requested : 'przyklad';
  let currentStep: StepId | undefined;
  let started = false;
  let completed = false;
  let allDone = false;

  function saveStep(step: StepId) {
    void changeProgress(state => { state.trainings[slug] = step; });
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

  function renderMarks(progress: Progress, warning: string) {
    const tasks = ids.map(id => progress.tasks[id]);
    allDone = tasks.every(done);
    count.textContent = `Sprawdzone zadania: ${tasks.filter(done).length} z ${tasks.length}`;
    notice.textContent = warning;
    notice.hidden = !warning;
    exerciseIds.forEach((id, i) => {
      const status = root.querySelector<HTMLElement>(`[data-training-summary="${id}"]`)!;
      status.textContent = [done(tasks[i]) ? 'Sprawdzone' : 'Do zrobienia', tasks[i]?.review ? 'Do powtórki' : ''].filter(Boolean).join(' · ');
      status.hidden = false;
    });
    if (!currentStep) {
      initialStep = progress.trainings[slug] ?? 'przyklad';
      showStep(initialStep, false);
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
    saveStep(step);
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
      saveStep(step);
      showStep(step, true);
    } else if (event.target.closest('summary, [data-editor-run]')) {
      start(currentStep!);
    }
  }, { signal });

  root.addEventListener('change', event => {
    if (event.target instanceof HTMLInputElement && event.target.dataset.trainingMark) start(currentStep!);
  }, { signal });
  root.addEventListener('matura:earned', event => {
    if (!(event.target instanceof HTMLElement)) return;
    const id = event.target.closest<HTMLElement>('[data-training-step]')?.id;
    if (id && allDone && !completed) completed = send('complete', id);
  }, { signal });

  root.addEventListener('matura:practice-check', event => {
    if (!(event.target instanceof HTMLElement)) return;
    const id = event.target.closest<HTMLElement>('[data-training-step]')?.id;
    if (!id) return;
    start(id);
    send('check', id);
  }, { signal });

  window.addEventListener('popstate', restoreStep, { signal });
  window.addEventListener('hashchange', restoreStep, { signal });
  count.hidden = false;
  watchProgress(signal, renderMarks);
  if (isStepId(requested)) {
    showStep(requested, true);
    saveStep(requested);
  }
}

onPageLoad(signal => {
  mountCards(signal);
  const training = document.querySelector<HTMLElement>('[data-training]');
  if (training) mountTraining(training, signal);
});
