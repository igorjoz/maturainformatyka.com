import { manageDrafts } from './draft-storage';
import { onPageLoad } from './page-lifecycle';

onPageLoad(signal => {
  const button = document.querySelector<HTMLButtonElement>('[data-drafts-clear]');
  const status = document.querySelector<HTMLElement>('[data-drafts-total]');
  if (!button || !status) return;
  let total = 0;
  button.hidden = false;
  const refresh = async (clear = false) => {
    button.disabled = true;
    try {
      const count = await manageDrafts(clear);
      total = count;
      status.textContent = clear ? 'Usunięto wszystkie szkice.' : `Liczba zapisanych szkiców: ${count}`;
      button.disabled = !count;
    } catch {
      status.textContent = 'Nie udało się uzyskać dostępu do szkiców. Sprawdź ustawienia pamięci przeglądarki.';
    }
  };
  button.addEventListener('click', () => {
    if (confirm(`Usunąć wszystkie szkice (liczba: ${total}), w tym kod, odpowiedzi i wyniki w szkicach? Historia prób, treningi i samooceny pozostaną bez zmian.`)) void refresh(true);
  }, { signal });
  window.addEventListener('focus', () => void refresh(), { signal });
  void refresh();
});
