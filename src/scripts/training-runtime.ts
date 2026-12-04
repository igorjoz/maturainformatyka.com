export interface EditorFile {
  name: string;
  url: string;
}

export interface EditorRequest {
  code: string;
  files: EditorFile[];
  dataset?: 'customers' | 'cameras';
}

export type EditorReply =
  | { type: 'running' }
  | { type: 'text'; text: string; truncated: boolean }
  | { type: 'table'; columns: string[]; rows: string[][]; truncated: boolean }
  | { type: 'error'; message: string }
  | { type: 'unavailable' };

export async function fetchEditorFile(file: EditorFile) {
  const response = await fetch(file.url);
  if (!response.ok) throw new Error(`Nie udało się odczytać pliku ${file.name}.`);
  return response;
}
