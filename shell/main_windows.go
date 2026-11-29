package main

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"log"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	webview "github.com/jchv/go-webview2"
)
const buildVersion = "0.2.3-alpha.3-win7"

// hostWait is the startup budget for the Node host. A first launch
// initializes the profile directory and the plugin loader, which is
// measurably slower than later launches.
const hostWait = 120 * time.Second

type host struct {
	proc *os.Process
	job  uintptr
	done chan struct{}
	url  string
}

func dataHome() (string, error) {
	if h := os.Getenv("DSH_DESKTOP_WIN7_HOME"); h != "" {
		return filepath.Abs(h)
	}
	h, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(h, "DeepSeekHarness-Win7"), nil
}

// startHost launches the upstream dsh-desktop-host entry under the bundled
// Node runtime. The argument vector replicates the Electron shell's
// host-process.ts spawn: entry, runtimeDir, projectDir, primaryRuntimeDir,
// then the bundled pnpm entry and node bin directory for plugin installs.
func startHost(base, home string) (*host, error) {
	logs := filepath.Join(home, "logs")
	if err := os.MkdirAll(logs, 0700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(filepath.Join(logs, "host.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return nil, err
	}
	runtimeDir := filepath.Join(base, "runtime")
	nodeBin := filepath.Join(base, "node")
	nodeExe := filepath.Join(nodeBin, "node.exe")
	entry := filepath.Join(runtimeDir, "node_modules", "@deepseek-ai", "dsh-desktop-host", "lib", "index.js")
	pnpm := filepath.Join(runtimeDir, "primary-runtime", "dependencies", "pnpm", "bin", "pnpm.mjs")
	for _, required := range []string{
		nodeExe,
		filepath.Join(nodeBin, "node18-compat.cjs"),
		entry,
		filepath.Join(runtimeDir, "primary-runtime", "runtime.json"),
		pnpm,
	} {
		if _, err = os.Stat(required); err != nil {
			f.Close()
			return nil, fmt.Errorf("发布包不完整，缺少 %s：%w", required, err)
		}
	}
	projectDir := filepath.Join(home, "profile")
	if err = initProfile(projectDir); err != nil {
		f.Close()
		return nil, err
	}
	proc, stdout, err := launchHostProcess(nodeExe, nodeBin, entry, runtimeDir, projectDir, pnpm, home, f)
	if err != nil {
		f.Close()
		return nil, err
	}
	h := &host{proc: proc, done: make(chan struct{})}
	h.job, err = assignKillOnCloseJob(proc.Pid)
	if err != nil {
		log.Printf("job object 绑定失败（退出时将仅结束宿主进程本身）: %v", err)
	}
	ready := make(chan error, 1)
	go func() {
		// The web-app bundle prints `dsh web: <authenticatedUrl>` once the
		// whole loader tree has settled; upstream supervisors treat this
		// stdout line as the readiness protocol, and so does this shell.
		r := bufio.NewReaderSize(stdout, 16384)
		var lineErr error
		var readyLine string
		for lineErr == nil {
			var line []byte
			line, lineErr = r.ReadBytes('\n')
			text := strings.TrimRight(string(line), "\r\n")
			if after, ok := strings.CutPrefix(text, "dsh web: "); ok {
				readyLine = after
				break
			}
		}
		if readyLine == "" {
			ready <- fmt.Errorf("宿主未输出就绪地址（最后状态：%v）", lineErr)
		} else if err := validateHostURL(readyLine); err != nil {
			ready <- err
		} else {
			h.url = readyLine
			ready <- nil
		}
		drainTo(r, f)
	}()
	go func() { _, _ = proc.Wait(); f.Close(); close(h.done) }()
	select {
	case err = <-ready:
	case <-time.After(hostWait):
		err = errors.New("宿主启动超时（120 秒）")
	}
	if err != nil {
		h.stop()
		return nil, fmt.Errorf("宿主启动失败，详见 %s：%w", filepath.Join(home, "logs", "host.log"), err)
	}
	return h, nil
}

func validateHostURL(raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "http" || u.Hostname() != "127.0.0.1" || u.Port() == "" || u.User != nil {
		return fmt.Errorf("宿主就绪地址不受信任：%q", raw)
	}
	port, err := strconv.Atoi(u.Port())
	if err != nil || port < 1 || port > 65535 {
		return fmt.Errorf("宿主端口无效：%q", u.Port())
	}
	if u.Fragment == "" && u.RawQuery == "" {
		// The authenticated URL carries the process token; a bare origin
		// would leave the window at the 401 fence.
		return fmt.Errorf("宿主就绪地址缺少访问令牌：%q", raw)
	}
	return nil
}

// drainTo copies remaining host stdout into the log file after readiness so
// later prints stay diagnosable.
func drainTo(r *bufio.Reader, f *os.File) {
	_, _ = io.Copy(f, r)
}

func (h *host) origin() string {
	u, err := url.Parse(h.url)
	if err != nil {
		return h.url
	}
	return "http://" + u.Host
}

func (h *host) stop() {
	// Closing the kill-on-close job handle reclaims the host and every
	// process it spawned; no intermediate shell commands are involved.
	if h.job != 0 {
		closeHandle(h.job)
		h.job = 0
	}
	<-h.done
}

func run() error {
	if err := enableDPIAwareness(); err != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	base := filepath.Dir(exe)
	home, err := dataHome()
	if err != nil {
		return err
	}
	if err = os.MkdirAll(filepath.Join(home, "logs"), 0700); err != nil {
		return err
	}
	release, err := acquireInstance(home)
	if err != nil {
		return err
	}
	defer release()
	f, err := os.OpenFile(filepath.Join(home, "logs", "shell.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	defer f.Close()
	log.SetOutput(f)
	log.Printf("DeepSeek Harness 桌面版 %s; home=%s", buildVersion, home)
	runtimePath := filepath.Join(base, "WebView2Runtime", "109.0.1518.140")
	if _, err = os.Stat(filepath.Join(runtimePath, "msedgewebview2.exe")); err != nil {
		return fmt.Errorf("缺少固定 WebView2 109 运行时：%s", runtimePath)
	}
	_ = os.Setenv("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", runtimePath)
	_ = os.Setenv("WEBVIEW2_USER_DATA_FOLDER", filepath.Join(home, "webview"))
	// Diagnostic hook: an operator can prepend extra WebView2 arguments
	// (e.g. --remote-debugging-port) through the environment; the shell only
	// appends its own defaults so the hook stays in operator control.
	_ = os.Setenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", strings.TrimSpace(
		os.Getenv("DSH_WIN7_WEBVIEW2_ARGS")+" --disable-features=msEdgeSidebarV2"))
	h, err := startHost(base, home)
	if err != nil {
		return err
	}
	defer h.stop()
	w := webview.NewWithOptions(webview.WebViewOptions{
		DataPath:      filepath.Join(home, "webview"),
		TrustedOrigin: h.origin(),
		AutoFocus:     true,
		WindowOptions: webview.WindowOptions{
			Title:  "DeepSeek Harness " + buildVersion + " · Windows 7",
			Width:  1280,
			Height: 860,
			Center: true,
		},
	})
	if w == nil {
		return errors.New("WebView2 初始化失败，请查看 logs/shell.log")
	}
	defer w.Destroy()
	w.SetSize(760, 540, webview.HintMin)
	// Browser compat shims must exist before any page script runs; Init uses
	// AddScriptToExecuteOnDocumentCreated, which fires exactly there.
	w.Init(browserShim)
	if err = bindHost(w, home); err != nil {
		return err
	}
	go func() {
		<-h.done
		w.Dispatch(func() {
			messageBox("DeepSeek Harness 本地服务已退出", "请关闭窗口后重新启动。诊断信息位于："+filepath.Join(home, "logs", "host.log"))
			w.Destroy()
		})
	}()
	w.Navigate(h.url)
	w.Run()
	return nil
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "--version" {
		fmt.Println(buildVersion)
		return
	}
	err := run()
	// run() closes its log file on return, so report the failure on a fresh
	// handle (and mirror it to stderr for console launches).
	if err != nil {
		if f, openErr := os.OpenFile(filepath.Join(dataHomeMust(), "logs", "shell.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600); openErr == nil {
			fmt.Fprintf(f, "%s: %v\n", time.Now().Format("2006/01/02 15:04:05"), err)
			f.Close()
		}
		fmt.Fprintln(os.Stderr, err)
		messageBox("DeepSeek Harness 启动失败", err.Error())
		os.Exit(1)
	}
}

// dataHomeMust is the best-effort data directory for post-run diagnostics.
func dataHomeMust() string {
	home, err := dataHome()
	if err != nil {
		home = os.TempDir()
	}
	return home
}
