import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Ajv2020 } from 'ajv/dist/2020.js';
import { fullFormats } from 'ajv-formats/dist/formats.js';

export interface Schema {
  type?: string | string[];
  $ref?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  anyOf?: Schema[];
  oneOf?: Schema[];
  items?: Schema | false;
  prefixItems?: Schema[];
  const?: unknown;
  enum?: unknown[];
}
interface Media {
  content?: Record<string, { schema?: Schema }>;
}
interface Operation {
  operationId?: string;
  requestBody?: Media;
  responses: Record<string, Media>;
  parameters?: { name: string; in: string; required?: boolean; schema: Schema }[];
}
export interface Spec {
  openapi: string;
  info: { title: string; version: string };
  paths: Record<string, Record<string, Operation>>;
  components?: { schemas?: Record<string, Schema> };
}
const require = createRequire(import.meta.url);
const ajv = new Ajv2020({ strict: false, formats: { ...fullFormats, 'media-range': true } });
// Bind the OpenAPI dialect's schema extension point to the bridge's 2020-12 dialect.
const envelope = require('@apidevtools/openapi-schemas/schemas/v3.1/schema.json');
const validate = ajv.compile(
  JSON.parse(JSON.stringify(envelope), (_, value) =>
    value?.$dynamicRef === '#meta' ? { $ref: 'https://json-schema.org/draft/2020-12/schema' } : value,
  ),
);

export function checkSpec(value: unknown): asserts value is Spec {
  if (!validate(value)) throw new Error('Invalid OpenAPI 3.1 document: ' + ajv.errorsText(validate.errors));
  const spec = value as Spec;
  if (!spec.paths) throw new Error('Expected HTTP paths');
  const schemas = spec.components?.schemas ?? {};
  for (const [name, schema] of Object.entries(schemas)) {
    if (!ajv.validateSchema(schema)) throw new Error('Invalid JSON Schema: ' + name);
  }
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return;
    if ('$ref' in node) {
      const ref = node.$ref;
      if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error('Expected a local reference');
      let target: unknown = spec;
      for (const part of ref.slice(2).split('/')) {
        const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
        if (!target || typeof target !== 'object' || !Object.hasOwn(target, key))
          throw new Error('Unresolved reference: ' + ref);
        target = (target as Record<string, unknown>)[key];
      }
    }
    Object.values(node).forEach(visit);
  }
  visit(spec);
}
export async function loadSpec(source?: string): Promise<Spec> {
  let value: unknown;
  if (source && /^https?:\/\//i.test(source)) {
    const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error('Spec download returned HTTP ' + response.status);
    value = await response.json();
  } else {
    value = JSON.parse(
      await readFile(source ?? new URL('../spec/siebly-sdk-bridge-openapi.json', import.meta.url), 'utf8'),
    );
  }
  checkSpec(value);
  return value;
}
export function operations(spec: Spec) {
  return Object.entries(spec.paths)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .flatMap(([path, item]) =>
      Object.entries(item)
        .filter(([method]) => /^(get|post|put|delete|patch|head|options|trace)$/.test(method))
        .map(([method, op]) => ({ path, method: method.toUpperCase(), op })),
    );
}
