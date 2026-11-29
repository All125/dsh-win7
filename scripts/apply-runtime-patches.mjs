import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const argRoot = process.argv[2]
if (!argRoot) {
  console.error('Usage: node scripts/apply-runtime-patches.mjs <runtime/node_modules>')
  process.exit(1)
}
const ROOT = resolve(argRoot)
if (!existsSync(ROOT)) {
  console.error('Directory not found:', ROOT)
  process.exit(1)
}

function patchFile(rel, fn) {
  const path = join(ROOT, rel)
  const before = readFileSync(path, 'utf8')
  const after = fn(before)
  if (after === before) throw new Error(`Patch produced no change for ${rel}`)
  writeFileSync(path, after, 'utf8')
  console.log(`Patched ${rel}`)
}

function replaceExact(src, target, replacement, label) {
  const idx = src.indexOf(target)
  if (idx === -1) throw new Error(`Target not found [${label}]: ${target.slice(0, 120)}`)
  if (src.indexOf(target, idx + target.length) !== -1) {
    throw new Error(`Target matched multiple times [${label}]`)
  }
  return src.slice(0, idx) + replacement + src.slice(idx + target.length)
}

const globHelperBlock = (quote) => `function globPackageJsonUnderPackages(root) {
\tconst results = [];
\tconst packagesDir = join(root, ${quote}packages${quote});
\tif (!existsSync(packagesDir)) return results;
\tfor (const group of readdirSync(packagesDir, { withFileTypes: true })) {
\t\tif (!group.isDirectory() && !(group.isSymbolicLink() && statSync(join(packagesDir, group.name), { throwIfNoEntry: false })?.isDirectory())) continue;
\t\tconst groupDir = join(packagesDir, group.name);
\t\tfor (const pkg of readdirSync(groupDir, { withFileTypes: true })) {
\t\t\tif (!pkg.isDirectory() && !(pkg.isSymbolicLink() && statSync(join(groupDir, pkg.name), { throwIfNoEntry: false })?.isDirectory())) continue;
\t\t\tconst manifestPath = join(groupDir, pkg.name, ${quote}package.json${quote});
\t\t\tif (existsSync(manifestPath)) results.push(join(${quote}packages${quote}, group.name, pkg.name, ${quote}package.json${quote}));
\t\t}
\t}
\treturn results;
}`

const parseEnvBlock = `function parseEnv(content) {
\tconst result = {};
\tconst text = String(content).replace(/^\\uFEFF/, "").replace(/\\r\\n?/g, "\\n");
\tlet i = 0;
\tconst n = text.length;
\twhile (i < n) {
\t\twhile (i < n && (text[i] === " " || text[i] === "\\t" || text[i] === "\\n")) i += 1;
\t\tif (i >= n) break;
\t\tif (text[i] === "#") {
\t\t\twhile (i < n && text[i] !== "\\n") i += 1;
\t\t\tcontinue;
\t\t}
\t\tif (text.startsWith("export ", i) || text.startsWith("export\\t", i)) {
\t\t\tconst rest = text.slice(i + 6).trimStart();
\t\t\tif (/^[^=\\s#]+\\s*=/.test(rest)) {
\t\t\t\ti += 6;
\t\t\t\twhile (i < n && (text[i] === " " || text[i] === "\\t")) i += 1;
\t\t\t}
\t\t}
\t\tconst lineEnd = text.indexOf("\\n", i);
\t\tconst eq = text.indexOf("=", i);
\t\tif (eq === -1 || (lineEnd !== -1 && eq > lineEnd)) {
\t\t\ti = lineEnd === -1 ? n : lineEnd + 1;
\t\t\tcontinue;
\t\t}
\t\tconst key = text.slice(i, eq).trim();
\t\ti = eq + 1;
\t\twhile (i < n && (text[i] === " " || text[i] === "\\t")) i += 1;
\t\tif (!key) {
\t\t\ti = lineEnd === -1 ? n : lineEnd + 1;
\t\t\tcontinue;
\t\t}
\t\tconst quote = text[i];
\t\tlet value = "";
\t\tif (quote === '"' || quote === "'" || quote === "\`") {
\t\t\ti += 1;
\t\t\tconst start = i;
\t\t\twhile (i < n && text[i] !== quote) i += 1;
\t\t\tvalue = text.slice(start, i);
\t\t\tif (quote === '"') value = value.replace(/\\\\n/g, "\\n");
\t\t\tif (i < n && text[i] === quote) i += 1;
\t\t\twhile (i < n && text[i] !== "\\n") i += 1;
\t\t} else {
\t\t\tconst end = lineEnd === -1 ? n : lineEnd;
\t\t\tlet raw = text.slice(i, end);
\t\t\tconst commentIdx = raw.indexOf("#");
\t\t\tif (commentIdx !== -1) raw = raw.slice(0, commentIdx);
\t\t\tvalue = raw.trimEnd();
\t\t\ti = end;
\t\t}
\t\tresult[key] = value;
\t}
\treturn result;
}`

// 1. web-app cordis.patch.yml (Browse directory picker)
patchFile('@deepseek-ai/dsh-web-app/cordis.patch.yml', s => replaceExact(
  s,
  `    # Resolve bind host, SSH launch, and display once at boot, then mount the
    # matching dual-face directory picker. Mount -native or -browse directly in
    # an overlay to pin the interaction.
    - id: directory-picker
      name: '@deepseek-ai/dsh-host-directory-picker-auto'`,
  `    # Win7-Browse portable: pin the Browse directory picker host & client UI faces
    # directly so Chromium 109 never attempts WebView2 native directory pickers.
    - id: directory-picker
      name: '@deepseek-ai/dsh-host-directory-picker-browse'
    - id: directory-picker-ui
      name: '@deepseek-ai/dsh-client-ui-directory-picker-browse'`,
  'web-app directory-picker'
))

// 2. dsh-api-session-controller hasImage error detail
patchFile('@deepseek-ai/dsh-api-session-controller/lib/index.js', s => replaceExact(
  s,
  `				if (error instanceof AttachmentError) throw new RemoteError("session/attachment-invalid", error.message, { reason: error.code });
				const reason = String(error);`,
  `				if (error instanceof AttachmentError) throw new RemoteError("session/attachment-invalid", error.message, { reason: error.code });
				if (hasImage) {
					const reason = error instanceof Error ? error.message : String(error);
					throw new RemoteError("gateway/internal", \`Image prompt failed: \${reason}\`, {});
				}
				const reason = String(error);`,
  'session-controller hasImage'
))

// 3. node-addon-require-builtin
patchFile('node-addon-require-builtin/lib/index.js', s => replaceExact(
  s,
  `function requireBuiltin(moduleId) {
    return api.requireBuiltin(moduleId);
}`,
  `// win7-portable compat: the native loader only supports the Node 22/24/26
// V8 prologue matrix; this runtime always starts with --expose-internals,
// which makes these five internal modules directly requireable without the
// native trampoline. Any other id still goes through the native loader.
const internalModuleDirect = {
    'internal/modules/esm/loader': () => require('internal/modules/esm/loader'),
    'internal/modules/cjs/loader': () => require('internal/modules/cjs/loader'),
    'internal/modules/helpers': () => require('internal/modules/helpers'),
    'internal/modules/esm/utils': () => require('internal/modules/esm/utils'),
    'internal/modules/esm/resolve': () => require('internal/modules/esm/resolve'),
};
function requireBuiltin(moduleId) {
    const direct = Object.prototype.hasOwnProperty.call(internalModuleDirect, moduleId)
        ? internalModuleDirect[moduleId]
        : undefined;
    if (direct !== undefined) return direct();
    return api.requireBuiltin(moduleId);
}`,
  'narb requireBuiltin'
))

// 4. cordis-plugin-loader
patchFile('@deepseek-ai/cordis-plugin-loader/lib/index.js', s => replaceExact(
  s,
  `\t\tconst [major] = process.versions.node.split(".").map(Number);
\t\tif (major < 22) return;
\t\tconst raw = requireInternal("internal/modules/esm/loader")?.getOrInitializeCascadedLoader();
\t\tif (!raw) return;
\t\tconst version = typeof raw.getOrCreateModuleJob === "function" ? "v2" : typeof raw.getModuleJobForImport === "function" ? "v1" : void 0;`,
  `\t\t// win7-portable compat: Node 18.20.2 exposes its process loader via the
\t\t// preloaded factory capture and names the job accessor getModuleJob.
\t\tconst internalModule = requireInternal("internal/modules/esm/loader");
\t\tconst raw = internalModule?.getOrInitializeCascadedLoader?.() ?? globalThis.__capturedModuleLoaders?.at(-1);
\t\tif (!raw) return;
\t\tconst version = typeof raw.getOrCreateModuleJob === "function" ? "v2" : typeof raw.getModuleJobForImport === "function" || typeof raw.getModuleJob === "function" ? "v1" : void 0;`,
  'cordis-plugin-loader fromInternal'
))

// 5. dsh-app-boot/lib/index.js
patchFile('@deepseek-ai/dsh-app-boot/lib/index.js', s => {
  s = replaceExact(
    s,
    `import { inspect, parseEnv } from "node:util";`,
    `import { inspect } from "node:util";\n${parseEnvBlock}`,
    'app-boot parseEnv'
  )
  s = replaceExact(
    s,
    `\tconst esm = esmModule.getOrInitializeCascadedLoader();
\tconst modern = "getOrCreateModuleJob" in esm;
\t/* v8 ignore start -- the supported Node 24/26 matrix validates each available Internal interface */
\tif (typeof esm.resolveSync !== "function" || typeof Reflect.get(esm, modern ? "getOrCreateModuleJob" : "getModuleJobForImport") !== "function" || !modern && typeof Reflect.get(esm, "resolve") !== "function" || typeof cjsModule.Module._resolveFilename !== "function" || typeof cjsHelpers.getCjsConditions !== "function" || typeof esmUtils.getDefaultConditions !== "function" || typeof esmResolve.defaultResolve !== "function") throw new Error("profile resolution: unsupported Node module loader");`,
    `\tconst esm = typeof esmModule.getOrInitializeCascadedLoader === "function" ? esmModule.getOrInitializeCascadedLoader() : globalThis.__capturedModuleLoaders?.at(-1);
\tif (!esm) throw new Error("profile resolution: ESM module loader unavailable");
\tconst modern = "getOrCreateModuleJob" in esm;
\t/* v8 ignore start -- the supported Node 24/26 matrix validates each available Internal interface */
\tif (typeof esm.resolveSync !== "function" || typeof Reflect.get(esm, modern ? "getOrCreateModuleJob" : "getModuleJobForImport") !== "function" && typeof esm.getModuleJob !== "function" || !modern && typeof Reflect.get(esm, "resolve") !== "function" || typeof cjsModule.Module._resolveFilename !== "function" || typeof cjsHelpers.getCjsConditions !== "function" || typeof esmUtils.getDefaultConditions !== "function" || typeof esmResolve.defaultResolve !== "function") throw new Error("profile resolution: unsupported Node module loader");`,
    'app-boot esm'
  )
  return s
})

// 6. dsh-app-boot/lib/worker/profile-resolution-bootstrap.js
patchFile('@deepseek-ai/dsh-app-boot/lib/worker/profile-resolution-bootstrap.js', s => replaceExact(
  s,
  `\tconst esm = esmModule.getOrInitializeCascadedLoader();
\tconst modern = "getOrCreateModuleJob" in esm;
\t/* v8 ignore start -- the supported Node 24/26 matrix validates each available Internal interface */
\tif (typeof esm.resolveSync !== "function" || typeof Reflect.get(esm, modern ? "getOrCreateModuleJob" : "getModuleJobForImport") !== "function" || !modern && typeof Reflect.get(esm, "resolve") !== "function" || typeof cjsModule.Module._resolveFilename !== "function" || typeof cjsHelpers.getCjsConditions !== "function" || typeof esmUtils.getDefaultConditions !== "function" || typeof esmResolve.defaultResolve !== "function") throw new Error("profile resolution: unsupported Node module loader");`,
  `\tconst esm = typeof esmModule.getOrInitializeCascadedLoader === "function" ? esmModule.getOrInitializeCascadedLoader() : globalThis.__capturedModuleLoaders?.at(-1);
\tif (!esm) throw new Error("profile resolution: ESM module loader unavailable");
\tconst modern = "getOrCreateModuleJob" in esm;
\t/* v8 ignore start -- the supported Node 24/26 matrix validates each available Internal interface */
\tif (typeof esm.resolveSync !== "function" || typeof Reflect.get(esm, modern ? "getOrCreateModuleJob" : "getModuleJobForImport") !== "function" && typeof esm.getModuleJob !== "function" || !modern && typeof Reflect.get(esm, "resolve") !== "function" || typeof cjsModule.Module._resolveFilename !== "function" || typeof cjsHelpers.getCjsConditions !== "function" || typeof esmUtils.getDefaultConditions !== "function" || typeof esmResolve.defaultResolve !== "function") throw new Error("profile resolution: unsupported Node module loader");`,
  'bootstrap esm'
))

// 7. dsh-desktop-host/lib/index.js (import.meta.main + existsSync + Option A non-IPC fallback)
patchFile('@deepseek-ai/dsh-desktop-host/lib/index.js', s => {
  s = replaceExact(
    s,
    `import { delimiter, isAbsolute, join } from "node:path";`,
    `import { delimiter, isAbsolute, join, resolve } from "node:path";\nimport { existsSync, realpathSync } from "node:fs";\nimport { pathToFileURL } from "node:url";`,
    'desktop-host imports'
  )
  s = replaceExact(
    s,
    `\tconst authentication = receiveDesktopSecret(process);
\tif (process.connected) process.send?.({
\t\ttype: "starting",
\t\trunId
\t}, (error) => {
\t\tif (error !== null) authentication.dispose();
\t});`,
    `\tconst authentication = process.connected ? receiveDesktopSecret(process) : void 0;
\tif (process.connected) process.send?.({
\t\ttype: "starting",
\t\trunId
\t}, (error) => {
\t\tif (error !== null) authentication?.dispose();
\t});`,
    'desktop-host receiveDesktopSecret'
  )
  s = replaceExact(
    s,
    `\tlet secret;
\ttry {
\t\tsecret = await authentication.secret;
\t\tauthentication.signal.throwIfAborted();
\t} catch (error) {
\t\tif (!(error instanceof DesktopAuthenticationEnd)) throw error;
\t\tif (error.kind === "shutdown") await send({ type: "shutdown-complete" });
\t\tif (process.connected) process.disconnect();
\t\treturn;
\t}`,
    `\tlet secret;
\tif (authentication !== void 0) {
\t\ttry {
\t\t\tsecret = await authentication.secret;
\t\t\tauthentication.signal.throwIfAborted();
\t\t} catch (error) {
\t\t\tif (!(error instanceof DesktopAuthenticationEnd)) throw error;
\t\t\tif (error.kind === "shutdown") await send({ type: "shutdown-complete" });
\t\t\tif (process.connected) process.disconnect();
\t\t\treturn;
\t\t}
\t}`,
    'desktop-host secret await'
  )
  s = replaceExact(
    s,
    `\tprocess.env.DSH_PRIMARY_RUNTIME = process.argv[4] || join(runtimeDir, "..", "runtime", "primary-runtime");`,
    `\tconst fallbackPrimaryRuntime = join(runtimeDir, "..", "runtime", "primary-runtime");
\tprocess.env.DSH_PRIMARY_RUNTIME = process.argv[4] || (existsSync(fallbackPrimaryRuntime) ? fallbackPrimaryRuntime : "");`,
    'desktop-host primaryRuntime'
  )
  s = replaceExact(
    s,
    `\tauthentication.signal.addEventListener("abort", onAuthenticationEnd, { once: true });
\tif (authentication.signal.aborted) onAuthenticationEnd();
\tprocess.once("disconnect", () => {
\t\tstop();
\t});
\tconst { ctx } = await application;
\tconst canPublish = () => stopping === void 0 && process.connected && !authentication.signal.aborted;
\tif (!canPublish()) return;
\tctx.effect(() => () => {
\t\tauthentication.signal.removeEventListener("abort", onAuthenticationEnd);
\t\tauthentication.dispose();
\t}, "desktop-host: authentication channel");
\tinstallOperationDiagnostics(ctx, (record) => send({
\t\ttype: "plugin-operation",
\t\trecord
\t}), 32, runId);
\tcontrol.updateTasks = installDesktopUpdateTaskControl(ctx);
\tcontrol.quitInspection = installDesktopQuitInspection(ctx);
\tif (receiverPath !== void 0) ctx.provide("desktopFrameReceiver", { path: receiverPath });
\tawait ctx.plugin(shared_texture_exports);
\tinstallPlatformSessionPublisher(ctx, (session) => {
\t\tif (process.connected) process.send?.({
\t\t\ttype: "platform-session",
\t\t\tsession
\t\t});
\t});
\tawait ctx.plugin(DesktopAuthentication, { readSecret: () => secret }).await();
\tif (!canPublish()) return;
\tconst admission = ctx.connection.authentication.authenticate({ headers: { cookie: \`dsh-desktop-session=\${secret}\` } });
\tif ("rejection" in admission) throw new Error("Desktop authentication provider did not accept its startup credential");
\tconst url = \`\${ctx.webServer.protocol}//127.0.0.1:\${String(ctx.webServer.port)}/\`;
\tconst injections = ctx.webServer.collectIndexInjections(admission.peer);
\tif (!canPublish()) return;
\tprocess.send?.({
\t\ttype: "ready",
\t\turl,
\t\tinjections
\t}, (error) => {
\t\tif (error !== null) console.error(error);
\t});`,
    `\tif (authentication !== void 0) {
\t\tauthentication.signal.addEventListener("abort", onAuthenticationEnd, { once: true });
\t\tif (authentication.signal.aborted) onAuthenticationEnd();
\t\tprocess.once("disconnect", () => {
\t\t\tstop();
\t\t});
\t}
\tconst { ctx } = await application;
\tif (authentication !== void 0) {
\t\tconst canPublish = () => stopping === void 0 && process.connected && !authentication.signal.aborted;
\t\tif (!canPublish()) return;
\t\tctx.effect(() => () => {
\t\t\tauthentication.signal.removeEventListener("abort", onAuthenticationEnd);
\t\t\tauthentication.dispose();
\t\t}, "desktop-host: authentication channel");
\t\tinstallOperationDiagnostics(ctx, (record) => send({
\t\t\ttype: "plugin-operation",
\t\t\trecord
\t\t}), 32, runId);
\t\tcontrol.updateTasks = installDesktopUpdateTaskControl(ctx);
\t\tcontrol.quitInspection = installDesktopQuitInspection(ctx);
\t\tif (receiverPath !== void 0) ctx.provide("desktopFrameReceiver", { path: receiverPath });
\t\tawait ctx.plugin(shared_texture_exports);
\t\tinstallPlatformSessionPublisher(ctx, (session) => {
\t\t\tif (process.connected) process.send?.({
\t\t\t\ttype: "platform-session",
\t\t\t\tsession
\t\t\t});
\t\t});
\t\tawait ctx.plugin(DesktopAuthentication, { readSecret: () => secret }).await();
\t\tif (!canPublish()) return;
\t\tconst admission = ctx.connection.authentication.authenticate({ headers: { cookie: \`dsh-desktop-session=\${secret}\` } });
\t\tif ("rejection" in admission) throw new Error("Desktop authentication provider did not accept its startup credential");
\t\tconst url = \`\${ctx.webServer.protocol}//127.0.0.1:\${String(ctx.webServer.port)}/\`;
\t\tconst injections = ctx.webServer.collectIndexInjections(admission.peer);
\t\tif (!canPublish()) return;
\t\tprocess.send?.({
\t\t\ttype: "ready",
\t\t\turl,
\t\t\tinjections
\t\t}, (error) => {
\t\t\tif (error !== null) console.error(error);
\t\t});
\t}`,
    'desktop-host ipc publish'
  )
  s = replaceExact(
    s,
    `if (import.meta.main) main().catch((error) => {`,
    `const isHostMain = (() => {
\tif (!process.argv[1]) return false;
\ttry {
\t\tconst href = pathToFileURL(realpathSync.native(resolve(process.argv[1]))).href;
\t\treturn process.platform === "win32" ? href.toLowerCase() === import.meta.url.toLowerCase() : href === import.meta.url;
\t} catch {
\t\treturn false;
\t}
})();
if (isHostMain) main().catch((error) => {`,
    'desktop-host import.meta.main'
  )
  return s
})

// 8. dsh-desktop-host/lib/cli.js
patchFile('@deepseek-ai/dsh-desktop-host/lib/cli.js', s => {
  s = replaceExact(
    s,
    `import { basename, delimiter, dirname, join, resolve } from "node:path";`,
    `import { basename, delimiter, dirname, join, resolve } from "node:path";\nimport { realpathSync } from "node:fs";\nimport { fileURLToPath, pathToFileURL } from "node:url";`,
    'desktop-cli imports'
  )
  s = replaceExact(
    s,
    `if (import.meta.main) {
\tif (process.platform === "win32") {
\t\tconst { installWindowsCliSignals } = await Promise.resolve().then(() => (init_windows_cli_signals(), windows_cli_signals_exports));
\t\tawait installWindowsCliSignals();
\t}
\tconst runtimeDir = resolve(import.meta.dirname, "../../../..");`,
    `const isCliMain = (() => {
\tif (!process.argv[1]) return false;
\ttry {
\t\tconst href = pathToFileURL(realpathSync.native(resolve(process.argv[1]))).href;
\t\treturn process.platform === "win32" ? href.toLowerCase() === import.meta.url.toLowerCase() : href === import.meta.url;
\t} catch {
\t\treturn false;
\t}
})();
if (isCliMain) {
\tif (process.platform === "win32") {
\t\tconst { installWindowsCliSignals } = await Promise.resolve().then(() => (init_windows_cli_signals(), windows_cli_signals_exports));
\t\tawait installWindowsCliSignals();
\t}
\tconst runtimeDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");`,
    'desktop-cli import.meta'
  )
  return s
})

// 9. dsh/lib/bin.js & bin-W6I3O0EG.js
patchFile('@deepseek-ai/dsh/lib/bin.js', s => {
  s = replaceExact(
    s,
    `import { pathToFileURL } from "node:url";`,
    `import { resolve } from "node:path";\nimport { fileURLToPath, pathToFileURL } from "node:url";`,
    'dsh bin imports'
  )
  s = replaceExact(
    s,
    `if (import.meta.main) {
\tconst entry = process.platform === "win32" ? pathToFileURL(realpathSync.native(import.meta.filename)).href : import.meta.url;
\tif (entry === import.meta.url) await runCli();`,
    `const isBinMain = (() => {
\tif (!process.argv[1]) return false;
\ttry {
\t\tconst href = pathToFileURL(realpathSync.native(resolve(process.argv[1]))).href;
\t\treturn process.platform === "win32" ? href.toLowerCase() === import.meta.url.toLowerCase() : href === import.meta.url;
\t} catch {
\t\treturn false;
\t}
})();
if (isBinMain) {
\tconst selfFilename = fileURLToPath(import.meta.url);
\tconst entry = process.platform === "win32" ? pathToFileURL(realpathSync.native(selfFilename)).href : import.meta.url;
\tif ((process.platform === "win32" ? entry.toLowerCase() === import.meta.url.toLowerCase() : entry === import.meta.url)) await runCli();`,
    'dsh bin import.meta'
  )
  return s
})

patchFile('@deepseek-ai/dsh/lib/bin-W6I3O0EG.js', s => {
  s = replaceExact(
    s,
    `import { join } from "node:path";`,
    `import { join, resolve } from "node:path";\nimport { realpathSync } from "node:fs";\nimport { pathToFileURL } from "node:url";`,
    'dsh bin chunk imports'
  )
  s = replaceExact(
    s,
    `if (import.meta.main) await runCli();`,
    `const isBinCoreMain = (() => {
\tif (!process.argv[1]) return false;
\ttry {
\t\tconst href = pathToFileURL(realpathSync.native(resolve(process.argv[1]))).href;
\t\treturn process.platform === "win32" ? href.toLowerCase() === import.meta.url.toLowerCase() : href === import.meta.url;
\t} catch {
\t\treturn false;
\t}
})();
if (isBinCoreMain) await runCli();`,
    'dsh bin chunk import.meta.main'
  )
  return s
})

// 10. dsh-subprocess-local/lib/runner.js & runner-launch-2f_K_dxk.js
patchFile('@deepseek-ai/dsh-subprocess-local/lib/runner.js', s => {
  s = replaceExact(
    s,
    `import { closeSync } from "node:fs";`,
    `import { closeSync, realpathSync } from "node:fs";\nimport { resolve } from "node:path";\nimport { pathToFileURL } from "node:url";`,
    'runner imports'
  )
  s = replaceExact(
    s,
    `if (import.meta.main) {`,
    `const isRunnerMain = (() => {
\tif (!process.argv[1]) return false;
\ttry {
\t\tconst href = pathToFileURL(realpathSync.native(resolve(process.argv[1]))).href;
\t\treturn process.platform === "win32" ? href.toLowerCase() === import.meta.url.toLowerCase() : href === import.meta.url;
\t} catch {
\t\treturn false;
\t}
})();
if (isRunnerMain) {`,
    'runner import.meta.main'
  )
  return s
})

patchFile('@deepseek-ai/dsh-subprocess-local/lib/runner-launch-2f_K_dxk.js', s => replaceExact(
  s,
  `import { getSystemErrorMessage, getSystemErrorName, inspect } from "node:util";`,
  `import { getSystemErrorName, inspect } from "node:util";\nconst getSystemErrorMessage = (err) => getSystemErrorName(err);`,
  'runner-launch getSystemErrorMessage'
))

// 11. dsh-session-persistence-jsonl/lib/index.js & worker.cjs
patchFile('@deepseek-ai/dsh-session-persistence-jsonl/lib/index.js', s => {
  s = replaceExact(
    s,
    `import { constants, createZstdCompress, createZstdDecompress, zstdCompress, zstdDecompress, zstdDecompressSync } from "node:zlib";`,
    `import { constants } from "node:zlib";
const zstdUnsupported = () => {
\tthrow new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)");
};
const createZstdCompress = zstdUnsupported;
const createZstdDecompress = zstdUnsupported;
const zstdCompress = (_input, _opts, cb) => {
\tconst fn = typeof _opts === "function" ? _opts : cb;
\tconst err = new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)");
\tif (typeof fn === "function") queueMicrotask(() => fn(err));
\telse throw err;
};
const zstdDecompress = zstdCompress;
const zstdDecompressSync = zstdUnsupported;`,
    'jsonl zlib'
  )
  s = replaceExact(
    s,
    `const DEFAULT_COMPRESSION = "zstd";`,
    `const DEFAULT_COMPRESSION = "none";`,
    'jsonl default compression'
  )
  return s
})

patchFile('@deepseek-ai/dsh-session-persistence-jsonl/lib/worker.cjs', s => replaceExact(
  s,
  `const zstdCompressAsync = (0, node_util.promisify)(node_zlib.zstdCompress);
const zstdDecompressAsync = (0, node_util.promisify)(node_zlib.zstdDecompress);`,
  `const zstdCompressAsync = typeof node_zlib.zstdCompress === "function" ? (0, node_util.promisify)(node_zlib.zstdCompress) : () => Promise.reject(new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)"));
const zstdDecompressAsync = typeof node_zlib.zstdDecompress === "function" ? (0, node_util.promisify)(node_zlib.zstdDecompress) : () => Promise.reject(new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)"));`,
  'jsonl worker promisify'
))

// 12. dsh-session-persistence-sqlite/lib/index.js
patchFile('@deepseek-ai/dsh-session-persistence-sqlite/lib/index.js', s => replaceExact(
  s,
  `import { constants, zstdCompress, zstdCompressSync, zstdDecompress, zstdDecompressSync } from "node:zlib";`,
  `import { constants } from "node:zlib";
const zstdUnsupported = () => {
\tthrow new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)");
};
const zstdCompressSync = zstdUnsupported;
const zstdDecompressSync = zstdUnsupported;
const zstdCompress = (_input, _opts, cb) => {
\tconst fn = typeof _opts === "function" ? _opts : cb;
\tconst err = new Error("Zstandard session compression requires Node 22+ (unsupported on Windows 7 Node 18)");
\tif (typeof fn === "function") queueMicrotask(() => fn(err));
\telse throw err;
};
const zstdDecompress = zstdCompress;`,
  'sqlite zlib'
))

// 13. dsh-ptc-runtime-node
patchFile('@deepseek-ai/dsh-ptc-runtime-node/lib/index.js', s => replaceExact(
  s,
  `import { stripTypeScriptTypes } from "node:module";`,
  `function stripTypeScriptTypes() {
\tthrow new Error("module.stripTypeScriptTypes requires Node 22+ (unsupported on Windows 7 Node 18)");
}`,
  'ptc index'
))

for (const ptcFile of [
  '@deepseek-ai/dsh-ptc-runtime-node/lib/process.js',
  '@deepseek-ai/dsh-ptc-runtime-node/lib/persistent-process.js',
]) {
  patchFile(ptcFile, s => {
    s = replaceExact(
      s,
      `import { registerHooks, syncBuiltinESMExports } from "node:module";`,
      `import { syncBuiltinESMExports } from "node:module";`,
      `${ptcFile} module`
    )
    s = replaceExact(
      s,
      `import { Script, compileFunction, constants, createContext } from "node:vm";`,
      `import { Script, compileFunction, createContext } from "node:vm";
function registerHooks() {
\tthrow new Error("module.registerHooks requires Node 22+ (unsupported on Windows 7 Node 18)");
}
const constants = vm.constants ?? { USE_MAIN_CONTEXT_DEFAULT_LOADER: -1 };`,
      `${ptcFile} vm`
    )
    s = replaceExact(
      s,
      `\t\tthis.hooks = module.registerHooks({`,
      `\t\tthis.hooks = registerHooks({`,
      `${ptcFile} registerHooks call`
    )
    s = replaceExact(
      s,
      `{ importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });`,
      `{ importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER });`,
      `${ptcFile} vm.constants`
    )
    return s
  })
}

// 14. dsh-plugin-manager
patchFile('@deepseek-ai/dsh-plugin-manager/lib/index.js', s => {
  s = replaceExact(
    s,
    `import { existsSync, globSync, readFileSync, realpathSync, statSync } from "node:fs";`,
    `import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";\n${globHelperBlock('"')}`,
    'plugin-manager index import'
  )
  s = replaceExact(
    s,
    `\tconst matches = globSync("packages/*/*/package.json", { cwd: root }).map((file) => ({`,
    `\tconst matches = globPackageJsonUnderPackages(root).map((file) => ({`,
    'plugin-manager index call'
  )
  return s
})

patchFile('@deepseek-ai/dsh-plugin-manager/lib/types/official-install-target.js', s => {
  s = replaceExact(
    s,
    `import { existsSync, globSync, readFileSync, realpathSync, statSync } from 'node:fs';`,
    `import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';`,
    'official-install-target import'
  )
  s = replaceExact(
    s,
    `import { bundlePatchPaths } from '@deepseek-ai/dsh-app-boot';`,
    `import { bundlePatchPaths } from '@deepseek-ai/dsh-app-boot';\n${globHelperBlock("'")}`,
    'official-install-target helper'
  )
  s = replaceExact(
    s,
    `    const matches = globSync('packages/*/*/package.json', { cwd: root })`,
    `    const matches = globPackageJsonUnderPackages(root)`,
    'official-install-target call'
  )
  return s
})

// 15. undici (new in 0.2.3-alpha.3)
patchFile('undici/lib/interceptor/decompress.js', s => replaceExact(
  s,
  `  // https://www.rfc-editor.org/rfc/rfc9659.html#section-3
  zstd: createZstdDecompress.bind(null, { params: { [constants.ZSTD_d_windowLogMax]: 23 } })`,
  `  // https://www.rfc-editor.org/rfc/rfc9659.html#section-3
  ...(typeof createZstdDecompress === 'function' ? { zstd: createZstdDecompress.bind(null, { params: { [constants.ZSTD_d_windowLogMax]: 23 } }) } : {})`,
  'undici decompress zstd'
))

patchFile('undici/lib/web/webidl/index.js', s => replaceExact(
  s,
  `webidl.util.markAsUncloneable = markAsUncloneable`,
  `webidl.util.markAsUncloneable = markAsUncloneable ?? (() => {})`,
  'undici webidl markAsUncloneable'
))

// 16. which-command
patchFile('which-command/index.js', s => replaceExact(
  s,
  `const separatorPattern = isWindows ? /[\\/\\\\]/v : /\\//v;`,
  `const separatorPattern = isWindows ? /[\\/\\\\]/u : /\\//u;`,
  'which-command'
))

console.log('ALL JS/YML PATCHES APPLIED SUCCESSFULLY')
