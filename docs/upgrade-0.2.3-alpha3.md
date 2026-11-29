# Upgrade Notes: `0.2.2-rc.3-win7` -> `0.2.3-alpha.3-win7`

- **Non-destructive packaging**: Distributed in its own standalone folder (`DSH-Win7-0.2.3-alpha3\`) and archive (`DSH-Win7-0.2.3-alpha3.zip`), leaving all `DSH-Win7-0.2.2-rc3` files intact.
- **Desktop host & runtime changes in `0.2.3-alpha.3`**:
  - Upstream `dsh-desktop-host` added mandatory Electron parent-IPC desktop secret handshake (`receiveDesktopSecret`); patched to cleanly fall back when `!process.connected` so the Go shell continues using HTTP loopback token authentication.
  - Upstream CSS moved from `dsh-web-frontend/dist/assets/index-*.css` into CSS-in-JS `stylesheets` inside individual plugin `lib/client*.js` bundles and `dsh-client-remote-connection/lib/index.js`; Chromium 109 `color-mix()` / `light-dark()` fallbacks were applied across all 28 runtime JS bundles + DevTools CSS, and `dsh-client-ui-sidebar-documentpreview/lib/client.pdf.js` was downleveled with `esbuild --target=chrome109`.
  - Upstream `undici` upgraded (`undici@8.12.4`), requiring `globalThis.File` exposure in `node\node18-compat.cjs`, Zstd `createZstdDecompress` guard in `undici/lib/interceptor/decompress.js`, and `markAsUncloneable` fallback in `undici/lib/web/webidl/index.js`.
- **User profile compatibility**: To test `0.2.3-alpha.3-win7` alongside an existing `0.2.2-rc.3-win7` installation without touching your existing `%APPDATA%\DeepSeekHarness-Win7`, launch with `DSH_DESKTOP_WIN7_HOME` pointed to a separate directory.
