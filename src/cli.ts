#!/usr/bin/env node
import { parseArgs } from 'node:util';
import {
  filesFor,
  generateClient,
  generateAll,
  loadSpec,
  requirements,
  SUPPORTED_LANGUAGES,
  type Language,
} from './index.js';
import { operations } from './spec.js';

const usage =
  'openapi-client-gen-kit languages | validate [--spec file-or-url] | generate --lang target --out dir [--spec file-or-url]';
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === '--help' || command === '-h') {
    console.log(usage);
    return;
  }
  if (command === 'languages' && !args.length) {
    for (const lang of SUPPORTED_LANGUAGES)
      console.log(lang + ' (' + requirements[lang] + '): ' + (await filesFor(lang)).join(', '));
    return;
  }
  if (command === 'validate') {
    const { values } = parseArgs({ args, options: { spec: { type: 'string' } } });
    const spec = await loadSpec(values.spec);
    console.log(
      'OpenAPI ' +
        spec.openapi +
        ' | ' +
        spec.info.title +
        ' ' +
        spec.info.version +
        ' | ' +
        operations(spec).length +
        ' endpoints | ' +
        Object.keys(spec.components?.schemas ?? {}).length +
        ' schemas',
    );
    return;
  }
  if (command === 'generate') {
    const {
      values: { spec, out, lang },
    } = parseArgs({
      args,
      options: { spec: { type: 'string' }, out: { type: 'string' }, lang: { type: 'string' } },
    });
    if (!out || !lang) throw new Error(usage);
    if (lang === 'all') await generateAll({ out, spec });
    else await generateClient({ lang: lang as Language, out, spec });
    console.log('Generated ' + lang + ' in ' + out);
    return;
  }
  throw new Error(usage);
}
main().catch((err: Error) => {
  console.error(err.message);
  process.exitCode = 1;
});
