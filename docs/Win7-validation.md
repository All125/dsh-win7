# Windows 7 Validation Record (`0.2.3-alpha.3-win7`)

## Host-Side Verification (Completed)
- **Node 18.20.2 Static & V8 Parse Audit (`audit_023.mjs`)**: Scanned `8,620` JS/MJS/CJS files under `runtime\node_modules`; `0` missing static `node:*` exports (only optional dynamic `node:sqlite` in sqlite persistence/query & undici cache store), `0` runtime `import.meta.{main,dirname,filename}` hits, and `0` V8 `18.20.2` syntax errors in active runtime code (only unused `fontkit/src/*` ES modules and `node-domexception/.history/*`).
- **Node 18.20.2 Module Smoke Import**: Successfully imported `undici`, `@deepseek-ai/dsh-http-proxy`, `@deepseek-ai/dsh-llm`, `@deepseek-ai/dsh-session-persistence-jsonl`, `@deepseek-ai/dsh-session-persistence-sqlite`, `@deepseek-ai/dsh-win32-process`, `@deepseek-ai/dsh-ptc-runtime-node`, `@deepseek-ai/dsh-api-session-controller`, and `@deepseek-ai/dsh-app-boot`.
- **Desktop Shell Binary**: `dsh-desktop-win7.exe` (`3,220,480` bytes), PE32+ `0x20b`, OS/Subsystem `6.1`, `--version` -> `0.2.3-alpha.3-win7`.
- **CLI Version Smoke**: `@deepseek-ai/dsh/lib/bin.js --version` under bundled Node `18.20.2` + `node18-compat.cjs` -> `0.2.3-alpha.3`.
- **Standalone Host HTTP Smoke**: Booted `dsh-desktop-host` with isolated `DSH_HOME`; `GET /` (unauthenticated) -> `401`, `GET /?token=...` -> `303`, `GET /` (cookie session) -> `200`, all `10` referenced HTML/plugin combo/asset URLs -> `200`, `182` plugin client entries mounted with `dsh-client-ui-directory-picker-browse` active (`native`/`auto` absent), zero host stderr errors.
- **Host WebView2 109 + CDP `9334` Smoke**: Rendered React UI cleanly (`hasBootLoader: false`, `hasDshWin7Invoke: "function"`, `hasShowDirectoryPicker: "function"`), `scriptFailedToParse: 0`, `exceptions: 0`, `httpErrors (>=400): 0`, `consoleErrors: 0`, `WM_CLOSE` exit code `0`, `0` orphan processes, clean `shell.log` / `host.log`.

## Windows 7 SP1 x64 VM Acceptance Verification (Completed)
Tested inside a Windows 7 SP1 x64 VM (Build `7601`), extracted into `C:\dsh\DSH-Win7-0.2.3-alpha3` with isolated profile `DSH_DESKTOP_WIN7_HOME=%APPDATA%\DeepSeekHarness-Win7-023alpha3-vt` (never modifying existing `0.2.2-rc3` or `%APPDATA%\DeepSeekHarness-Win7`):
- **Archive & Checksum Verification**: Windows 7 Explorer `Shell.Application` verified single top-level folder `DSH-Win7-0.2.3-alpha3`; extracted `6,034` directories / `29,997` files; verified all `29,996` `SHA256SUMS.txt` entries with extracted `node\node.exe` (`{"files":29996,"bad":[]}`).
- **Guest Binary & CLI Check**: `dsh-desktop-win7.exe --version` -> `0.2.3-alpha.3-win7`; `@deepseek-ai/dsh/lib/bin.js --version` -> `0.2.3-alpha.3`.
- **WebView2 109 + CDP `9333` Live Verification**:
  - `navigator.userAgent`: `Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36 Edg/109.0.1518.140` (`Windows NT 6.1`).
  - Aero title bar rendered `DeepSeek Harness 0.2.3-alpha.3-win7 · Windows 7`.
  - Clean reload + UI interactions: `Debugger.scriptFailedToParse: 0`, `Runtime.exceptionThrown: 0`, `HTTP >= 400: 0`, `consoleErrors: 0`, `hasBootLoader: false`, `window.dshWin7Invoke === "function"`, `window.showDirectoryPicker === "function"`.
  - Interactive UI verification: dismissed onboarding (`继续`), opened Browse directory picker (`选择工作区目录`, directory listing responsive with no WebView2 109 main-thread freeze), opened Plugins (`插件` & `连接器`), and opened Settings (`设置` -> `通用设置`), confirming `版本与更新` shows `当前版本：0.2.3-alpha.3`.
- **Logs & Process Teardown**: Inspected guest `logs\shell.log` and `logs\host.log` (clean, 0 errors/plugin failures). Posted `WM_CLOSE` in interactive session; confirmed clean exit (`ZERO_REMAINING_PROCS`, 0 `dsh-desktop-win7.exe` / `node.exe` / `msedgewebview2.exe` remaining) and soft-powered down VM (`Total running VMs: 0`).
