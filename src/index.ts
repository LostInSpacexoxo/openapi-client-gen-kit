import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { contract } from './model.js';
import { render, SUPPORTED_LANGUAGES, type Language } from './render.js';
import { checkSpec, loadSpec, type Spec } from './spec.js';

export { loadSpec, SUPPORTED_LANGUAGES };
export type { Language, Spec };
export const requirements: Record<Language, string> = {
  python: 'Python 3.10+',
  go: 'Go 1.21+',
  rust: 'Rust 1.75+ and Cargo',
  csharp: '.NET 8+',
  java: 'Java 17+ and Maven',
  php: 'PHP 8.2+ with curl',
  ruby: 'Ruby 3.2+',
};
const templates = fileURLToPath(new URL('../templates/', import.meta.url));

export async function filesFor(lang: Language): Promise<string[]> {
  if (!SUPPORTED_LANGUAGES.includes(lang)) throw new Error('Unsupported language: ' + lang);
  const root = join(templates, lang);
  async function walk(dir: string): Promise<string[]> {
    const entries = await readdir(dir, { withFileTypes: true });
    const files = await Promise.all(
      entries.map((e) => {
        const path = join(dir, e.name);
        return e.isDirectory() ? walk(path) : [relative(root, path)];
      }),
    );
    return files.flat().sort();
  }
  return walk(root);
}

interface Options {
  out: string;
  spec?: string | Spec;
}
export async function generateClient({ lang, out, spec }: Options & { lang: Language }): Promise<string[]> {
  const document = typeof spec === 'object' ? spec : await loadSpec(spec);
  checkSpec(document);
  const c = contract(document);
  const files = await filesFor(lang);
  const generated = await Promise.all(
    files.map(async (file) => {
      const template = await readFile(join(templates, lang, file), 'utf8');
      const parts = /__(MODELS|METHODS|REQUEST_TYPES)__/.test(template) ? render(lang, c, file) : {};
      return template.replace(/__(MODELS|METHODS|REQUEST_TYPES)__/g, (_, key: string) => parts[key]);
    }),
  );
  for (const [i, file] of files.entries()) {
    const target = resolve(out, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, generated[i]);
  }
  return files;
}
export async function generateAll({ out, spec }: Options) {
  const document = typeof spec === 'object' ? spec : await loadSpec(spec);
  for (const lang of SUPPORTED_LANGUAGES)
    await generateClient({ lang, out: join(out, lang), spec: document });
}
