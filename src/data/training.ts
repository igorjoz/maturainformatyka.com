export const trainingIndexPath = '/zadania/treningi/';

interface TrainingTask {
  taskId: string;
  tip: string;
  starter?: string;
  sqlDataset?: 'customers' | 'cameras';
}

interface Training {
  slug: string;
  label: string;
  title: string;
  description: string;
  skillId: string;
  topicId: string;
  tool: 'sql' | 'python' | 'spreadsheet';
  example: { setup: string; code?: string; takeaway: string };
  hints: readonly [string, string];
  tasks: readonly [TrainingTask, TrainingTask];
  review: string;
}

export const trainings: readonly Training[] = [
  {
    slug: 'sql-rekordy-bez-pary',
    label: 'SQL',
    title: 'Rekordy bez pary',
    description: 'Połącz dwie tabele i znajdź rekordy, którym nic nie odpowiada w drugiej tabeli.',
    skillId: 'sql-laczenie',
    topicId: 'relacje-i-laczenie-tabel',
    tool: 'sql',
    example: {
      setup: 'W tabeli Klienci są Ala i Bartek. W tabeli Zakupy są dwa zakupy Ali, a Bartka nie ma. INNER JOIN zostawi dwa wiersze z Alą. LEFT JOIN zostawi także Bartka i w kolumnach zakupu wstawi NULL.',
      code: 'SELECT k.imie\nFROM Klienci AS k\nLEFT JOIN Zakupy AS z ON z.klient_id = k.id\nWHERE z.id IS NULL;',
      takeaway: 'Wynik to Bartek. Połącz tabele po identyfikatorze i sprawdź NULL w kolumnie, która jest wypełniona przy każdym prawdziwym zakupie.',
    },
    hints: [
      'Którą tabelę ustawisz po lewej stronie złączenia, żeby w wyniku zostali wszyscy klienci?',
      'Połącz po IdKlienta, wybierz rekordy z pustym IdTransakcji, a następnie pogrupuj pozostałe wiersze według płci.',
    ],
    tasks: [
      {
        taskId: 'informatyka-2026-maj-formula-2023-rozszerzona-8-2',
        tip: 'Sprawdź, czy umiesz wskazać osobno liczbę kobiet i mężczyzn.',
        sqlDataset: 'customers',
        starter: 'SELECT IdKlienta, Plec\nFROM Klienci\nORDER BY IdKlienta\nLIMIT 5;',
      },
      {
        taskId: 'informatyka-2024-maj-formula-2023-rozszerzona-8-4',
        tip: 'Uruchom zapytanie na przykładowej bazie, a jego treść porównaj z kryteriami CKE.',
        sqlDataset: 'cameras',
      },
    ],
    review: 'Umiesz wyjaśnić, którą tabelę zachować w całości i jak odróżnić brak powiązania od zapisu z prawdziwej transakcji.',
  },
  {
    slug: 'arkusz-zestawienia-miesieczne',
    label: 'Excel lub Calc',
    title: 'Zestawienia miesięczne',
    description: 'Zgrupuj dane według miesiąca, oblicz potrzebne wartości i pokaż je na wykresie.',
    skillId: 'agregacja-arkusz',
    topicId: 'analiza-danych',
    tool: 'spreadsheet',
    example: {
      setup: 'W styczniu zmierzono 2°C i 4°C, a w lutym 8°C. W tabeli wyników styczeń ma średnią 3°C, a luty 8°C. Najpierw upewnij się, że program odczytał daty jako daty. Potem grupuj pomiary po miesiącach i dla każdej grupy oblicz średnią.',
      takeaway: 'Na wykresie kolumnowym wykorzystaj tabelę średnich i ustaw miesiące w kolejności kalendarzowej. Podpisz oś wartości w °C. Średnia ze wszystkich pomiarów odpowiada na inne pytanie niż średnia dla każdego miesiąca.',
    },
    hints: [
      'Po imporcie sprawdź, czy pole daty da się grupować po miesiącu, a pole temperatury da się uśrednić.',
      'W tabeli przestawnej ustaw miesiąc w wierszach, a temperaturę w wartościach. Zmień funkcję podsumowania na średnią i zaokrąglij wynik dopiero w zestawieniu.',
    ],
    tasks: [
      {
        taskId: 'informatyka-2026-maj-formula-2023-rozszerzona-7-1',
        tip: 'Pobierz plik staw.txt i wykonaj zestawienie oraz wykres w Excelu lub Calcu.',
      },
      {
        taskId: 'informatyka-2023-maj-formula-2023-rozszerzona-6-1',
        tip: 'Pobierz plik owoce.txt. Z treści polecenia wywnioskuj, co obliczyć dla każdej grupy i ile serii danych powinien mieć wykres.',
      },
    ],
    review: 'Umiesz sprawdzić format dat, dobrać przykład obliczony ręcznie oraz porównać wartości, serie i opisy osi wykresu z poleceniem.',
  },
  {
    slug: 'python-nwd-z-pliku',
    label: 'Python',
    title: 'NWD w danych z pliku',
    description: 'Czytaj pary liczb z pliku i użyj największego wspólnego dzielnika do ich zliczania.',
    skillId: 'nwd',
    topicId: 'algorytmy-liczbowe',
    tool: 'python',
    example: {
      setup: 'Oblicz NWD dla 84 i 30. Zastępuj parę (a, b) parą (b, a mod b), aż druga liczba będzie równa zero. Pary to kolejno (30, 24), (24, 6), (6, 0). Gdy druga liczba wynosi zero, pierwsza jest szukanym NWD.',
      code: 'a, b = 84, 30\nwhile b:\n    a, b = b, a % b\nprint(a)  # 6',
      takeaway: 'Sprawdź metodę również na (7, 4) i (7, 0). Jeśli w pliku są liczby ujemne, zastosuj wartości bezwzględne zgodnie z poleceniem.',
    },
    hints: [
      'Każdy wiersz tego pliku ma trzy liczby. Dla NWD potrzebujesz tylko pierwszych dwóch.',
      'Najpierw wypisz NWD dla wierszy z pliku przykładowego. Potem policz, ile wyników wynosi 1, i sprawdź, czy na przykładzie otrzymujesz 3.',
    ],
    tasks: [
      {
        taskId: 'informatyka-2022-marzec-pokazowa-formula-2023-rozszerzona-3-4',
        tip: 'Zacznij od pliku przykładowego. Zmień nazwę pliku na liczby.txt, kiedy program da poprawny wynik dla przykładu.',
        starter: 'with open("liczby_przyklad.txt", encoding="utf-8") as plik:\n    for wiersz in plik:\n        print(wiersz.split())',
      },
      {
        taskId: 'informatyka-2025-maj-formula-2023-rozszerzona-3-1',
        tip: 'Po sprawdzeniu programu na dron_przyklad.txt uruchom go na dron.txt.',
      },
    ],
    review: 'Umiesz przetworzyć każdy wiersz, zastosować warunek z polecenia i sprawdzić przypadki z zerem, liczbą ujemną i NWD równym 1.',
  },
];

export const trainingPath = (training: Pick<Training, 'slug'>) => `${trainingIndexPath}${training.slug}/`;
