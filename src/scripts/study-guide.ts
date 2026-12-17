import { changeProgress, watchProgress } from './progress-storage';
import { emptyGuide, type Status } from './training-progress';
import { onPageLoad } from './page-lifecycle';
import { animateStudyDisclosures } from './study-disclosures';
onPageLoad((signal) => {
  const root = document.querySelector<HTMLElement>('[data-study-guide]');
  if (root) {
   animateStudyDisclosures(root, signal);
   const selects = [...root.querySelectorAll<HTMLSelectElement>('[data-skill-select]')];
   const checks = [...root.querySelectorAll<HTMLInputElement>('[data-study-check]')];
   const paths = [...root.querySelectorAll<HTMLButtonElement>('[data-path-choice]')];
   const notice = root.querySelector<HTMLElement>('[data-study-storage]')!;
   let revision = 0;
   watchProgress(signal, (progress, warning) => {
    revision = progress.revision;
    const state = progress.guide2027;
    notice.textContent = warning || 'Postęp zapisuje się tylko w tej przeglądarce.';
    const total = Object.values(progress.tasks).filter(t => t.review).length;
    root.querySelector('[data-review-total]')!.textContent = 'Zadania do powtórki: ' + total;
    for (const group of root.querySelectorAll<HTMLElement>('[data-skill-reviews]')) {
      let count = 0;
      for (const link of group.querySelectorAll<HTMLElement>('[data-review-task]')) {
        link.hidden = !progress.tasks[link.dataset.reviewTask!]?.review;
        if (!link.hidden) count++;
      }
      group.hidden = !count;
      group.querySelector('strong')!.textContent = 'Zadania do powtórki: ' + count;
    }
    for (const el of selects) {
     const id=el.dataset.skillSelect!, value=state.skills[id]||'learn';el.value=value;
     el.dataset.status=value;
    }
    const done=selects.filter(s=>state.skills[s.dataset.skillSelect!]==='done').length;
    const review=selects.filter(s=>state.skills[s.dataset.skillSelect!]==='review').length;
    root.querySelector('[data-study-total]')!.textContent=`${done} z ${selects.length} opanowanych`;
    root.querySelector<HTMLProgressElement>('[data-study-progress]')!.value=done;
    root.querySelector('[data-study-counts]')!.textContent=`Do nauki: ${selects.length-done-review} · Do powtórki: ${review}`;
    for (const section of root.querySelectorAll<HTMLElement>('[data-study-section]')) {
     const ids=[...section.querySelectorAll<HTMLElement>('[data-skill]')].map(s=>s.dataset.skill!);
     const count=section.querySelector<HTMLElement>('[data-section-count]')!;count.hidden=false;count.textContent=`${ids.filter(id=>state.skills[id]==='done').length} / ${ids.length}`;
    }
    checks.forEach(el=>el.checked=state.checks[el.dataset.studyCheck!]||false);
    paths.forEach(el=>{const active=el.dataset.pathChoice===state.path;el.setAttribute('aria-pressed',String(active));el.textContent=active?'Twoja wybrana ścieżka ✓':'Wybieram tę ścieżkę';el.closest<HTMLElement>('[data-path]')!.dataset.selected=String(active);});
    root.querySelectorAll<HTMLElement>('[data-study-controls]').forEach(el => el.hidden = false);
    checks.forEach(el => el.disabled = false);
   });
   for (const el of checks) el.addEventListener('change', () => {
     const checked = el.checked;
     void changeProgress(p => { p.guide2027.checks[el.dataset.studyCheck!] = checked; });
   }, { signal });
   for (const el of selects) el.addEventListener('change', async () => {
     const value = el.value as Status;
     await changeProgress(p => { p.guide2027.skills[el.dataset.skillSelect!] = value; });
     root.querySelector('[data-study-announcement]')!.textContent = root.querySelector('[data-study-total]')!.textContent;
   }, { signal });
   for (const el of paths) el.addEventListener('click', () => {
     void changeProgress(p => { p.guide2027.path = el.dataset.pathChoice!; });
   }, { signal });
   root.querySelector('[data-study-reset]')!.addEventListener('click', async () => {
     const expected = revision;
     const rated = selects.filter(el => el.value !== 'learn').length;
     const checked = checks.filter(el => el.checked).length;
     if (!confirm(`Wyzerować samoocenę (zmienione statusy: ${rated}), wybraną ścieżkę i checklistę (zaznaczone: ${checked})? Próby, treningi i powtórki zadań pozostaną bez zmian.`)) return;
     try { await changeProgress(p => { p.guide2027 = emptyGuide(); }, expected); }
     catch { notice.textContent = 'Nie udało się wyzerować przewodnika. Sprawdź aktualny postęp i spróbuj ponownie.'; }
   }, { signal });
   const print=root.querySelector<HTMLButtonElement>('[data-study-print]')!;print.hidden=false;print.addEventListener('click',()=>window.print());
   let openBeforePrint:HTMLDetailsElement[]=[];
   window.addEventListener('beforeprint',()=>{openBeforePrint=[...root.querySelectorAll<HTMLDetailsElement>('details:not([open])')];openBeforePrint.forEach(el=>el.open=true);}, { signal });
   window.addEventListener('afterprint',()=>openBeforePrint.forEach(el=>el.open=false), { signal });
  }
  function revealFragment(){let id:string;try{id=decodeURIComponent(location.hash.slice(1));}catch{return;}if(!id)return;const target=document.getElementById(id);if(target instanceof HTMLDetailsElement)target.open=true;}
  window.addEventListener('hashchange',revealFragment, { signal });revealFragment();

});
