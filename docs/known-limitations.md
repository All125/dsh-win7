# Known Limitations (`0.2.3-alpha.3-win7`)

1. **Pre-release upstream baseline**: `dsh-v0.2.3-alpha.3` is an upstream prerelease (`alpha`).
2. **Node 18.20.2 builtin gaps**:
   - `node:sqlite` does not exist in Node 18; optional `dsh-session-persistence-sqlite` / `dsh-session-query-sqlite` / `undici` SQLite cache store features are unavailable.
   - `node:zlib` Zstd compression (`zstdCompress` / `zstdDecompress` / `createZstdDecompress`) does not exist in Node 18; `dsh-session-persistence-jsonl` defaults to `DEFAULT_COMPRESSION = "none"`. If `%USERPROFILE%\.dsh` already holds `.jsonl.zstd` sessions created on Node 22+, launch with an isolated `DSH_DESKTOP_WIN7_HOME` / `DSH_HOME` (which `dsh-desktop-win7.exe` isolates automatically to `%DSH_DESKTOP_WIN7_HOME%\dsh-home`) or separate workspace root.
   - Node 22/24 `module.registerHooks`, `module.stripTypeScriptTypes`, `hmr`, and `desktop-product-telemetry` / `product-analytics` are disabled or guarded; plugin changes require restarting the app rather than hot reload.
3. **Standalone Go shell auth model**: Without the Electron parent IPC channel, `dsh-desktop-host` skips parent-secret IPC (`receiveDesktopSecret`) and relies on `web-app`'s loopback HTTP token auth + session cookie. Electron `shared-texture` desktop integration is inactive in the Go WebView2 shell.
4. **WebView2 109 UI rendering**: `color-mix()` and `light-dark()` CSS functions fall back to precomputed Chromium 109-safe base token declarations (`transparent` for scrims/low-opacity background tints, primary border/text tokens otherwise). Native folder picker uses the Browse directory picker (`dsh-client-ui-directory-picker-browse`) to prevent WebView2 109 main-thread freezes.
5. **Path length headroom**: Extracted under `C:\dsh\DSH-Win7-0.2.3-alpha3`, the longest internal path is `211` characters (< `260`). Extracting directly under very deep folder paths may exceed Win7 `MAX_PATH`.
