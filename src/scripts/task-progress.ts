import { onPageLoad } from './page-lifecycle';
import { changeProgress, watchProgress } from './progress-storage';
import { done, recordAction, type Action, type Help, type Result } from './training-progress';

const helpNames = { hint1: 'podpowiedź 1', hint2: 'podpowiedź 2', grading: 'materiał CKE' };
function describe(help: Help[]) {
  return help.map(item => helpNames[item]).join(', ');
}
function mount(exercise: HTMLElement, signal: AbortSignal) {
  const id = exercise.dataset.taskId!;
  const source = exercise.closest<HTMLElement>('[data-training]')?.dataset.training ?? 'catalog';
  const panel = exercise.querySelector<HTMLFieldSetElement>('[data-training-assessment]')!;
  const summary = panel.querySelector<HTMLElement>('[data-progress-summary]')!;
  const help = panel.querySelector<HTMLElement>('[data-progress-help]')!;
  const warning = panel.querySelector<HTMLElement>('[data-progress-warning]')!;
  const more = panel.querySelector<HTMLButtonElement>('[data-manual-attempt]')!;
  const mark = (name: string) => panel.querySelector<HTMLInputElement>('[data-training-mark="' + name + '"]')!;
  const manual = mark('done'), review = mark('review'), independent = mark('independent');
  let editing = false;

  watchProgress(signal, (state, message) => {
    const task = state.tasks[id];
    const last = task?.last;
    const result = last?.result;
    editing = !!task?.editing;
    manual.checked = !!(last ? last.compared : task?.manual);
    review.checked = !!task?.review;
    independent.checked = !!last?.independent;
    independent.parentElement!.hidden = more.hidden = !last;
    const reasons = [task?.automatic && 'zgodność z kluczem', task?.manual && 'porównanie z CKE'].filter(Boolean);
    const latest = result ? (result.correct ? 'zgodna z kluczem' : 'niezgodna z kluczem') +
      ' (' + result.count + '/' + result.total + ')' : 'ręczna';
    summary.textContent = [
      'Liczba prób: ' + (task?.count ?? 0),
      last && 'Ostatnia próba: ' + latest,
      done(task) && 'Zaliczone: ' + reasons.join(' i '),
    ].filter(Boolean).join(' · ');
    help.textContent = [
      last?.help.length && 'Pomoc w ostatniej próbie: ' + describe(last.help),
      last?.gradingAfter && 'Po próbie otwarto ocenianie CKE',
      task?.pendingHelp.length && 'Pomoc w bieżącej pracy: ' + describe(task.pendingHelp),
    ].filter(Boolean).join(' · ');
    warning.textContent = message;
    panel.hidden = false;
  });

  function act(action: Action) {
    let earned = false;
    void changeProgress(state => {
      const wasDone = done(state.tasks[id]);
      const entry = recordAction(state, id, source, action);
      earned = !wasDone && done(state.tasks[id]);
      return entry;
    }).then(() => {
      if (earned && !signal.aborted) exercise.dispatchEvent(new Event('matura:earned', { bubbles: true }));
    });
  }
  for (const input of [manual, review, independent]) {
    input.addEventListener('change', () => act({
      type: input === manual ? 'done' : input === review ? 'review' : 'independent', checked: input.checked,
    }), { signal });
  }
  more.addEventListener('click', () => act({ type: 'manual' }), { signal });
  exercise.addEventListener('matura:practice-check', event => {
    const result = (event as CustomEvent<Result | null>).detail;
    if (result) act({ type: 'check', result });
  }, { signal });
  exercise.addEventListener('input', event => {
    if (!editing && event.target instanceof Element && event.target.closest('[data-practice-form]')) {
      editing = true;
      act({ type: 'edit' });
    }
  }, { signal });
  const step = exercise.closest('[data-training-step]') ?? exercise;
  for (const details of step.querySelectorAll<HTMLDetailsElement>('[data-hint], .task-grading')) {
    details.addEventListener('toggle', () => {
      if (details.open) act({ type: 'help', value: (details.dataset.hint as Help) ?? 'grading' });
    }, { signal });
  }
}

onPageLoad(signal => {
  document.querySelectorAll<HTMLElement>('[data-task-exercise]').forEach(exercise => mount(exercise, signal));
});
