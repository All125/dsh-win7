package main

import (
	"encoding/json"
	"fmt"
	"net/url"
	"path/filepath"

	webview "github.com/jchv/go-webview2"
)

// externalURL accepts only document and mail URLs with an authority; the
// WebView2 origin fence keeps page navigation on the host, so this is the
// sole path by which links can leave the window.
func externalURL(raw string) bool {
	u, err := url.Parse(raw)
	return err == nil && u.User == nil &&
		((u.Scheme == "https" || u.Scheme == "http") && u.Host != "" ||
			u.Scheme == "mailto" && u.Opaque != "")
}

// bindHost exposes the shell's two host-side verbs to the page and
// intercepts external link clicks, mirroring the upstream browser behaviour
// where such links open in the system browser.
func bindHost(w webview.WebView, home string) error {
	err := w.Bind("dshWin7Invoke", func(method string, raw json.RawMessage) (any, error) {
		var args []string
		_ = json.Unmarshal(raw, &args)
		arg := func(i int) string {
			if i < len(args) {
				return args[i]
			}
			return ""
		}
		switch method {
		case "openExternal":
			if !externalURL(arg(0)) {
				return nil, fmt.Errorf("URL scheme is not permitted")
			}
			return nil, openNative(arg(0))
		case "revealLogs":
			return nil, openNative(filepath.Join(home, "logs"))
		default:
			return nil, fmt.Errorf("unsupported shell verb")
		}
	})
	if err != nil {
		return err
	}
	w.Init(`(() => {
if (window.top !== window) return;
const call = (m, ...a) => window.dshWin7Invoke(m, a);
window.addEventListener('click', e => {
  const a = e.target && e.target.closest ? e.target.closest('a') : null;
  if (a && a.href && /^https?:|^mailto:/.test(a.href)) {
    try { if (new URL(a.href).origin !== location.origin) { e.preventDefault(); call('openExternal', a.href).catch(console.error); } } catch (_) {}
  }
}, true);
})();`)
	return nil
}
