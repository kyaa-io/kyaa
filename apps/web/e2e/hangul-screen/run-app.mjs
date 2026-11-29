// 화면 한글 검사용 앱 실행: 실제 next dev 를 가짜 값과 fixture-rest 에 붙인다(외부 서비스·비밀 값 없음).
//   node e2e/hangul-screen/run-app.mjs <저장소 루트> <앱 포트> <fixture 포트>
import { spawn } from 'node:child_process';
import { join } from 'node:path';

const [worktree, port = '3612', rest = '33612'] = process.argv.slice(2);
const app = `http://localhost:${port}`;
const address = '0x0000000000000000000000000000000000000001';
const env = {
  PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, LANG: 'en_US.UTF-8',
  // 케미 탭은 서버 값으로 연다(검사 대상).
  CHEMI_TAB: 'true', APP_ENV: 'dev',
  // 힙 상한은 4096 이하(메모리가 빠듯한 장비는 HANGUL_NODE_OPTIONS 로 더 낮춘다).
  NODE_OPTIONS: process.env.HANGUL_NODE_OPTIONS || '--max-old-space-size=4096', NEXT_TELEMETRY_DISABLED: '1', NEXT_DEV_FS_CACHE: '0',
  NEXT_PUBLIC_APP_URL: app, APP_URL: app,
  NEXT_PUBLIC_PRIVY_APP_ID: 'fixture-app', PRIVY_APP_ID: 'fixture-app', PRIVY_APP_SECRET: 'fixture-not-a-secret',
  NEXT_PUBLIC_BYUS_DATA_ENVIRONMENT: 'development', BYUS_DATA_ENVIRONMENT: 'development',
  NEXT_PUBLIC_PRIVY_APP_ENVIRONMENT: 'development', PRIVY_APP_ENVIRONMENT: 'development',
  AUTH_PROVIDER: 'cognito', COGNITO_USER_POOL_ID: 'ap-northeast-2_fixture1', COGNITO_CLIENT_ID: 'fixture', COGNITO_DOMAIN: 'https://fixture.example.invalid',
  COGNITO_REDIRECT_URI: `${app}/api/auth/cognito/callback`, COGNITO_LOGOUT_URI: `${app}/login`, AUTH_COOKIE_SECRET: Buffer.alloc(32, 1).toString('base64'),
  SUPABASE_URL: 'https://fixture.example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'fixture-service-role-not-a-key',
  POSTGREST_URL: `http://127.0.0.1:${rest}`, POSTGREST_SERVICE_TOKEN: 'fixture-token-not-a-secret-0000000000000000',
  GIWA_CHAIN_ID: '91342', GIWA_RPC_URL: 'https://fixture.example.invalid', GIWA_EXPLORER_URL: 'https://fixture.example.invalid',
  BYUS_PASSPORT_CONTRACT_ADDRESS: address, BYUS_STAMP_CONTRACT_ADDRESS: address, BYUS_RELAYER_ADDRESS: address,
};
const child = spawn(join(worktree, 'node_modules/.bin/next'), ['dev', '--hostname', '127.0.0.1', '--port', port], { cwd: join(worktree, 'apps/web'), env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => child.kill(signal));
child.on('exit', (code) => process.exit(code ?? 0));
