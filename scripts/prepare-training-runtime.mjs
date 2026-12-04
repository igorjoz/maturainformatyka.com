import { copyFile, mkdir, rename, rm, stat } from 'node:fs/promises';
import pyodide from 'pyodide/package.json' with { type: 'json' };

const output = new URL(`../public/runtime/pyodide/${pyodide.version}/`, import.meta.url);
await mkdir(output, { recursive: true });

const files = [
  'pyodide.mjs',
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'pyodide-lock.json',
  'python_stdlib.zip',
];

await Promise.all(files.map(async file => {
  const source = new URL(import.meta.resolve(`pyodide/${file}`));
  const target = new URL(file, output);
  const existing = await stat(target).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  // Versions are pinned in npm. Keep valid assets untouched when dev is already serving them.
  if (existing?.size === (await stat(source)).size) return;

  const pending = new URL(`${file}.${process.pid}.tmp`, output);
  try {
    await copyFile(source, pending);
    await rename(pending, target);
  } finally { await rm(pending, { force: true }); }
}));
