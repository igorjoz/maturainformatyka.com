export const stepIds = ['przyklad', 'zadanie-1', 'zadanie-2', 'podsumowanie'] as const;
export type StepId = typeof stepIds[number];
export const exerciseIds = ['zadanie-1', 'zadanie-2'] as const;
type ExerciseId = typeof exerciseIds[number];
export type Mark = 'done' | 'review';
export type TrainingProgress = {
  step: StepId;
  tasks: Record<ExerciseId, Record<Mark, boolean>>;
};

export const progressKey = (slug: string) => `matura:training:v1:${slug}`;
export const isStepId = (value: string): value is StepId => stepIds.some(id => id === value);
export const isExerciseId = (value: string): value is ExerciseId => exerciseIds.some(id => id === value);

export function readProgress(key: string): TrainingProgress {
  const stored = localStorage.getItem(key);
  let progress: Partial<TrainingProgress> | null = null;
  try {
    progress = JSON.parse(stored ?? 'null');
  } catch {
    // Invalid saved data behaves like an empty record.
  }
  const task = (id: ExerciseId) => ({
    done: progress?.tasks?.[id]?.done === true,
    review: progress?.tasks?.[id]?.review === true,
  });
  const step = progress?.step ?? '';
  return {
    step: isStepId(step) ? step : 'przyklad',
    tasks: {
      'zadanie-1': task('zadanie-1'),
      'zadanie-2': task('zadanie-2'),
    },
  };
}

export const doneCount = (progress: TrainingProgress) =>
  exerciseIds.filter(id => progress.tasks[id].done).length;
