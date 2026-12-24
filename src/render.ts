import { pascal, snake, type Contract, type Type, type Field, type Endpoint } from './model.js';

export const SUPPORTED_LANGUAGES = ['python','go','rust','csharp','java','php','ruby'] as const;
export type Language = typeof SUPPORTED_LANGUAGES[number];
const primitives: Record<Language, string[]> = {
  python: ['str','int','bool','dict','float'], go: ['string','int64','bool','map[string]any','float64'],
  rust: ['String','i64','bool','serde_json::Value','f64'], csharp: ['string','long','bool','JsonElement','double'],
  java: ['String','Long','Boolean','JsonNode','Double'], php: ['string','int','bool','array','float'],
  ruby: ['String','Integer','bool','Hash[String, untyped]','Float']
};
function type(lang: Language, t: Type, optional = false): string {
  let name = primitives[lang][['string','integer','boolean','object','number'].indexOf(t.name)] ?? t.name;
  if (name === 'Error') name = 'BridgeErrorDetail';
  if (t.array) {
    const item = type(lang,t.array);
    name = {python:'list['+item+']', go:'[]'+item, rust:'Vec<'+item+'>', csharp:item+'[]', java:'List<'+item+'>', php:'array', ruby:'Array['+item+']'}[lang];
  }
  if (optional || t.nullable) {
    return {python:name+' | None',go:'*'+name,rust:'Option<'+name+'>',csharp:name+'?',java:name,php:'?'+name,ruby:'('+name+' | nil)'}[lang];
  }
  return name;
}
const names = (f: Field) => [f.optional ? 1 : 0, f.key] as const;
function ordered(fields: Field[]) {
  return [...fields].sort((a,b) => names(a)[0]-names(b)[0]);
}
function rustKey(key: string) { return key === 'type' ? 'r#type' : snake(key); }
function phpDecode(t: Type, value: string): string {
  if (t.array) return 'array_map(fn($item) => ' + phpDecode(t.array, '$item') + ', ' + value + ')';
  return /^[A-Z]/.test(t.name) ? type('php',{name:t.name})+'::fromWire('+value+')' : value;
}
function rubyDecode(t: Type, value: string, depth = 0): string {
  const item = 'item' + depth;
  if (t.array) return value+'.map { |'+item+'| '+rubyDecode(t.array,item,depth+1)+' }';
  return /^[A-Z]/.test(t.name) ? type('ruby',{name:t.name})+'.from_wire('+value+')' : value;
}
export function render(lang: Language, c: Contract, file: string): Record<string,string> {
  const rbs = file.endsWith('.rbs');
  const models = c.models.map(m => {
    const n = type(lang,{name:m.name});
    const fs = ordered(m.fields);
    const fieldType = (f: Field) => type(lang, f.type, f.optional);
    switch (lang) {
      case 'python': return '@dataclass(kw_only=True, slots=True)\nclass '+n+':\n'+(fs.map(f=>'    '+f.key+': '+fieldType(f)+(f.optional?' = None':'')).join('\n') || '    pass');
      case 'go': return 'type '+n+' struct {\n'+fs.map(f=>'\t'+pascal(f.key)+' '+fieldType(f)+' `json:"'+f.key+(f.optional?',omitempty':'')+'"`').join('\n')+'\n}';
      case 'rust': return '#[derive(Debug, Default, Serialize, Deserialize)]\npub struct '+n+' {\n'+fs.map(f=>'    #[serde(rename = "'+f.key+'"'+(f.optional?', skip_serializing_if = "Option::is_none"':'')+')]\n    pub '+rustKey(f.key)+': '+fieldType(f)+',').join('\n')+'\n}';
      case 'csharp': return 'public sealed record '+n+'(\n'+fs.map(f=>'    [property: JsonPropertyName("'+f.key+'")] '+fieldType(f)+' '+pascal(f.key)+(f.optional?' = null':'')).join(',\n')+');';
      case 'java': return '    public record '+n+'(\n'+fs.map(f=>'        '+fieldType(f)+' '+f.key).join(',\n')+') {}';
      case 'php': return 'final readonly class '+n+' implements JsonSerializable {\n    public function __construct(\n'+fs.map(f=>'        public '+fieldType(f)+' $'+f.key+(f.optional?' = null':'')).join(',\n')+'\n    ) {}\n    public function jsonSerialize(): object { return (object) array_filter(get_object_vars($this), fn($v) => $v !== null); }\n    public static function fromWire(array $data): self {\n        return new self(\n'+fs.map(f=>{
        const raw="$data['"+f.key+"']";
        const expr=phpDecode(f.type,raw);
        return '            '+(f.optional || f.type.nullable ? 'isset('+raw+') ? '+expr+' : null' : expr);
      }).join(',\n')+'\n        );\n    }\n}';
      case 'ruby': {
        if (rbs) return '  class '+n+' < Data\n    def initialize: ('+fs.map(f=>(f.optional?'?':'')+f.key+': '+fieldType(f)).join(', ')+') -> void\n'+fs.map(f=>'    attr_reader '+f.key+': '+fieldType(f)).join('\n')+'\n  end';
        return '  '+n+' = Data.define('+fs.map(f=>':'+f.key).join(', ')+') do\n    def initialize('+fs.map(f=>f.key+':'+(f.optional?' nil':'')).join(', ')+')\n      super\n    end\n    def self.from_wire(data)\n      new('+fs.map(f=>{
          const raw='data["'+f.key+'"]';
          return f.key+': '+(f.optional || f.type.nullable ? raw+' && ' : '')+rubyDecode(f.type,raw);
        }).join(',\n          ')+')\n    end\n  end';
      }
    }
  }).join('\n\n');
  function method(e: Endpoint) {
    const {id,input,output,stream,path} = e;
    const args = JSON.stringify(e.method)+', '+JSON.stringify(path);
    switch (lang) {
      case 'python': return '    def '+snake(id)+'(self'+(input?', params: '+input:'')+') -> '+(stream?'HTTPResponse':output)+':\n'+(input?'        body = _encode('+input+', params)\n':'')+'        response = self._request('+args+', '+(input?'body':'None')+', stream='+ (stream?'True':'False')+')\n'+(stream?'        return response':'        with response:\n            return _decode('+output+', json.load(response))');
      case 'go': return 'func (c *Client) '+pascal(id)+'(ctx context.Context'+(input?', params '+input:'')+') ('+(stream?'io.ReadCloser':'*'+output)+', error) {\n'+(stream?'\treturn c.open(ctx, '+args+', params, true)':'\treturn decode['+output+'](c.open(ctx, '+args+', '+(input?'params':'nil')+', false))')+'\n}';
      case 'rust': return '    pub fn '+snake(id)+'(&self'+(input?', params: &'+input:'')+') -> Result<'+(stream?'BufReader<TcpStream>':output)+', ClientError> {\n        let response = self.open('+args+', '+(input?'serde_json::to_value(params)?':'Value::Null')+', '+stream+')?;\n        '+(stream?'Ok(response)':'Ok(serde_json::from_reader(response)?)')+'\n    }';
      case 'csharp': return '    public Task<'+(stream?'Stream':output)+'> '+pascal(id)+'Async('+(input?input+' args, ':'')+'CancellationToken ct = default) =>\n        '+(stream?'OpenStream':'Send<'+output+'>')+'('+args+', '+(input?'args':'null')+', ct);';
      case 'java': return '    public '+(stream?'InputStream':output)+' '+id+'('+(input?input+' params':'')+') throws IOException, InterruptedException {\n'+(stream?'        return open('+args+', params, true);':'        try (var body = open('+args+', '+(input?'params':'null')+', false)) {\n            return json.readValue(body, '+output+'.class);\n        }')+'\n    }';
      case 'php': return '    public function '+id+'('+(input?input+' $params':'')+(stream?', callable $onBytes':'')+'): '+(stream?'void':output)+' {\n        '+(stream?'$this->request('+args+', $params, $onBytes);':'return '+output+'::fromWire($this->request('+args+', '+(input?'$params':'null')+'));')+'\n    }';
      case 'ruby': {
        if (rbs) return '    def '+snake(id)+': ('+(input??'')+') '+(stream?'{ (String) -> void } -> void':'-> '+output);
        return '    def '+snake(id)+(input?'(params'+(stream?', &on_bytes':'')+')':'')+'\n'+(input?'      raise TypeError unless params.instance_of?('+input+')\n':'')+'      '+(stream?'request('+args+', params, &on_bytes)':output+'.from_wire(request('+args+', '+(input?'params':'nil')+'))')+'\n    end';
      }
    }
  }
  return {MODELS:models,METHODS:c.endpoints.map(method).join('\n\n')};
}
