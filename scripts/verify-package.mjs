import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { run, temporary } from './process.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
await temporary(async (dir) => {
  const head = await run('git', ['rev-parse', 'HEAD'], { cwd: root });
  const pack = JSON.parse(await run('npm', ['pack', '--json', '--pack-destination', dir], { cwd: root }));
  const sources = [join(dir, pack[0].filename), 'git+' + pathToFileURL(root).href + '#' + head];
  for (const [index, source] of sources.entries()) {
    const cwd = join(dir, index ? 'git-consumer' : 'tarball-consumer');
    await mkdir(cwd);
    await writeFile(
      join(cwd, 'package.json'),
      JSON.stringify({ name: 'kit-consumer', version: '1.0.0', private: true, type: 'module' }),
    );
    await run('npm', ['install', '--no-fund', '--no-audit', source], { cwd });
    const cli = join(cwd, 'node_modules', '.bin', 'openapi-client-gen-kit');
    assert.match(await run(cli, ['languages'], { cwd }), /Rust 1\.75/);
    assert.match(await run(cli, ['validate'], { cwd }), /19 endpoints/);
    await run(cli, ['generate', '--lang', 'all', '--out', 'generated'], { cwd });
    await run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import assert from 'node:assert/strict';
      import { loadSpec, generateClient, generateAll, SUPPORTED_LANGUAGES } from 'openapi-client-gen-kit';
      assert.equal((await loadSpec()).info.version, '0.2.0');
      assert.equal(SUPPORTED_LANGUAGES.length, 7);
      assert.equal(typeof generateAll, 'function');
      await generateClient({lang:'go',out:'library-output'});
    `,
      ],
      { cwd },
    );
    console.log(
      (index ? 'Git HEAD ' + head.slice(0, 8) : 'npm tarball') +
        ': install, languages, validate, generate all and ESM import passed',
    );
  }
});
