import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm-browser.wasm?url';
import { fetchEditorFile, type EditorFile, type EditorReply, type EditorRequest } from './training-runtime';

const maxRows = 100;
const maxColumns = 20;
const maxCellLength = 500;
const post = (message: EditorReply) => self.postMessage(message);

async function loadTable(db: Database, table: string, file: EditorFile | undefined, columns: readonly string[]) {
  if (!file) throw new Error(`Brak danych tabeli ${table}.`);
  const response = await fetchEditorFile(file);
  const [header, ...lines] = (await response.text()).trimEnd().split(/\r?\n/);
  if (header !== columns.join('\t')) throw new Error(`Nieznany nagłówek tabeli ${table}.`);
  const insert = db.prepare(`INSERT INTO ${table} VALUES (${columns.map(() => '?').join(', ')})`);
  try {
    for (const line of lines) {
      const fields = line.split('\t');
      if (fields.length !== columns.length) throw new Error(`Niepełny wiersz tabeli ${table}.`);
      insert.run(fields);
    }
  } finally { insert.free(); }
}

async function setupDatabase(db: Database, dataset: EditorRequest['dataset'], files: EditorFile[]) {
  if (dataset === 'customers') {
    db.run(`
      CREATE TABLE Klienci (IdKlienta INTEGER PRIMARY KEY, Imie TEXT, Nazwisko TEXT, Plec TEXT);
      CREATE TABLE Transakcje (IdTransakcji INTEGER PRIMARY KEY, DataTransakcji TEXT, IdKlienta INTEGER, IdSklepu INTEGER, IdSprzedawcy INTEGER);
    `);
    await loadTable(db, 'Klienci', files.find(file => file.name === 'klienci.txt'), ['IdKlienta', 'Imie', 'Nazwisko', 'Plec']);
    await loadTable(db, 'Transakcje', files.find(file => file.name === 'transakcje.txt'), ['IdTransakcji', 'DataTransakcji', 'IdKlienta', 'IdSklepu', 'IdSprzedawcy']);
  } else if (dataset === 'cameras') {
    db.run(`
      CREATE TABLE Fotoradar (IdFotoradaru INTEGER PRIMARY KEY, Miejscowosc TEXT, DozwolonaPredkosc INTEGER);
      CREATE TABLE Rejestr (IdZdarzenia INTEGER PRIMARY KEY, IdFotoradaru INTEGER REFERENCES Fotoradar);
      INSERT INTO Fotoradar VALUES (1, 'Brzozowo', 50), (2, 'Wrzosowo', 50), (3, 'Sosnowo', 70), (4, 'Jodlowo', 60);
      INSERT INTO Rejestr VALUES (1, 1), (2, 1), (3, 3);
    `);
  } else {
    throw new Error('Zadanie nie ma danych do uruchomienia zapytania.');
  }
  db.run('PRAGMA query_only = ON');
}

function cellText(value: SqlValue) {
  if (value === null) return 'NULL';
  if (value instanceof Uint8Array) return `BLOB (${value.length} B)`;
  const text = String(value);
  return text.length > maxCellLength ? text.slice(0, maxCellLength) + '…' : text;
}

self.onmessage = async (event: MessageEvent<EditorRequest>) => {
  const { code, dataset, files } = event.data;
  let db: Database | undefined;
  try {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    db = new SQL.Database();
    await setupDatabase(db, dataset, files);
  } catch {
    db?.close();
    post({ type: 'unavailable' });
    return;
  }

  post({ type: 'running' });
  try {
    const statements = db.iterateStatements(code);
    const first = statements.next();
    if (first.done) throw new Error('Wpisz zapytanie SQL.');
    const statement = first.value;
    const columns = statement.getColumnNames();
    if (!columns.length) throw new Error('Wpisz zapytanie zwracające kolumny.');
    const rows: string[][] = [];
    let hasMore = false;
    while (statement.step()) {
      if (rows.length === maxRows) {
        hasMore = true;
        break;
      }
      rows.push(statement.get().slice(0, maxColumns).map(cellText));
    }
    if (!statements.next().done) throw new Error('Uruchamiaj po jednym zapytaniu.');
    post({
      type: 'table',
      columns: columns.slice(0, maxColumns).map(cellText),
      rows,
      truncated: hasMore || columns.length > maxColumns,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post({ type: 'error', message: message.slice(0, maxCellLength) });
  } finally {
    db.close();
  }
};
