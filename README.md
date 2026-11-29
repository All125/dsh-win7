# DeepSeek Harness for Windows 7 (Unofficial Win7 Portable Port)

> **非官方社区移植版本 / Unofficial Community Port**  
> 本项目是基于官方仓库 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 构建的 **Windows 7 SP1 x64** 兼容便携版本（MIT 协议再分发，非 DeepSeek 官方发行版）。上游源代码保持未修改，所有 Win7 适配均封装在 Go 桌面外壳、`node18-compat.cjs` 及运行时构建补丁中。

---

## 直接下载 / Direct Download

> **重要提示**：**不要点击仓库右上角绿色 `Code -> Download ZIP`**（那只是构建源码和脚本，里面**没有** `dsh-desktop-win7.exe` 和运行环境，下载后无法直接运行）。  
> 请通过下面的 **Releases** 直链下载完整便携包：

- **Releases 页面**：https://github.com/All125/dsh-win7/releases/latest
- **完整便携包直链（推荐）**：[DSH-Win7-0.2.3-alpha3.zip](https://github.com/All125/dsh-win7/releases/latest/download/DSH-Win7-0.2.3-alpha3.zip)（`488.91 MiB` / `512,663,299` 字节）
- **SHA-256 校验文件**：[DSH-Win7-0.2.3-alpha3.zip.sha256](https://github.com/All125/dsh-win7/releases/latest/download/DSH-Win7-0.2.3-alpha3.zip.sha256)

---

## 当前版本 / Current Release

- **发布版本**：`0.2.3-alpha.3-win7`
- **上游标签 / 提交**：`dsh-v0.2.3-alpha.3` (`841f76d3c51966375ebed9b25512ebce4ac02079`)
- **内置运行环境**（开箱即用，无需另装 Node / WebView2 / VC++ 运行库）：
  - Win7 Go WebView2 桌面外壳（`dsh-desktop-win7.exe`，PE Subsystem `6.1`，仅依赖 `kernel32.dll`）
  - Node.js `18.20.2` Windows 7 移植分支 + [`compat/node18-compat.cjs`](compat/node18-compat.cjs)
  - Microsoft Edge WebView2 Fixed Version `109.0.1518.140`（已内置 `vcruntime140.dll` / `msvcp140.dll` 等 VC++ 运行库）+ `WebView2Loader.dll`

---

## Win7 使用步骤 / Quick Start

1. **下载完整压缩包并校验 SHA-256**  
   下载 [DSH-Win7-0.2.3-alpha3.zip](https://github.com/All125/dsh-win7/releases/latest/download/DSH-Win7-0.2.3-alpha3.zip)。打开压缩包所在目录的命令提示符（CMD），运行 Windows 7 自带的 `certutil` 校验文件完整性（注：Win7 原生 PowerShell 2.0 没有 `Get-FileHash`）：
   ```cmd
   certutil -hashfile DSH-Win7-0.2.3-alpha3.zip SHA256
   ```
   确认输出哈希一致：
   ```text
   c548426a6f59d94ef67d0b0ac9af6df5f4beb2b1181efdf97d434fe876e6a283
   ```
2. **解除锁定并解压到较短路径**  
   - 解压前可先右键 `DSH-Win7-0.2.3-alpha3.zip` -> **属性** -> 如底部有“**解除锁定**”按钮则勾选/点击确定（避免后续运行触发安全提示）。
   - **推荐使用 7-Zip 或 Bandizip 解压**（压缩包内含约 3 万个小文件，Win7 自带资源管理器逐个解压会比较慢，但同样可以正常打开识别）。
   - 建议解压到较短目录，例如 **`C:\dsh\DSH-Win7-0.2.3-alpha3`**（此路径下包内最长文件路径为 `211` 字符，低于 Windows `260` 字符 `MAX_PATH` 限制；桌面、我的文档等过深目录可能导致个别文件解压失败）。
3. **启动与初次使用**  
   进入解压目录，直接双击运行 **`dsh-desktop-win7.exe`**。
   - 首次启动会初始化配置与插件加载器，可能需要等待数秒至数十秒。
   - 出现预览版说明弹窗后点击 **“继续”**；在应用内通过内置目录选择器点击 **“选择工作区”**（或添加本地项目目录），再登录 DeepSeek 账号或添加 API Key 即可使用。
   - 默认数据目录位于 `%APPDATA%\DeepSeekHarness-Win7`。如需多开、隔离测试或与旧版（如 `0.2.2-rc3`）并行共存，可在启动前设置环境变量：
     ```cmd
     set DSH_DESKTOP_WIN7_HOME=C:\path\to\custom-data-dir
     dsh-desktop-win7.exe
     ```
     （外壳会自动将 `DSH_HOME` 隔离为 `%DSH_DESKTOP_WIN7_HOME%\dsh-home`。）
4. **仅运行命令行（CLI，可选）**  
   ```cmd
   node\node.exe --expose-internals --require node\node18-compat.cjs runtime\node_modules\@deepseek-ai\dsh\lib\bin.js --version
   ```

---

## 系统要求与常见问题 / System Requirements & Troubleshooting

- **系统要求**：**Windows 7 SP1 64 位（x64）**。如果您的 Win7 SP1 镜像极为早期、从未安装过任何系统补丁，建议至少保留常见的 SHA-2 / 安全更新（如 KB3063858 / KB4474419）以确保 HTTPS/证书校验与组件兼容性。
- **提示路径过长 / 解压后缺少文件**：请改用 7-Zip 重新解压到根目录附近的短路径（如 `C:\dsh\DSH-Win7-0.2.3-alpha3`），并可用包内自带的 Node 核对全量 `SHA256SUMS.txt`：
  ```cmd
  node\node.exe -e "const fs=require('fs'),p=require('path'),c=require('crypto');const L=fs.readFileSync('SHA256SUMS.txt','utf8').trim().split(/\r?\n/);let bad=[];for(const l of L){const r=l.slice(66);try{if(c.createHash('sha256').update(fs.readFileSync(r)).digest('hex')!==l.slice(0,64))bad.push(r);}catch{bad.push(r)}}console.log({files:L.length,bad});"
  ```
- **杀毒软件误报或安全警告**：`dsh-desktop-win7.exe` 未购买商业代码签名证书。如有疑虑，可核对 Release 页与包内 `SHA256SUMS.txt` 校验值，或自行使用本仓库 `shell/` 源码编译。
- **启动失败或白屏排查**：启动日志位于 `%APPDATA%\DeepSeekHarness-Win7\logs\`（如果设置了 `DSH_DESKTOP_WIN7_HOME` 则位于 `%DSH_DESKTOP_WIN7_HOME%\logs\`），请重点查看 `shell.log` 与 `host.log`。
- **与高版本 Node 会话目录冲突**：若电脑此前用新版 Node（v22+）在默认 `%USERPROFILE%\.dsh` 生成过 `.jsonl.zstd` 会话文件，直接共用会因当前内置 Node 18 不支持 Zstd 压缩而报错；用双击桌面版 `dsh-desktop-win7.exe` 时外壳会自动把 `DSH_HOME` 隔离到数据目录下，命令行单独调用时也请搭配独立的 `DSH_HOME`。

---

## 已知限制与安全说明 / Known Limitations & Security Notice

1. **预览版基线**：上游 `dsh-v0.2.3-alpha.3` 属于早期 `alpha` 预览版本，部分功能与插件 API 仍在演进中。
2. **旧版内核组件安全提醒**：为兼容 Windows 7 SP1，内置的 Node `18.20.2` 非官方分支与 WebView2 `109.0.1518.140` 均已停止微软/上游安全更新。请勿用内嵌浏览视图访问不受信任的高风险第三方网页。
3. **Node 18.20.2 运行时边界**：
   - 不支持 Node 22+ `node:sqlite` 与 `node:zlib` Zstd 压缩（`dsh-session-persistence-jsonl` 默认设为 `DEFAULT_COMPRESSION = "none"`）。
   - 禁用了 `hmr`、`desktop-product-telemetry` 与 `product-analytics`；安装或切换插件需重启应用生效。
   - 桌面外壳采用 `web-app` 环回 HTTP Token + Cookie 会话鉴权（跳过 Electron 父进程 IPC `receiveDesktopSecret` 与 `shared-texture`）。
4. **WebView2 109 界面与选择器**：
   - 工作区选择器固定采用应用内 Browse 目录选择器（`@deepseek-ai/dsh-client-ui-directory-picker-browse`），避免 Win7 下原生文件夹弹窗卡死主线程。
   - 浏览器端 `color-mix()` 与 `light-dark()` 已预生成 Chromium 109 回退样式。

更多细节请参阅 [`docs/`](docs/)。

---

## 仓库目录说明 / Repository Layout

> 本 Git 仓库仅包含可直接开源分发的源码、兼容垫片、补丁脚本、文档与许可证；约 489 MiB 的完整便携包请从 [GitHub Releases](https://github.com/All125/dsh-win7/releases/latest) 下载。

```text
.
├── shell/                     # Win7 Go WebView2 桌面外壳源码 (含 go.mod / vendor)
├── compat/
│   └── node18-compat.cjs      # Node 18.20.2 运行时标准库与模块加载器垫片
├── scripts/
│   ├── apply-runtime-patches.mjs  # Node 18 / 独立启动 / Browse 选择器运行时补丁
│   ├── apply-css-compat.mjs       # Chromium 109 CSS-in-JS (color-mix / light-dark) 回退处理
│   ├── css-compat.mjs             # DevTools 独立 CSS color-mix 回退处理器
│   └── seal-package.mjs           # 卫生检查、生成 SHA256SUMS.txt 与封装 .zip/.sha256
├── docs/                      # 构建、兼容补丁、升级说明、已知限制与 Win7 验收记录
├── licenses/                  # 上游 MIT、Third-Party Notices、Go 与 Node 18 Win7 许可
├── LICENSE
├── README.md
└── RELEASE_NOTES.md
```

---

## 从源码复现构建 / Build From Source

如需自行完整复现便携版（在 Windows 10/11 构筑环境上）：

1. **构建官方上游产物**：
   ```powershell
   git clone --branch dsh-v0.2.3-alpha.3 --depth 1 https://github.com/deepseek-ai/deepseek-harness build/v023alpha3
   cd build/v023alpha3
   pnpm install --frozen-lockfile
   pnpm run build:official
   # 按上游 apps/desktop 发布打包脚本产出 runtime/ 便携运行时目录
   ```
2. **组装目标便携目录 `DSH-Win7-0.2.3-alpha3\`**：放入上述 `runtime\`、Win7 Node `18.20.2` (`node\`)、WebView2 Runtime `109.0.1518.140` (`WebView2Runtime\` 与 `WebView2Loader.dll`)、`compat\node18-compat.cjs` -> `node\node18-compat.cjs`、`licenses\`、`docs\` 与 `VERSION.txt`/`README.txt`。
3. **编译 Win7 Go 桌面外壳**：使用支持 Windows 7 的 Go 编译器（例如 `go-legacy-win7` `go1.26.9`）：
   ```powershell
   cd shell
   $env:GOOS='windows'; $env:GOARCH='amd64'; $env:CGO_ENABLED='0'; $env:GOAMD64='v1'
   go vet -mod=vendor ./...
   go build -mod=vendor -ldflags "-H windowsgui -s -w" -o ..\DSH-Win7-0.2.3-alpha3\dsh-desktop-win7.exe .
   ```
4. **应用 Win7 / Node 18 / Chromium 109 运行时补丁**：
   ```powershell
   node scripts/apply-runtime-patches.mjs DSH-Win7-0.2.3-alpha3/runtime/node_modules
   # 使用 esbuild@0.21.5 --target=chrome109 --allow-overwrite 降级 client.pdf.js
   node scripts/css-compat.mjs DSH-Win7-0.2.3-alpha3/runtime/node_modules/@deepseek-ai/dsh-experimental-inspector/lib/devtools/application_tokens.css
   node scripts/css-compat.mjs DSH-Win7-0.2.3-alpha3/runtime/node_modules/@deepseek-ai/dsh-experimental-inspector/lib/devtools/design_system_tokens.css
   node scripts/apply-css-compat.mjs DSH-Win7-0.2.3-alpha3/runtime/node_modules/@deepseek-ai
   ```
5. **生成全量校验清单并打包**：
   ```powershell
   node scripts/seal-package.mjs DSH-Win7-0.2.3-alpha3
   ```

---

## 致谢与协议 / License & Acknowledgements

- 上游项目：[deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness)（[MIT License](licenses/REPO-LICENSE)）
- 第三方依赖许可详情见 [`licenses/`](licenses/) 目录与 [`licenses/THIRD_PARTY_NOTICES.md`](licenses/THIRD_PARTY_NOTICES.md)。
