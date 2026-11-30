import { resolve } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const root = resolve(__dirname, "../../../..");
const port = Number(process.env.HANGUL_APP_PORT || 3612);
const restPort = Number(process.env.HANGUL_REST_PORT || 33612);
// 이미 띄운 예시 데이터 앱을 다시 쓰려면 HANGUL_BASE_URL 을 준다(그때는 서버를 띄우지 않는다).
const external = process.env.HANGUL_BASE_URL?.trim();
const baseURL = external || `http://localhost:${port}`;

export default defineConfig({
  testDir: ".",
  testMatch: /\.spec\.ts$/,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [["list"]],
  outputDir: "../../test-results/hangul-screen",
  // next dev 는 처음 여는 화면을 그때 컴파일한다.
  timeout: 900_000,
  use: { baseURL, ...devices["Desktop Chrome"] },
  webServer: external ? undefined : [
    { command: `node ${resolve(__dirname, "fixture-rest.mjs")} ${restPort}`, url: `http://127.0.0.1:${restPort}/health`, reuseExistingServer: false, timeout: 30_000 },
    { command: `node ${resolve(__dirname, "run-app.mjs")} ${root} ${port} ${restPort}`, url: `${baseURL}/api/health/live`, reuseExistingServer: false, timeout: 300_000 },
  ],
});
