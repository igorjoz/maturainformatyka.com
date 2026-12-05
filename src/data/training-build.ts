import { trainings } from './training';
import { studySkills } from './study-skills';
import { getTasks, getUsedTopics } from './tasks';

export async function getTrainingPages() {
  const [tasks, topics] = await Promise.all([getTasks(), getUsedTopics()]);
  const tasksById = new Map(tasks.map(task => [task.id, task]));
  const slugs = new Set<string>();

  return trainings.map(training => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(training.slug) || slugs.has(training.slug)) {
      throw new Error(`Nieprawidłowy lub powtórzony adres treningu: ${training.slug}`);
    }
    slugs.add(training.slug);
    const topic = topics.find(topic => topic.id === training.topicId);
    if (!topic || !studySkills.some(skill => skill.id === training.skillId && skill.topicIds.includes(topic.id))) {
      throw new Error(`Nieprawidłowy temat lub umiejętność treningu: ${training.slug}`);
    }
    if (new Set(training.tasks.map(step => step.taskId)).size !== training.tasks.length) {
      throw new Error(`Powtórzone zadanie w treningu: ${training.slug}`);
    }
    const exercises = training.tasks.map(step => {
      if (training.tool === 'sql' && !step.sqlDataset) {
        throw new Error(`Brak bazy danych dla zadania treningowego: ${step.taskId}`);
      }
      const task = tasksById.get(step.taskId);
      if (!task || !task.topics.some(assigned => assigned.id === topic.id)) {
        throw new Error(`Brak zadania lub tematu ${topic.id}: ${step.taskId}`);
      }
      return { ...step, task };
    });
    return { ...training, exercises, allTasks: tasks };
  });
}
