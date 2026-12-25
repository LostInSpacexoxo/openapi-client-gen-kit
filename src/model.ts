import { operations, type Schema, type Spec } from './spec.js';

export const pascal = (s: string) =>
  s
    .split('_')
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('');
export const snake = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
export interface Type {
  name: string;
  array?: Type;
  nullable?: boolean;
}
export interface Field {
  key: string;
  type: Type;
  optional: boolean;
}
export interface Model {
  name: string;
  fields: Field[];
}
export interface Endpoint {
  id: string;
  path: string;
  method: string;
  input?: string;
  output: string;
  stream: boolean;
}
export interface Contract {
  models: Model[];
  endpoints: Endpoint[];
  requestModels: Set<string>;
}

function identifier(s: string) {
  if (!/^[a-zA-Z][a-zA-Z0-9_]*$/.test(s)) throw new Error('Unsupported bridge identifier ' + s);
  return s;
}
export function contract(spec: Spec): Contract {
  const models = new Map<string, Model>();
  const components = spec.components?.schemas ?? {};
  function resolve(s: Schema): Schema {
    if (!s.$ref) return s;
    const target = components[s.$ref.replace(/^#\/components\/schemas\//, '')];
    if (!target) throw new Error('Expected component schema ' + s.$ref);
    return target;
  }
  function typeOf(schema: Schema, hint: string): Type {
    if (schema.$ref) hint = pascal(identifier(schema.$ref.split('/').at(-1)!));
    const s = resolve(schema);
    const variants = s.anyOf ?? s.oneOf;
    if (variants) {
      const values = variants.filter((v) => v.type !== 'null');
      if (values.length === 1)
        return { ...typeOf(values[0], hint), nullable: values.length < variants.length };
      // Bridge success/error rows and alternate order selectors share a wire object.
      if (values.every((v) => v.properties)) {
        const properties = Object.assign({}, ...values.map((v) => v.properties));
        const required = values[0].required?.filter((k) => values.every((v) => v.required?.includes(k)));
        return typeOf({ type: 'object', properties, required }, hint);
      }
      throw new Error('Unsupported union in ' + hint);
    }
    if (Array.isArray(s.type)) {
      const names = s.type.filter((t) => t !== 'null');
      if (names.length !== 1) throw new Error('Unsupported union in ' + hint);
      return { ...typeOf({ ...s, type: names[0] }, hint), nullable: names.length !== s.type.length };
    }
    if (s.type === 'array') {
      const item = s.items || s.prefixItems?.[0];
      if (!item) throw new Error('Missing array item type in ' + hint);
      return { name: 'array', array: typeOf(item, hint + 'Item') };
    }
    if (s.properties) {
      if (!models.has(hint)) {
        const fields: Field[] = [];
        models.set(hint, { name: hint, fields });
        for (const [key, child] of Object.entries(s.properties)) {
          identifier(key);
          fields.push({ key, type: typeOf(child, hint + pascal(key)), optional: !s.required?.includes(key) });
        }
      }
      return { name: hint };
    }
    const name = s.type ?? typeof (s.const ?? s.enum?.[0]);
    if (!['string', 'integer', 'boolean', 'object', 'number'].includes(name))
      throw new Error('Unsupported field in ' + hint);
    return { name };
  }
  typeOf({ $ref: '#/components/schemas/ErrorResponse' }, 'ErrorResponse');
  const endpoints: Endpoint[] = [];
  for (const { path, method, op } of operations(spec)) {
    // JSON-RPC is an alternate transport for these same operations.
    if (path === '/rpc' || op.responses['101']) continue;
    if (!/^\/(?!\/)[a-zA-Z0-9/._-]*$/.test(path) || path.split('/').includes('..'))
      throw new Error('Unsupported bridge path ' + path);
    const id = identifier(op.operationId ?? '');
    const media = op.responses['200']?.content;
    const stream = Boolean(media?.['text/event-stream']);
    let body = op.requestBody?.content?.['application/json']?.schema;
    if (op.parameters?.length) {
      if (!stream || op.parameters.some((p) => p.in !== 'query'))
        throw new Error('Unsupported parameters in ' + id);
      body = {
        type: 'object',
        properties: Object.fromEntries(op.parameters.map((p) => [p.name, p.schema])),
        required: op.parameters.filter((p) => p.required).map((p) => p.name),
      };
    }
    const input = body && typeOf(body, pascal(id) + 'Params').name;
    const result = media?.['application/json']?.schema;
    if (!stream && !result) throw new Error('Expected JSON response in ' + id);
    const output = stream ? 'stream' : typeOf(result!, pascal(id) + 'Result').name;
    endpoints.push({ id, path, method, input, output, stream });
  }
  const requestModels = new Set<string>();
  function visitInput(name: string) {
    if (requestModels.has(name)) return;
    const model = models.get(name);
    if (!model) throw new Error('Expected a typed request object: ' + name);
    requestModels.add(name);
    for (const field of model.fields) {
      if (/api.?key|secret|passphrase|password|private.?key|token/i.test(field.key)) {
        throw new Error('Bridge request models cannot contain credential fields: ' + field.key);
      }
      let t = field.type;
      while (t.array) t = t.array;
      if (t.name === 'object') throw new Error('Unconstrained request object: ' + field.key);
      if (models.has(t.name)) visitInput(t.name);
    }
  }
  for (const endpoint of endpoints) if (endpoint.input) visitInput(endpoint.input);
  return { models: [...models.values()], endpoints, requestModels };
}
