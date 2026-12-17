export const stepIds = ['przyklad', 'zadanie-1', 'zadanie-2', 'podsumowanie'] as const;
export type StepId = typeof stepIds[number];
export const exerciseIds = ['zadanie-1', 'zadanie-2'] as const;
export const isStepId = (value: string): value is StepId => stepIds.some(id => id === value);

export type Status = 'learn' | 'review' | 'done';
export type Help = 'hint1' | 'hint2' | 'grading';
export type Result = { correct: boolean; count: number; total: number };
export type Attempt = {
  id: number;
  taskId: string;
  time: number;
  source: string;
  result: Result | null;
  compared: boolean;
  independent: boolean;
  help: Help[];
  gradingAfter: boolean;
};
export type TaskProgress = {
  automatic: boolean;
  manual: boolean;
  review: boolean;
  updatedAt: number;
  pendingHelp: Help[];
  editing: boolean;
  count: number;
  last: Attempt | null;
};
export const emptyGuide = () => ({
  skills: {} as Record<string, Status>, checks: {} as Record<string, boolean>, path: '',
});
export type Progress = {
  version: 2;
  revision: number;
  migrated: boolean;
  tasks: Record<string, TaskProgress>;
  trainings: Record<string, StepId>;
  guide2027: ReturnType<typeof emptyGuide>;
  attemptCount: number;
};
export type Snapshot = { state: Progress; attempts: Attempt[] };
export const emptyProgress = (): Progress => ({
  version: 2, revision: 0, migrated: false, tasks: {}, trainings: {}, guide2027: emptyGuide(), attemptCount: 0,
});
export const done = (task?: TaskProgress) => !!(task?.automatic || task?.manual);
export function taskFor(state: Progress, id: string): TaskProgress {
  return state.tasks[id] ??= {
    automatic: false, manual: false, review: false, updatedAt: 0, pendingHelp: [], editing: false, count: 0, last: null,
  };
}

export type Action =
  | { type: 'check'; result: Result }
  | { type: 'help'; value: Help }
  | { type: 'edit' | 'manual' }
  | { type: 'done' | 'review' | 'independent'; checked: boolean };

// Return only a changed history entry. The summary and this entry commit together.
export function recordAction(state: Progress, id: string, source: string, action: Action): Attempt | undefined {
  const task = taskFor(state, id);
  task.updatedAt = Date.now();
  const last = task.last;
  switch (action.type) {
    case 'edit':
      task.editing = true;
      return;
    case 'review':
      task.review = action.checked;
      return;
    case 'help':
      if (action.value === 'grading' && last && !task.editing) {
        last.gradingAfter = true;
        return last;
      }
      if (!task.pendingHelp.includes(action.value)) task.pendingHelp.push(action.value);
      return;
    case 'independent':
      if (!last) return;
      last.independent = action.checked;
      return last;
    case 'done':
      task.manual = action.checked;
      if (last) {
        last.compared = action.checked;
        return last;
      }
      if (!action.checked) return;
      break;
    case 'manual':
      task.manual = true;
      break;
    case 'check':
      task.automatic ||= action.result.correct;
      break;
  }
  task.count++;
  task.editing = false;
  task.last = {
    id: ++state.attemptCount, time: task.updatedAt, taskId: id, source,
    result: action.type === 'check' ? action.result : null, compared: action.type !== 'check',
    independent: false, help: task.pendingHelp, gradingAfter: false,
  };
  task.pendingHelp = [];
  return task.last;
}

export type Registry = { skills: string[]; checks: string[]; paths: string[]; trainings: Record<string, string[]> };
export function registry(): Registry {
  return JSON.parse(document.querySelector('[data-progress-registry]')!.textContent!);
}

// Frozen v1 order. Never derive old step identities from the current training order.
const legacy: Record<string, string[]> = {
  'sql-rekordy-bez-pary': ['informatyka-2026-maj-formula-2023-rozszerzona-8-2', 'informatyka-2024-maj-formula-2023-rozszerzona-8-4'],
  'arkusz-zestawienia-miesieczne': ['informatyka-2026-maj-formula-2023-rozszerzona-7-1', 'informatyka-2023-maj-formula-2023-rozszerzona-6-1'],
  'python-nwd-z-pliku': ['informatyka-2022-marzec-pokazowa-formula-2023-rozszerzona-3-4', 'informatyka-2025-maj-formula-2023-rozszerzona-3-1'],
};
export function migrate(state: Progress, storage: Storage, ids: Registry) {
  const copied = new Map<string, string>();
  function read(key: string) {
    const raw = storage.getItem(key);
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        copied.set(key, raw);
        return data;
      }
    } catch { /* Leave unreadable records untouched. */ }
  }
  const key = 'matura:2027:study:v1';
  const guide = read(key);
  if (guide?.version === 1) {
    // Keep an incomplete v1 record for recovery but salvage each valid field.
    for (const part of ['skills', 'checks']) {
      if (!guide[part] || typeof guide[part] !== 'object' || Array.isArray(guide[part])) copied.delete(key);
    }
    for (const [id, status] of Object.entries(guide.skills ?? {})) {
      if (ids.skills.includes(id) && (status === 'learn' || status === 'review' || status === 'done')) {
        state.guide2027.skills[id] ??= status;
      } else copied.delete(key);
    }
    for (const [id, checked] of Object.entries(guide.checks ?? {})) {
      if (ids.checks.includes(id) && typeof checked === 'boolean') state.guide2027.checks[id] ??= checked;
      else copied.delete(key);
    }
    if (ids.paths.includes(guide.path)) state.guide2027.path ||= guide.path;
    else if (guide.path !== '') copied.delete(key);
  } else copied.delete(key);
  for (const [slug, tasks] of Object.entries(legacy)) {
    const key = 'matura:training:v1:' + slug;
    const saved = read(key);
    if (!saved) continue;
    if (isStepId(saved.step)) state.trainings[slug] ??= saved.step;
    else copied.delete(key);
    exerciseIds.forEach((step, index) => {
      const marks = saved.tasks?.[step];
      if (typeof marks?.done !== 'boolean' || typeof marks?.review !== 'boolean') copied.delete(key);
      if (marks?.done !== true && marks?.review !== true) return;
      const task = taskFor(state, tasks[index]);
      task.manual ||= marks.done === true;
      task.review ||= marks.review === true;
    });
  }
  state.migrated = true;
  return copied;
}
