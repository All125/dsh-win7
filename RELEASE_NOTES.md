# DeepSeek Harness for Windows 7 (`0.2.3-alpha.3-win7`)

> **非官方社区 Win7 SP1 x64 便携移植版**  
> 基于官方 [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 标签 `dsh-v0.2.3-alpha.3`（提交 `841f76d3c51966375ebed9b25512ebce4ac02079`）构建并在 **Windows 7 SP1 x64 (Build 7601)** 实机环境中完成隔离启动与界面验收。

## 下载与校验 / Downloads & Checksums

| 文件名 | 大小 | SHA-256 |
| --- | --- | --- |
| [DSH-Win7-0.2.3-alpha3.zip](https://github.com/All125/dsh-win7/releases/download/v0.2.3-alpha.3-win7/DSH-Win7-0.2.3-alpha3.zip) | `512,663,299` bytes (`488.91 MiB`) | `c548426a6f59d94ef67d0b0ac9af6df5f4beb2b1181efdf97d434fe876e6a283` |
| [DSH-Win7-0.2.3-alpha3.zip.sha256](https://github.com/All125/dsh-win7/releases/download/v0.2.3-alpha.3-win7/DSH-Win7-0.2.3-alpha3.zip.sha256) | `92` bytes | 压缩包校验文件 |

Windows 7 原生命令提示符（CMD）校验命令（Win7 自带 PowerShell 2.0 不支持 `Get-FileHash`，请使用 `certutil`）：
```cmd
certutil -hashfile DSH-Win7-0.2.3-alpha3.zip SHA256
```

## Win7 快速使用
1. **下载完整压缩包**：点击上方 **`DSH-Win7-0.2.3-alpha3.zip`**（**不要下载 `Source code (zip)`**，源码包内不含可执行程序与运行环境）。
2. **校验文件**：运行上面的 `certutil -hashfile` 命令，核对哈希值为 `c548426a6f59d94ef67d0b0ac9af6df5f4beb2b1181efdf97d434fe876e6a283`。
3. **解除锁定并解压到短路径**：右键压缩包 -> 属性 -> 若有“解除锁定”则先解除，然后使用 **7-Zip / Bandizip** 解压到较短目录（例如 `C:\dsh\DSH-Win7-0.2.3-alpha3`，避免超过 Windows `260` 字符路径上限）。
4. **直接启动**：双击运行目录内的 **`dsh-desktop-win7.exe`**（内置 Node `18.20.2` 与 WebView2 `109.0.1518.140` 及 VC++ 运行库，无需额外安装），按引导点击 **“继续” -> 选择工作区 -> 登录或配置 API Key** 即可使用。

## 本版更新要点（对比 `0.2.2-rc.3-win7`）
- **上游同步至 `dsh-v0.2.3-alpha.3`**：集成新版本界面与插件能力，包名与目录独立于旧版（`DSH-Win7-0.2.3-alpha3\`），可直接并行共存体验。
- **Go 桌面外壳升级至 `0.2.3-alpha.3-win7`**：保持 PE32+ OS/Subsystem `6.1`、隔离 `DSH_HOME` 与作业对象（Job Object）干净退出。
- **适配上游 `dsh-desktop-host` 与 `undici@8.12.4`**：
  - 在独立无 Electron IPC (`!process.connected`) 场景下跳过 `receiveDesktopSecret` 握手，回退环回 HTTP Token 鉴权；
  - `node18-compat.cjs` 新增 `globalThis.File` 垫片，并守卫 `undici` 的 `createZstdDecompress` 与 `markAsUncloneable`。
- **适配 Chromium `109` CSS-in-JS 新机制**：
  - 上游插件样式已迁移至各包 `lib/client*.js` 的 CSS-in-JS 与 `dsh-client-remote-connection/lib/index.js`，本版对全部 28 个运行时 JS bundle 与 DevTools CSS 注入带括号配平的 `color-mix()` / `light-dark()` 回退样式；
  - 使用 `esbuild --target=chrome109` 降级文档预览 PDF 模块并补充行内样式回退。

## Win7 SP1 x64 实机验证摘要
- 解压至 `C:\dsh\DSH-Win7-0.2.3-alpha3`（最长路径 `211 < 260` 字符），全部 `29,996` 个文件通过包内 `SHA256SUMS.txt` 校验。
- 实测内置 WebView2 `109.0.1518.140`（UA 确认 `Windows NT 6.1`）下界面渲染清晰：引导弹窗、Browse 工作区目录选择器（`选择工作区目录`）、插件页（含连接器）、设置页（`当前版本：0.2.3-alpha.3`）均正常操作且无脚本解析失败、无运行时异常、无 `HTTP >= 400` 报错，`WM_CLOSE` 关闭后关联进程全部清零退出。

## 注意事项 / Known Limitations
- 上游为 `alpha` 预览版；`dsh-desktop-win7.exe` 未签名；内置 Node `18.20.2` 与 WebView2 `109` 均已停止上游安全维护，请勿浏览不受信任的外部页面。
- 不支持 `node:sqlite`、`hmr` 热重载，以及由新版 Node 创建的 `.jsonl.zstd` 会话目录（如需兼容旧测试数据，建议使用 `DSH_DESKTOP_WIN7_HOME` 隔离配置目录）。
