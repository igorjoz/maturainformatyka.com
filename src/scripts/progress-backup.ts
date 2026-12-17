import { emptyProgress, isStepId, taskFor, type Attempt, type Registry, type Snapshot } from './training-progress';

export const maxBytes = 20 * 1024 * 1024;
const format = 'matura-postep';
export function encode({ state, attempts }: Snapshot) {
  // Do not export the local revision, migration marker or derived summaries.
  const tasks = Object.entries(state.tasks).map(([id, t]) => ({
    id, manual: t.manual, review: t.review, updatedAt: t.updatedAt, editing: t.editing, pendingHelp: t.pendingHelp,
  }));
  return JSON.stringify({
    format, version: 2, exportedAt: Date.now(), tasks, attempts,
    trainings: state.trainings, guide2027: state.guide2027,
  });
}

function requireValid(value: unknown, reason: string): asserts value {
  if (!value) throw new Error(reason);
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function exact(value: unknown, keys: string): value is Record<string, unknown> {
  if (!object(value)) return false;
  const fields = keys.split(' ');
  return Object.keys(value).length === fields.length && fields.every(k => Object.hasOwn(value, k));
}
const time = (n: unknown) => Number.isSafeInteger(n) && Number(n) >= 0 && Number(n) <= 8640000000000000;
const help = (a: unknown) => Array.isArray(a) && a.length <= 3 && new Set(a).size === a.length &&
  a.every(x => ['hint1','hint2','grading'].includes(x));

export function decode(text: string, ids: Registry, fieldCounts: Record<string, number>): Snapshot {
  let data: unknown;
  try { data = JSON.parse(text); }
  catch { throw new Error('Plik nie jest poprawnym dokumentem JSON.'); }
  requireValid(object(data) && data.format === format, 'To nie jest kopia postępu maturainformatyka.com.');
  requireValid(data.version === 2, 'Nieobsługiwana wersja kopii postępu.');
  requireValid(exact(data, 'format version exportedAt tasks attempts trainings guide2027') && time(data.exportedAt)
    && Array.isArray(data.tasks) && Array.isArray(data.attempts) && object(data.trainings), 'Niekompletna lub uszkodzona kopia postępu.');
  const state = emptyProgress();
  const guide = data.guide2027;
  const invalidGuide = 'Nieprawidłowe dane przewodnika.';
  requireValid(exact(guide, 'skills checks path') && object(guide.skills) && object(guide.checks) &&
    typeof guide.path === 'string' && (!guide.path || ids.paths.includes(guide.path)), invalidGuide);
  state.guide2027.path = guide.path;
  for (const [id, status] of Object.entries(guide.skills)) {
    requireValid(ids.skills.includes(id) && (status === 'learn' || status === 'review' || status === 'done'), invalidGuide);
    state.guide2027.skills[id] = status;
  }
  for (const [id, checked] of Object.entries(guide.checks)) {
    requireValid(ids.checks.includes(id) && typeof checked === 'boolean', invalidGuide);
    state.guide2027.checks[id] = checked;
  }
  for (const [slug, step] of Object.entries(data.trainings)) {
    requireValid(Object.hasOwn(ids.trainings, slug) && typeof step === 'string' && isStepId(step), 'Nieznany trening lub krok.');
    state.trainings[slug] = step;
  }
  for (const t of data.tasks) {
    requireValid(exact(t, 'id manual review updatedAt editing pendingHelp') && typeof t.id === 'string'
      && Object.hasOwn(fieldCounts, t.id) && !Object.hasOwn(state.tasks, t.id)
      && typeof t.manual === 'boolean' && typeof t.review === 'boolean' && typeof t.editing === 'boolean'
      && time(t.updatedAt) && help(t.pendingHelp), 'Nieznane, powtórzone lub uszkodzone zadanie.');
    const { id, ...fields } = t;
    Object.assign(taskFor(state, id), fields);
  }
  const attempts: Attempt[] = [];
  for (const a of data.attempts) {
    requireValid(exact(a, 'id taskId time source result compared independent help gradingAfter')
      && a.id === attempts.length + 1 && typeof a.taskId === 'string' && Object.hasOwn(state.tasks, a.taskId)
      && time(a.time) && typeof a.source === 'string'
      && (a.source === 'catalog' || (Object.hasOwn(ids.trainings, a.source) && ids.trainings[a.source].includes(a.taskId)))
      && typeof a.compared === 'boolean' && typeof a.independent === 'boolean' && typeof a.gradingAfter === 'boolean'
      && help(a.help), 'Nieprawidłowa historia prób.');
    const r = a.result;
    if (r !== null) {
      requireValid(exact(r, 'count total correct') && r.total === fieldCounts[a.taskId] && r.total > 0
        && typeof r.count === 'number' && Number.isInteger(r.count) && r.count >= 0 && r.count <= r.total
        && r.correct === (r.count === r.total), 'Wynik próby nie zgadza się z zadaniem.');
    }
    const task = state.tasks[a.taskId];
    const attempt = a as Attempt;
    task.count++;
    task.last = attempt;
    task.automatic ||= !!attempt.result?.correct;
    attempts.push(attempt);
  }
  state.attemptCount = attempts.length;
  return { state, attempts };
}
