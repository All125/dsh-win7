# Build and Source Notes (`0.2.3-alpha.3-win7`)

- **Upstream Repository**: `https://github.com/deepseek-ai/deepseek-harness`
- **Upstream Tag / Commit**: `dsh-v0.2.3-alpha.3` (`841f76d3c51966375ebed9b25512ebce4ac02079`)
- **Upstream Source Tree**: Built cleanly in an untouched upstream git worktree with zero tracked modifications (`git status --short` clean).
- **Upstream Build Pipeline**:
  1. `pnpm install --frozen-lockfile` (`pnpm@11.28.5`, `+1468` packages)
  2. `pnpm run build:official` (`10 passed, 0 failed, 0 skipped`, `408 client artifact(s)`)
  3. `release:pack` (`dsh`, `desktop-host`, `vendor`, `native/system` `build:ts` + `landlock` pack), `prepare:runtime`, `prepare:packages`, `prepare:dsh`
- **Native Modules Check**: Zero workspace packages in `dsh-v0.2.3-alpha.3` declare `dsh.native` (only Electron-main `apps/desktop/native/shared-texture` uses MSVC, which is not required by the Go WebView2 desktop shell).
- **Win7 Desktop Shell (`dsh-desktop-win7.exe`)**:
  - Source: `shell/` (Win7 Go WebView2 desktop shell)
  - Compiler: `go-legacy-win7` (`go version go1.26.9 windows/amd64`), `GOOS=windows`, `GOARCH=amd64`, `CGO_ENABLED=0`, `GOAMD64=v1`, `-mod=vendor -ldflags "-H windowsgui -s -w"`
  - PE Headers: PE32+ (`0x20b`), machine `0x8664`, `OperatingSystemVersion = 6.1`, `SubsystemVersion = 6.1`, GUI subsystem (`2`)
- **Bundled Components**:
  - Win7 Node `18.20.2` fork (`node\node.exe`) + `node\node18-compat.cjs`
  - Fixed-version WebView2 Runtime `109.0.1518.140` + `WebView2Loader.dll`
