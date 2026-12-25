import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Parser from 'web-tree-sitter';
import { generateClient, generateAll, loadSpec, SUPPORTED_LANGUAGES, filesFor } from '../dist/index.js';
import { run, temporary } from '../scripts/process.mjs';
import { mock, bid, ask } from './mock.mjs';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const spec = await loadSpec();
test('validate bundled, modified and malformed contracts through the CLI', async () => {
  assert.equal(spec.info.version, '0.2.0');
  assert.match(await run(process.execPath, [cli, 'validate']), /19 endpoints \| 36 schemas/);
  const languages = await run(process.execPath, [cli, 'languages']);
  for (const lang of SUPPORTED_LANGUAGES) assert.ok(languages.includes(lang + ' ('));
  await temporary(async (dir) => {
    const copy = structuredClone(spec);
    copy.paths['/v2/quote'] = copy.paths['/v1/market/quote'];
    delete copy.paths['/v1/market/quote'];
    copy.components.schemas.MarketQuoteParams.properties.testField = { type: 'string' };
    const path = join(dir, 'modified.json');
    await writeFile(path, JSON.stringify(copy));
    await run(process.execPath, [cli, 'generate', '--lang', 'python', '--out', dir, '--spec', path]);
    const source = await readFile(join(dir, 'bridge.py'), 'utf8');
    assert.match(source, /testField: str \| None/);
    assert.ok(source.includes('"/v2/quote"'));
    copy.components.schemas.MarketQuoteParams.properties.apiKey = { type: 'string' };
    await assert.rejects(generateClient({ lang: 'go', out: dir, spec: copy }), /credential fields/);
    delete copy.components.schemas.MarketQuoteParams.properties.apiKey;
    copy.components.schemas.ErrorResponse.properties.error.$ref = '#/components/schemas/Missing';
    await writeFile(path, JSON.stringify(copy));
    await assert.rejects(loadSpec(path), /Unresolved reference/);
    await writeFile(path, JSON.stringify({ ...spec, openapi: '3.0.3' }));
    await assert.rejects(loadSpec(path), /Invalid OpenAPI/);
    await assert.rejects(
      run(process.execPath, [cli, 'generate', '--lang', 'swift', '--out', dir]),
      /Unsupported language/,
    );
  });
});

test('all seven kits are deterministic and their generated sources parse', async () => {
  await Parser.init();
  const grammar = { csharp: 'c_sharp', java: 'java', php: 'php', ruby: 'ruby' };
  const extensions = { csharp: '.cs', java: '.java', php: '.php', ruby: '.rb' };
  await temporary(async (dir) => {
    await generateAll({ out: join(dir, 'a') });
    for (const lang of SUPPORTED_LANGUAGES) {
      const parser = new Parser();
      if (lang in grammar) {
        const path = import.meta.resolve('tree-sitter-wasms/out/tree-sitter-' + grammar[lang] + '.wasm');
        parser.setLanguage(await Parser.Language.load(fileURLToPath(path)));
      }
      const second = join(dir, 'b', lang);
      const files = await generateClient({ lang, out: second, spec });
      assert.deepEqual(files, await filesFor(lang));
      for (const file of files) {
        const source = await readFile(join(second, file), 'utf8');
        assert.equal(await readFile(join(dir, 'a', lang, file), 'utf8'), source);
        assert.doesNotMatch(source, /__(?:MODELS|METHODS|REQUEST_TYPES)__|\{\{(?:method|model)/);
        if (lang in grammar && file.endsWith(extensions[lang])) {
          const tree = parser.parse(source);
          if (tree.rootNode.hasError) {
            const errors = tree.rootNode.descendantsOfType('ERROR');
            assert.fail(
              file +
                ' parse error: ' +
                JSON.stringify(errors.slice(0, 3).map((n) => [n.startPosition, n.text.slice(0, 120)])),
            );
          }
          tree.delete();
        }
      }
      parser.delete();
    }
  });
});

test('generated Python, Go and Rust exercise the authenticated loopback contract', async (t) => {
  const server = await mock(spec);
  try {
    assert.deepEqual(await loadSpec(server.url + '/openapi.json'), spec);
    await temporary(async (dir) => {
      const cargoHome = join(dir, 'cargo');
      const vendor = join(dir, 'sources');
      await mkdir(cargoHome);
      await mkdir(vendor);
      const bundle = fileURLToPath(new URL('./fixtures/rust-sources.tar.gz', import.meta.url));
      await run('tar', ['-xzf', bundle, '-C', vendor]);
      await writeFile(
        join(cargoHome, 'config.toml'),
        '[source.crates-io]\nreplace-with = "vendored"\n[source.vendored]\ndirectory = ' +
          JSON.stringify(vendor),
      );
      for (const [lang, cmd, args] of [
        ['python', 'python3', ['-m', 'unittest', '-v']],
        ['go', 'go', ['test', '-count=1', '-v', './...']],
        ['rust', 'cargo', ['test', '--offline', '--locked', '--', '--nocapture']],
      ])
        await t.test(lang, async () => {
          const cwd = join(dir, lang);
          await generateClient({ lang, out: cwd, spec });
          server.calls.length = 0;
          const env = {
            ...process.env,
            SIEBLY_BRIDGE_URL: server.url,
            SIEBLY_TEST_BRIDGE_URL: server.url,
            SIEBLY_BRIDGE_TOKEN: server.token,
            EXAMPLE_EXCHANGE: 'binance',
            EXAMPLE_SYMBOL: 'BTC/USDT',
            EXAMPLE_QUANTITY: '0.1',
            CARGO_HOME: cargoHome,
            GOCACHE: process.env.GOCACHE ?? join(dir, 'go-cache'),
          };
          const output = await run(cmd, args, { cwd, env });
          assert.ok(
            output.includes('binance bid=' + bid + ' ask=' + ask + ' preview=true dryRun=true'),
            output,
          );
          assert.deepEqual(
            server.calls.sort(),
            [
              '401',
              '/healthz',
              '/v1/stream/market',
              '/v1/exchanges',
              '/v1/market/quote',
              '/v1/market/order-book',
              '/v1/orders/preview',
              '/v1/orders/place',
            ].sort(),
          );
        });
    });
  } finally {
    await server.close();
  }
});
