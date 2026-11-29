# Win7 / Node 18.20.2 / Chromium 109 Compatibility Patches (`0.2.3-alpha.3-win7`)

All runtime compatibility adjustments live strictly inside this portable package (`node\node18-compat.cjs` and `runtime\node_modules\`) and `shell/`; upstream source stays unmodified.

## 1. Node 18.20.2 Global & Loader Shims (`node\node18-compat.cjs`)
- Retains ES2023/ES2024 JS stdlib shims (`Promise.withResolvers`, `Array.prototype.{toReversed,toSorted,toSpliced,with}`, `Array.fromAsync`, `String.prototype.{isWellFormed,toWellFormed}`, `Object.groupBy`, `Map.groupBy`, `Set` methods, `RegExp.escape`, `globalThis.crypto`, `createModuleLoader` capture).
- **New for `0.2.3-alpha.3` (`undici@8.12.4`)**: Exposes `globalThis.File` from `require('node:buffer').File` when absent (`undici/lib/web/webidl/index.js` references global `File`).

## 2. Node 18.20.2 Runtime Module Patches (`runtime\node_modules\`)
1. `@deepseek-ai/dsh-web-app/cordis.patch.yml`: Uses `@deepseek-ai/dsh-host-directory-picker-browse` + `@deepseek-ai/dsh-client-ui-directory-picker-browse` instead of native picker to avoid WebView2 109 main-thread stalls.
2. `@deepseek-ai/dsh-api-session-controller/lib/index.js`: Guarded `hasImage` missing `gateway/internal` handling with readable error.
3. `node-addon-require-builtin/lib/index.js`: Bypassed 5 Node 22/24 `internal/modules/*` lookups for Node 18 compatibility.
4. `@deepseek-ai/cordis-plugin-loader/lib/index.js`: Uses captured loader (`__capturedModuleLoaders`) and `getModuleJob`.
5. `@deepseek-ai/dsh-app-boot/lib/index.js` & `lib/worker/profile-resolution-bootstrap.js`: Added Node 18 `parseEnv` and captured loader / `getModuleJob` compatibility.
6. `@deepseek-ai/dsh-desktop-host/lib/index.js`: Replaced `import.meta.main`, guarded `DSH_PRIMARY_RUNTIME` with `existsSync`, and added non-IPC standalone fallback skipping `receiveDesktopSecret` / `DesktopAuthentication` / `sharedTexture` when `!process.connected` (relying on `web-app` loopback HTTP token auth).
7. `@deepseek-ai/dsh-desktop-host/lib/cli.js`, `@deepseek-ai/dsh/lib/bin.js`, `@deepseek-ai/dsh/lib/bin-W6I3O0EG.js`, `@deepseek-ai/dsh-subprocess-local/lib/runner.js`: Replaced `import.meta.{main,dirname,filename}`.
8. `@deepseek-ai/dsh-subprocess-local/lib/runner-launch-2f_K_dxk.js`: Replaced `getSystemErrorMessage` with `getSystemErrorName`.
9. `@deepseek-ai/dsh-session-persistence-jsonl/lib/{index.js,worker.cjs}`: Set `DEFAULT_COMPRESSION = "none"` and stubbed Node 22+ Zstd calls with explicit errors.
10. `@deepseek-ai/dsh-session-persistence-sqlite/lib/index.js`: Added `node:zlib` Zstd compatibility error stubs.
11. `@deepseek-ai/dsh-ptc-runtime-node/lib/{index.js,process.js,persistent-process.js}`: Guarded missing `stripTypeScriptTypes`, `registerHooks`, and `vm.constants` in Node 18.
12. `@deepseek-ai/dsh-plugin-manager/lib/{index.js,types/official-install-target.js}`: Replaced `fs.globSync` with recursive `globPackageJsonUnderPackages`.
13. `undici/lib/interceptor/decompress.js` & `undici/lib/web/webidl/index.js`: Guarded missing `zlib.createZstdDecompress` and `markAsUncloneable ?? (() => {})`.
14. `which-command/index.js`: Replaced unsupported RegExp `/v` flag with `/u`.

## 3. Chromium 109 / WebView2 109 Frontend Patches
- Downleveled `@deepseek-ai/dsh-client-ui-sidebar-documentpreview/lib/client.pdf.js` with `esbuild --target=chrome109` and added `baseColor` fallback before `popup.style.backgroundColor = \`color-mix(...)\``.
- Inserted Chromium 109 CSS fallback declarations for `color-mix()` and `light-dark()` via `scripts/css-compat.mjs` on `@deepseek-ai/dsh-experimental-inspector/lib/devtools/{application_tokens,design_system_tokens}.css`, and balanced declaration-level CSS-in-JS fallbacks inside `stylesheets` across 27 `@deepseek-ai/*/lib/client*.js` bundles and `pageStyle`/`pairingStyles` in `@deepseek-ai/dsh-client-remote-connection/lib/index.js`.
