import { version } from 'pyodide/package.json';
import { fetchEditorFile, type EditorFile, type EditorReply, type EditorRequest } from './training-runtime';

const maxOutput = 64 * 1024;
const post = (message: EditorReply) => self.postMessage(message);
let environment: ReturnType<typeof initialize> | undefined;

async function initialize(files: EditorFile[]) {
  const indexURL = new URL(`/runtime/pyodide/${version}/`, self.location.origin).href;
  const moduleUrl = new URL('pyodide.mjs', indexURL).href;
  const [runtime, data] = await Promise.all([
    (async () => {
      const { loadPyodide } = await import(/* @vite-ignore */ moduleUrl) as typeof import('pyodide');
      return loadPyodide({ indexURL, jsglobals: Object.create(null) });
    })(),
    Promise.all(files.map(async file => {
      const response = await fetchEditorFile(file);
      return { name: file.name, bytes: new Uint8Array(await response.arrayBuffer()) };
    })),
  ]);
  return { runtime, data };
}

self.onmessage = async (event: MessageEvent<EditorRequest>) => {
  const { code, files } = event.data;
  let runtime;
  try {
    const setup = await (environment ??= initialize(files));
    runtime = setup.runtime;
    runtime.FS.chdir('/');
    runtime.runPython("import shutil\nshutil.rmtree('/zadanie', ignore_errors=True)");
    runtime.FS.mkdir('/zadanie');
    runtime.FS.chdir('/zadanie');
    for (const file of setup.data) runtime.FS.writeFile(file.name, file.bytes);
  } catch {
    post({ type: 'unavailable' });
    return;
  }

  const output = new Uint8Array(maxOutput);
  let length = 0;
  let truncated = false;
  function write(bytes: Uint8Array) {
    const chunk = bytes.subarray(0, maxOutput - length);
    output.set(chunk, length);
    length += chunk.length;
    truncated ||= chunk.length < bytes.length;
    return bytes.length;
  }

  runtime.setStdout({ write });
  runtime.setStderr({ write });
  runtime.setStdin({ stdin: () => null });
  post({ type: 'running' });
  try {
    // Compile as a script, with a filename for the traceback and a fresh namespace.
    runtime.globals.set('training_source', code);
    await runtime.runPythonAsync("exec(compile(training_source, 'rozwiazanie.py', 'exec'), {'__name__': '__main__'})");
    post({ type: 'text', text: new TextDecoder().decode(output.subarray(0, length)), truncated });
  } catch (error) {
    const text = new TextDecoder().decode(output.subarray(0, length));
    const message = error instanceof Error ? error.message : String(error);
    post({ type: 'error', message: [text.trimEnd(), message].filter(Boolean).join('\n').slice(-maxOutput) });
  }
};
