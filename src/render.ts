import { pascal, snake, type Contract, type Type, type Field, type Model, type Endpoint } from './model.js';

export const SUPPORTED_LANGUAGES = ['python', 'go', 'rust', 'csharp', 'java', 'php', 'ruby'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

const scalarNames: Record<Language, Record<string, string>> = {
  python: { string: 'str', integer: 'int', boolean: 'bool', object: 'dict', number: 'float' },
  go: { string: 'string', integer: 'int64', boolean: 'bool', object: 'map[string]any', number: 'float64' },
  rust: { string: 'String', integer: 'i64', boolean: 'bool', object: 'serde_json::Value', number: 'f64' },
  csharp: { string: 'string', integer: 'long', boolean: 'bool', object: 'JsonElement', number: 'double' },
  java: { string: 'String', integer: 'Long', boolean: 'Boolean', object: 'JsonNode', number: 'Double' },
  php: { string: 'string', integer: 'int', boolean: 'bool', object: 'array', number: 'float' },
  ruby: {
    string: 'String',
    integer: 'Integer',
    boolean: 'bool',
    object: 'Hash[String, untyped]',
    number: 'Float',
  },
};

function typeName(lang: Language, type: Type, optional = false): string {
  let name = scalarNames[lang][type.name] ?? type.name;
  if (name === 'Error') name = 'BridgeErrorDetail';
  if (type.array) {
    const item = typeName(lang, type.array);
    name = {
      python: `list[${item}]`,
      go: `[]${item}`,
      rust: `Vec<${item}>`,
      csharp: `${item}[]`,
      java: `List<${item}>`,
      php: 'array',
      ruby: `Array[${item}]`,
    }[lang];
  }
  if (optional || type.nullable) {
    return {
      python: `${name} | None`,
      go: `*${name}`,
      rust: `Option<${name}>`,
      csharp: `${name}?`,
      java: name,
      php: `?${name}`,
      ruby: `(${name} | nil)`,
    }[lang];
  }
  return name;
}

// Native JSON decoders in PHP and Ruby need an explicit type for each array element.
function decodeField(lang: 'php' | 'ruby', type: Type, value: string, depth = 0): string {
  if (type.array) {
    const item = (lang === 'php' ? '$item' : 'item') + depth;
    const element = decodeField(lang, type.array, item, depth + 1);
    return lang === 'php'
      ? `array_map(fn(${item}) => ${element}, ${value})`
      : `${value}.map { |${item}| ${element} }`;
  }
  if (!/^[A-Z]/.test(type.name)) return value;
  const name = typeName(lang, { name: type.name });
  return lang === 'php' ? `${name}::fromWire(${value})` : `${name}.from_wire(${value})`;
}

function rubyWireType(t: Type): string {
  if (t.array) return `[${rubyWireType(t.array)}]`;
  return t.name === 'boolean' ? ':bool' : typeName('ruby', { name: t.name });
}

function phpListGuard(key: string, t: Type): string {
  const tests: Record<string, string> = {
    string: 'is_string($item)',
    integer: 'is_int($item)',
    boolean: 'is_bool($item)',
    number: 'is_numeric($item)',
  };
  const match = tests[t.name] ?? `$item instanceof ${t.name}`;
  return `        if ($${key} !== null) {
            if (!array_is_list($${key})) throw new \\TypeError('Expected list for ${key}');
            foreach ($${key} as $item) {
                if (!(${match})) throw new \\TypeError('Invalid element in ${key}');
            }
        }`;
}

function modelSource(lang: Language, model: Model, rbs: boolean, request: boolean): string {
  const name = typeName(lang, { name: model.name });
  // Required positional parameters precede optional ones on languages that use constructors.
  const fields = [...model.fields].sort((a, b) => Number(a.optional) - Number(b.optional));
  const fieldType = (f: Field) => typeName(lang, f.type, f.optional);
  switch (lang) {
    case 'python': {
      const body = fields.map((f) => `    ${f.key}: ${fieldType(f)}${f.optional ? ' = None' : ''}`);
      return `@dataclass(kw_only=True, slots=True)\nclass ${name}:\n${body.join('\n') || '    pass'}`;
    }
    case 'go': {
      const members = fields.map(
        (f) => `\t${pascal(f.key)} ${fieldType(f)} \`json:"${f.key}${f.optional ? ',omitempty' : ''}"\``,
      );
      return `type ${name} struct {\n${members.join('\n')}\n}`;
    }
    case 'rust': {
      const members = fields.map((f) => {
        const key = f.key === 'type' ? 'r#type' : snake(f.key);
        const omit = f.optional ? ', skip_serializing_if = "Option::is_none"' : '';
        return `    #[serde(rename = "${f.key}"${omit})]\n    pub ${key}: ${fieldType(f)},`;
      });
      return `#[derive(Debug, Default, Serialize, Deserialize)]\npub struct ${name} {\n${members.join('\n')}\n}`;
    }
    case 'csharp': {
      const params = fields.map(
        (f) =>
          `    [property: JsonPropertyName("${f.key}")] ${fieldType(f)} ${pascal(f.key)}${f.optional ? ' = null' : ''}`,
      );
      return `public sealed record ${name}(\n${params.join(',\n')});`;
    }
    case 'java': {
      const params = fields.map((f) => `        ${fieldType(f)} ${f.key}`);
      return `    public record ${name}(\n${params.join(',\n')}) {}`;
    }
    case 'php': {
      const params = fields.map(
        (f) => `        public ${fieldType(f)} $${f.key}${f.optional ? ' = null' : ''}`,
      );
      const guards = request
        ? fields.flatMap((f) => (f.type.array ? [phpListGuard(f.key, f.type.array)] : []))
        : [];
      const args = fields.map((f) => {
        const raw = `$data['${f.key}']`;
        const decoded = decodeField(lang, f.type, raw);
        return (
          '            ' + (f.optional || f.type.nullable ? `isset(${raw}) ? ${decoded} : null` : decoded)
        );
      });
      return `final readonly class ${name} implements JsonSerializable {
    public function __construct(
${params.join(',\n')}
    ) {${guards.length ? '\n' + guards.join('\n') + '\n    ' : ''}}
    public function jsonSerialize(): object {
        return (object) array_filter(get_object_vars($this), fn($v) => $v !== null);
    }
    public static function fromWire(array $data): self {
        return new self(
${args.join(',\n')}
        );
    }
}`;
    }
    case 'ruby': {
      if (rbs) {
        const keywords = fields.map((f) => `${f.optional ? '?' : ''}${f.key}: ${fieldType(f)}`);
        const readers = fields.map((f) => `    attr_reader ${f.key}: ${fieldType(f)}`);
        return `  class ${name} < Data\n    def initialize: (${keywords.join(', ')}) -> void\n${readers.join('\n')}\n  end`;
      }
      const members = fields.map((f) => ':' + f.key);
      const params = fields.map((f) => f.key + (f.optional ? ': nil' : ':'));
      const args = fields.map((f) => {
        const raw = `data["${f.key}"]`;
        const decoded = decodeField(lang, f.type, raw);
        return `${f.key}: ${decoded !== raw && (f.optional || f.type.nullable) ? raw + ' && ' : ''}${decoded}`;
      });
      return `  ${name} = Data.define(${members.join(', ')}) do
    def initialize(${params.join(', ')})
      super
    end
    def self.from_wire(data)
      new(${args.join(',\n          ')})
    end
  end`;
    }
  }
}

function methodSource(lang: Language, e: Endpoint, rbs: boolean): string {
  const { id, input, output, stream } = e;
  const args = JSON.stringify(e.method) + ', ' + JSON.stringify(e.path);
  switch (lang) {
    case 'python': {
      const params = input ? `, params: ${input}` : '';
      const body = input ? `_encode(${input}, params)` : 'None';
      const finish = stream
        ? 'return response'
        : `with response:\n            return _decode(${output}, json.load(response))`;
      return `    def ${snake(id)}(self${params}) -> ${stream ? 'HTTPResponse' : output}:
        response = self._request(${args}, ${body}, stream=${stream ? 'True' : 'False'})
        ${finish}`;
    }
    case 'go': {
      const params = input ? ', params ' + input : '';
      const open = `c.open(ctx, ${args}, ${input ? 'params' : 'nil'}, ${stream})`;
      return `func (c *Client) ${pascal(id)}(ctx context.Context${params}) (${stream ? 'io.ReadCloser' : '*' + output}, error) {
    return ${stream ? open : `decode[${output}](${open})`}
}`;
    }
    case 'rust': {
      const params = input ? ', params: &' + input : '';
      const body = input ? 'serde_json::to_value(params)?' : 'Value::Null';
      return `    pub fn ${snake(id)}(&self${params}) -> Result<${stream ? 'BufReader<TcpStream>' : output}, ClientError> {
        let response = self.open(${args}, ${body}, ${stream})?;
        ${stream ? 'Ok(response)' : 'Ok(serde_json::from_reader(response)?)'}
    }`;
    }
    case 'csharp': {
      const params = input ? input + ' args, ' : '';
      const send = stream ? 'OpenStream' : `Send<${output}>`;
      return `    public Task<${stream ? 'Stream' : output}> ${pascal(id)}Async(${params}CancellationToken ct = default) =>
        ${send}(${args}, ${input ? 'args' : 'null'}, ct);`;
    }
    case 'java': {
      const open = `open(${args}, ${input ? 'params' : 'null'}, ${stream})`;
      const body = stream
        ? `return ${open};`
        : `try (var body = ${open}) {
            return json.readValue(body, ${output}.class);
        }`;
      return `    public ${stream ? 'InputStream' : output} ${id}(${input ? input + ' params' : ''}) throws IOException, InterruptedException {
        ${body}
    }`;
    }
    case 'php': {
      const params = [input && input + ' $params', stream && 'callable $onBytes'].filter(Boolean).join(', ');
      const call = `$this->request(${args}, ${input ? '$params' : 'null'}${stream ? ', $onBytes' : ''})`;
      return `    public function ${id}(${params}): ${stream ? 'void' : output} {
        ${stream ? call : `return ${output}::fromWire(${call})`};
    }`;
    }
    case 'ruby': {
      if (rbs)
        return `    def ${snake(id)}: (${input ?? ''}) ${stream ? '{ (String) -> void } -> void' : '-> ' + output}`;
      const params = input ? `(params${stream ? ', &on_bytes' : ''})` : '';
      const data = input ? `wire(${input}, params)` : 'nil';
      const call = `request(${args}, ${data}${stream ? ', &on_bytes' : ''})`;
      return `    def ${snake(id)}${params}
      ${stream ? call : `${output}.from_wire(${call})`}
    end`;
    }
  }
}

export function render(lang: Language, contract: Contract, file: string): Record<string, string> {
  const rbs = file.endsWith('.rbs');
  const models = contract.models.map((m) => modelSource(lang, m, rbs, contract.requestModels.has(m.name)));
  const methods = contract.endpoints.map((e) => methodSource(lang, e, rbs));
  const requestTypes =
    lang === 'ruby'
      ? contract.models
          .filter((m) => contract.requestModels.has(m.name))
          .map((m) => {
            const fields = m.fields.map((f) => `${f.key}: ${rubyWireType(f.type)}`);
            return `    ${m.name} => {${fields.join(', ')}}`;
          })
      : [];
  return {
    MODELS: models.join('\n\n'),
    METHODS: methods.join('\n\n'),
    REQUEST_TYPES: requestTypes.join(',\n'),
  };
}
