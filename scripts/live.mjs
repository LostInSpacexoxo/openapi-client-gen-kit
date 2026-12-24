// Start a keyless sidecar. Only the sidecar communicates with exchange SDKs.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { generateClient, loadSpec } from '../dist/index.js';
import { run, temporary } from './process.mjs';

const {values} = parseArgs({options:{
  'bridge-bin':{type:'string'}, exchange:{type:'string',multiple:true}, npx:{type:'boolean'}
}});
const bin = values['bridge-bin'] ?? (values.npx ? 'npx' : 'siebly-sdk-bridge');
const token = randomBytes(32).toString('hex');
const args = values.npx ? ['--yes','--package=github:LostInSpacexoxo/siebly-sdk-bridge#v0.2.0','siebly-sdk-bridge'] : [];
const child = spawn(bin,[...args,'--http','--port','0'],{
  env:{PATH:process.env.PATH, SIEBLY_BRIDGE_TOKEN:token},
  stdio:['ignore','ignore','pipe']
});
const closed = once(child,'close');
closed.catch(()=>{}); // Startup errors also reject the readiness race below.
const lines = createInterface({input:child.stderr});
const timer = setTimeout(()=>child.kill(),120000).unref();
try {
  const url = await Promise.race([
    (async () => {
      for await (const line of lines) {
        try {
          const u = new URL(JSON.parse(line).url);
          if (u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)) return u.origin;
        } catch { /* npm may print installation progress before startup */ }
      }
      throw new Error('Bridge closed before reporting its loopback URL');
    })(),
    closed.then(()=>{ throw new Error('Bridge exited before listening'); })
  ]);
  clearTimeout(timer);
  const venues = await fetch(url+'/v1/exchanges',{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)}).then(r=>r.json());
  if (venues.mode !== 'dry-run') throw new Error('Expected a dry-run bridge');
  const spec = await loadSpec(url+'/openapi.json');
  const targets = [
    ['python','python3',['example.py']],
    ['go','go',['run','./cmd/example']],
    ['rust','cargo',['run','--quiet','--locked','--example','basic']]
  ];
  await temporary(async dir=>{
    const exchanges = values.exchange ?? venues.exchanges.map(x=>x.exchange);
    let failures = 0;
    for (const [lang,cmd,args] of targets) {
      const cwd = join(dir,lang);
      await generateClient({lang,out:cwd,spec});
      for (const exchange of exchanges) {
        const quote = ['coinbase','kraken'].includes(exchange) ? 'USD' : exchange === 'hyperliquid' ? 'USDC' : 'USDT';
        const env = {...process.env, SIEBLY_BRIDGE_URL:url, SIEBLY_BRIDGE_TOKEN:token,
          EXAMPLE_EXCHANGE:exchange, EXAMPLE_SYMBOL:'BTC/'+quote, GOTELEMETRY:'off'};
        try { console.log(lang+' '+await run(cmd,args,{cwd,env})); }
        catch (err) { failures++; console.error(lang+' '+exchange+' failed: '+err.message); }
      }
    }
    if (failures) throw new Error(failures+' live probe(s) failed');
  });
} finally {
  clearTimeout(timer);
  if (child.exitCode === null) child.kill();
  const watchdog = setTimeout(()=>child.kill('SIGKILL'),3000).unref();
  try { await closed; } finally { clearTimeout(watchdog); }
}
