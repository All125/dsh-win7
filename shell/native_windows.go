package main

import (
	"crypto/sha256"
	"fmt"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var user32 = windows.NewLazySystemDLL("user32.dll")
var shell32 = windows.NewLazySystemDLL("shell32.dll")

func enableDPIAwareness() error {
	// System DPI awareness is available on Win7 and prevents bitmap scaling.
	user32.NewProc("SetProcessDPIAware").Call()
	aware, _, err := user32.NewProc("IsProcessDPIAware").Call()
	if aware == 0 {
		return fmt.Errorf("cannot enable desktop DPI awareness: %w", err)
	}
	return nil
}

// acquireInstance holds a named mutex so only one shell window per data
// directory runs at a time; the host profile lock would reject a second
// launch anyway, but the window should never appear just to report that.
func acquireInstance(home string) (func(), error) {
	key := fmt.Sprintf("Local\\DeepSeekHarness-Win7-%x", sha256.Sum256([]byte(strings.ToLower(filepath.Clean(home)))))
	raw, _, err := windows.NewLazySystemDLL("kernel32.dll").NewProc("CreateMutexW").Call(0, 0, uintptr(unsafe.Pointer(wide(key))))
	h := windows.Handle(raw)
	if h != 0 && err == windows.ERROR_ALREADY_EXISTS {
		windows.CloseHandle(h)
		return nil, fmt.Errorf("此数据目录已由另一 DeepSeek Harness Win7 窗口使用，请切换至现有窗口")
	}
	if h == 0 {
		return nil, err
	}
	return func() { windows.CloseHandle(h) }, nil
}

func wide(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func messageBox(title, body string) {
	_, _, _ = user32.NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(wide(body))), uintptr(unsafe.Pointer(wide(title))), 0x10)
}

// openNative hands a file or URL to the shell, so external documents and
// links leave the WebView2 window instead of being silently blocked.
func openNative(target string) error {
	r, _, _ := shell32.NewProc("ShellExecuteW").Call(0, uintptr(unsafe.Pointer(wide("open"))), uintptr(unsafe.Pointer(wide(target))), 0, 0, 1)
	if r <= 32 {
		return fmt.Errorf("ShellExecuteW failed (%d)", r)
	}
	return nil
}
