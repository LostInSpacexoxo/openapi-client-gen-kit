// Isolate compilers and generated native executables as well as Node.
import { spawnSync } from 'node:child_process';
const node = [process.execPath, '--test', 'test/generator.test.mjs'];
const launcher =
  process.platform === 'darwin'
    ? [
        'sandbox-exec',
        '-p',
        '(version 1)(allow default)(deny network-outbound)(allow network-outbound (remote ip "localhost:*"))',
        ...node,
      ]
    : [
        'unshare',
        '--user',
        '--map-root-user',
        '--net',
        'sh',
        '-ec',
        'ip link set lo up && exec "$@"',
        'offline-tests',
        ...node,
      ];
const result = spawnSync(launcher[0], launcher.slice(1), {
  stdio: 'inherit',
  env: {
    ...process.env,
    CARGO_NET_OFFLINE: 'true',
    GOPROXY: 'off',
    GOSUMDB: 'off',
    GOTOOLCHAIN: 'local',
    GOTELEMETRY: 'off',
    NO_PROXY: '*',
    no_proxy: '*',
  },
});
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
