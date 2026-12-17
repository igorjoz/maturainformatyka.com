import { taskDraft } from './task-drafts';
import type { Draft } from './draft-storage';
import { onPageLoad } from './page-lifecycle';
import type { PracticeField, TaskPractice } from '../data/task-practice';
import { checkPractice } from '../data/practice-check';

function mountPractice(exercise: HTMLElement, signal: AbortSignal) {
  const data = exercise.querySelector<HTMLScriptElement>('[data-practice-data]');
  const form = exercise.querySelector<HTMLFormElement>('[data-practice-form]');
  if (data && form) {
    const practice: TaskPractice = JSON.parse(data.textContent!);
    const command = form.querySelector<HTMLElement>('[data-task-command]')!;
    const actions = form.querySelector<HTMLElement>('[data-practice-actions]')!;
    const status = actions.querySelector<HTMLElement>('[data-practice-status]')!;
    const confetti = actions.querySelector<HTMLElement>('[data-practice-confetti]')!;
    const grading = exercise.querySelector<HTMLDetailsElement>('.task-grading')!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const fields = practice.fields!;
    const prefix = form.dataset.practicePrefix;
    const mounts = new Map<string, { target: HTMLElement; feedback: HTMLElement; inputs: HTMLInputElement[] }>();
    let lastSignature = '';
    let effectTimer: ReturnType<typeof setTimeout>;

    // Check the entire mounting contract before modifying the readable original.
    const ready = fields.every(field => command.querySelectorAll(field.target).length === 1 &&
      (field.options ?? []).every(option => !option.selector || command.querySelector(field.target)!.querySelectorAll(option.selector).length === 1));
    if (ready) {
      for (const field of fields) {
        const target = command.querySelector<HTMLElement>(field.target)!;
        const controls: HTMLInputElement[] = [];
        const feedback = document.createElement('span');
        feedback.className = 'practice-field-feedback';
        feedback.id = `${prefix}-feedback-${field.id}`;
        feedback.hidden = true;
        target.classList.add('practice-field');
        const choice = field.kind === 'single' || field.kind === 'multiple';
        const hint = field.unordered ? 'Oddziel odpowiedzi średnikami; kolejność dowolna.' :
          field.kind === 'number' && field.base && field.base !== 10 ? `System liczbowy: ${field.base}.` : '';
        const hintNode = document.createElement('span');
        hintNode.id = `${prefix}-hint-${field.id}`;
        hintNode.className = 'practice-field-hint';
        hintNode.textContent = hint;
        const inputFor = (type: string, suffix = '') => {
          const input = document.createElement('input');
          input.type = type;
          input.id = `${prefix}-${field.id}${suffix}`;
          input.name = field.id;
          input.autocomplete = 'off';
          input.setAttribute('aria-describedby', [feedback.id, hint ? hintNode.id : ''].filter(Boolean).join(' '));
          controls.push(input);
          return input;
        };
        if (choice) {
          if (!field.options!.some(option => option.selector)) target.replaceChildren();
          for (const option of field.options!) {
            const slot = option.selector ? target.querySelector<HTMLElement>(option.selector)! : document.createElement('span');
            const input = inputFor(field.kind === 'single' ? 'radio' : 'checkbox', `-${option.value}`);
            input.value = option.value;
            input.setAttribute('aria-label', `${field.label} — ${option.label}${option.selector && target.matches('ol') ? ': ' + target.querySelector(option.selector)!.textContent : ''}`);
            const label = document.createElement('label');
            label.className = 'practice-choice';
            const content = document.createElement('span');
            if (option.selector && slot.textContent?.trim() !== '□') content.append(...slot.childNodes);
            else if (option.selector) { slot.replaceChildren(); content.textContent = option.label; }
            else content.textContent = option.label;
            label.append(input, content);
            slot.append(label);
            if (!option.selector) target.append(slot);
          }
        } else {
          const input = inputFor('text');
          input.maxLength = 1000;
          input.spellcheck = false;
          input.className = 'practice-input';
          if (field.kind === 'number' && (field.base ?? 10) <= 10) input.inputMode = 'decimal';
          const label = document.createElement('label');
          label.htmlFor = input.id;
          label.textContent = field.label;
          label.className = ['TD','TH','SPAN'].includes(target.tagName) ? 'sr-only' : 'practice-label';
          target.replaceChildren(label, input);
        }
        // Keep HTML table structure intact when a whole P/F row is the anchor.
        const messageSlot = target.matches('tr') ? target.lastElementChild! : target;
        if (hint) messageSlot.append(hintNode);
        messageSlot.append(feedback);
        mounts.set(field.id, { target, feedback, inputs: controls });
      }
      const stopEffects = () => {
        clearTimeout(effectTimer);
        confetti.replaceChildren();
        status.classList.remove('practice-success');
        mounts.forEach(({ target }) => target.classList.remove('practice-shake'));
      };
      const clearField = (id: string) => {
        const mount = mounts.get(id)!;
        delete mount.target.dataset.state;
        mount.feedback.hidden = true;
        mount.inputs.forEach(input => input.removeAttribute('aria-invalid'));
      };
      const read = (field: PracticeField) => {
        const inputs = mounts.get(field.id)!.inputs;
        return field.kind === 'single' || field.kind === 'multiple' ? inputs.filter(input => input.checked).map(input => input.value).sort().join('|') : inputs[0].value;
      };
      const celebrate = () => {
        if (reduced.matches) return;
        status.classList.add('practice-success');
        for (let index = 0; index < 32; index++) {
          const piece = document.createElement('i');
          piece.style.setProperty('--x', `${(index * 47 % 100)}%`);
          piece.style.setProperty('--drift', `${(index % 2 ? 1 : -1) * (20 + index % 8 * 9)}px`);
          piece.style.setProperty('--turn', `${180 + index * 35}deg`);
          piece.style.setProperty('--delay', `${index % 5 * 25}ms`);
          piece.style.setProperty('--piece-color', ['#54726a', '#c17236', '#367ea0', '#bb8d26'][index % 4]);
          confetti.append(piece);
        }
        effectTimer = setTimeout(stopEffects, 1300);
      };
      const draft = taskDraft(exercise, signal);
      type Check = NonNullable<Draft['practice']>['lastCheck'];
      let lastCheck: Check;
      const readAnswers = () => Object.fromEntries(fields.map(field => [field.id, read(field)]));
      // Compare versions without retaining a second copy of the student's answers.
      function fingerprint(text: string) {
        let hash = 2166136261;
        for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
        return (hash >>> 0).toString(16);
      }
      function save(immediate = false) {
        const answers = readAnswers();
        draft.update({ practice: lastCheck || Object.values(answers).some(Boolean)
          ? { answers, lastCheck, gradingSha256: practice.gradingSha256 } : undefined }, immediate);
      }
      function showPrevious() {
        fields.forEach(field => clearField(field.id));
        delete status.dataset.state;
        status.textContent = lastCheck
          ? `Ostatnie sprawdzenie: ${lastCheck.count} z ${lastCheck.total} poprawnych odpowiedzi. Od tego czasu zmieniono rozwiązanie.` : '';
      }
      const check = (restoring: boolean) => {
        const answers = readAnswers();
        const signature = JSON.stringify(answers);
        const animate = !restoring && signature !== lastSignature;
        lastSignature = signature;
        stopEffects();
        const result = checkPractice(practice, answers);
        for (const field of fields) {
          const state = result.fields[field.id];
          const mount = mounts.get(field.id)!;
          const message = state === 'correct' ? '✓ Poprawnie' : state === 'incorrect' ? '✕ Spróbuj ponownie' :
            state === 'inconsistent' ? '↔ Sprawdź zgodność zestawu' : state === 'empty' ? 'Uzupełnij odpowiedź.' :
            field.kind === 'number' ? `Wpisz liczbę${field.base && field.base !== 10 ? ` w systemie ${field.base}` : '; część dziesiętną oddziel przecinkiem lub kropką'}.` : 'Sprawdź format odpowiedzi.';
          mount.target.dataset.state = state;
          mount.feedback.textContent = message;
          mount.feedback.hidden = false;
          mount.inputs.forEach(input => input.setAttribute('aria-invalid', String(state !== 'correct')));
          if (animate && !reduced.matches && ['incorrect','inconsistent'].includes(state)) mount.target.classList.add('practice-shake');
        }
        const count = Object.values(result.fields).filter(state => state === 'correct').length;
        const incomplete = Object.values(result.fields).some(state => state === 'empty' || state === 'format');
        status.dataset.state = result.correct ? 'correct' : incomplete ? 'format' : 'incorrect';
        status.textContent = result.correct ? '✓ Świetnie! Wszystkie sprawdzane odpowiedzi zgadzają się z kluczem CKE.' :
          result.inconsistent ? '↔ Te wartości pochodzą z różnych wariantów. Sprawdź, czy cały zestaw odpowiedzi jest ze sobą zgodny.' :
          incomplete ? `Uzupełnij zaznaczone pola i sprawdź ich format. Poprawne odpowiedzi: ${count} z ${fields.length}.` :
          `✕ Jeszcze nie wszystko się zgadza. Poprawne odpowiedzi: ${count} z ${fields.length}. Popraw zaznaczone pola i spróbuj ponownie.`;
        if (restoring) return;
        form.dispatchEvent(new CustomEvent('matura:practice-check', {
          bubbles: true, detail: incomplete ? null : { count, total: fields.length, correct: result.correct },
        }));
        lastCheck = { signature: fingerprint(signature), count, total: fields.length, correct: result.correct };
        save(true);
        if (result.correct && animate) celebrate();
        if (!result.correct) {
          const first = fields.find(field => result.fields[field.id] !== 'correct')!;
          mounts.get(first.id)!.inputs[0].focus({ preventScroll: true });
        }
      };
      function showCheck() {
        if (lastCheck && lastCheck.signature === fingerprint(JSON.stringify(readAnswers()))) check(true);
        else showPrevious();
      }
      draft.subscribe(({ practice: saved }) => {
        stopEffects();
        grading.open = false;
        lastSignature = '';
        for (const field of fields) {
          const inputs = mounts.get(field.id)!.inputs;
          const value = saved?.answers[field.id] ?? '';
          if (field.kind === 'single' || field.kind === 'multiple') {
            const values = value.split('|');
            inputs.forEach(input => input.checked = values.includes(input.value));
          } else inputs[0].value = value;
        }
        const changed = saved && (saved.gradingSha256 !== practice.gradingSha256 ||
          Object.keys(saved.answers).length !== fields.length ||
          fields.some(field => saved.answers[field.id] !== read(field)));
        lastCheck = changed ? undefined : saved?.lastCheck;
        showCheck();
        if (changed) status.textContent = 'Zmieniono zadanie lub kryteria oceniania. Sprawdź odpowiedzi ponownie.';
      });
      void draft.ready.then(() => {
        if (signal.aborted) return;
        actions.hidden = false;
        form.dataset.practiceReady = 'true';
      });
      form.addEventListener('submit', event => {
        event.preventDefault();
        check(false);
      });
      const edited = (event: Event) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || !mounts.has(input.name)) return;
        stopEffects();
        showCheck();
        save();
      };
      form.addEventListener('input', edited);
      form.addEventListener('change', edited);
      actions.querySelector('[data-show-answer]')!.addEventListener('click', () => {
        grading.open = true;
        grading.querySelector('summary')!.focus({ preventScroll: true });
        grading.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'instant' : 'smooth' });
      });
      form.addEventListener('reset', event => {
        // The native reset would also erase the nested training editor.
        event.preventDefault();
        if ((lastCheck || Object.values(readAnswers()).some(Boolean)) &&
            !confirm('Wyczyścić odpowiedzi i wynik w szkicu? Kod i historia prób pozostaną bez zmian.')) return;
        stopEffects();
        lastSignature = '';
        lastCheck = undefined;
        mounts.forEach(({ inputs }) => inputs.forEach(input => {
          if (input.type === 'text') input.value = '';
          else input.checked = false;
        }));
        showPrevious();
        grading.open = false;
        draft.update({ practice: undefined }, true);
      });
      reduced.addEventListener('change', () => { if (reduced.matches) stopEffects(); }, { signal });
      signal.addEventListener('abort', stopEffects, { once: true });
    }
  }
}

onPageLoad(signal => {
  document.querySelectorAll<HTMLElement>('[data-task-exercise]').forEach(exercise => mountPractice(exercise, signal));
});
