package edge

// Security boundary for a pinned local origin, ported from the Reasonix
// Win7 delivery of this library: navigation and popups are cancelled unless
// the target document is the trusted origin itself, so renderer content
// cannot redirect the window anywhere else. The dsh host URL already embeds
// its per-process credential, so no launch cookie is installed here.

import (
	"fmt"
	"net/url"
	"unsafe"

	"golang.org/x/sys/windows"
)

//go:uintptrescapes
func callCOM(object uintptr, index int, args ...uintptr) error {
	vt := *(*uintptr)(unsafe.Pointer(object))
	proc := *(*ComProc)(unsafe.Pointer(vt + uintptr(index)*unsafe.Sizeof(uintptr(0))))
	hr, _, _ := proc.Call(append([]uintptr{object}, args...)...)
	if int32(hr) < 0 {
		return fmt.Errorf("WebView2 HRESULT 0x%08x", uint32(hr))
	}
	return nil
}

func trustedDocument(raw, origin string) bool {
	u, err := url.Parse(raw)
	return err == nil && origin != "" && u.Scheme+"://"+u.Host == origin && u.User == nil && (u.Path == "/" || u.Path == "/index.html")
}

type secureHandler struct {
	vtbl  *secureHandlerTable
	owner *Chromium
	popup bool
}

type secureHandlerTable struct{ query, add, release, invoke ComProc }

var secureTable = secureHandlerTable{
	NewComProc(func(this *secureHandler, iid, out uintptr) uintptr {
		requested := *(*windows.GUID)(unsafe.Pointer(iid))
		unknown := windows.GUID{Data4: [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
		expected := windows.GUID{Data1: 0x9adbe429, Data2: 0xf36d, Data3: 0x432b, Data4: [8]byte{0x9d, 0xdc, 0xf8, 0x88, 0x1f, 0xbd, 0x76, 0xe3}}
		if this.popup {
			expected = windows.GUID{Data1: 0xd4c185fe, Data2: 0xc81c, Data3: 0x4989, Data4: [8]byte{0x97, 0xaf, 0x2d, 0x3f, 0xa7, 0xab, 0x56, 0x51}}
		}
		if requested != unknown && requested != expected {
			*(*uintptr)(unsafe.Pointer(out)) = 0
			return 0x80004002
		}
		*(*uintptr)(unsafe.Pointer(out)) = uintptr(unsafe.Pointer(this))
		return 0
	}),
	NewComProc(func(this *secureHandler) uintptr { return 1 }),
	NewComProc(func(this *secureHandler) uintptr { return 1 }),
	NewComProc(func(this *secureHandler, sender, args uintptr) uintptr {
		if this.popup {
			_ = callCOM(args, 6, 1)
			return 0
		}
		var uri *uint16
		if err := callCOM(args, 3, uintptr(unsafe.Pointer(&uri))); err != nil {
			_ = callCOM(args, 8, 1)
			return 0
		}
		trusted := trustedDocument(windows.UTF16PtrToString(uri), this.owner.TrustedOrigin)
		windows.CoTaskMemFree(unsafe.Pointer(uri))
		if !trusted {
			_ = callCOM(args, 8, 1)
		}
		return 0
	}),
}

func (e *Chromium) installNavigationGuard() error {
	if e.TrustedOrigin == "" {
		return nil
	}
	e.secureNavigation = &secureHandler{vtbl: &secureTable, owner: e}
	e.securePopup = &secureHandler{vtbl: &secureTable, owner: e, popup: true}
	var token _EventRegistrationToken
	for _, item := range []struct {
		proc    ComProc
		handler *secureHandler
	}{
		{e.webview.vtbl.AddNavigationStarting, e.secureNavigation},
		{e.webview.vtbl.AddNewWindowRequested, e.securePopup},
	} {
		hr, _, _ := item.proc.Call(uintptr(unsafe.Pointer(e.webview)), uintptr(unsafe.Pointer(item.handler)), uintptr(unsafe.Pointer(&token)))
		if int32(hr) < 0 {
			return fmt.Errorf("cannot install navigation boundary: HRESULT 0x%08x", uint32(hr))
		}
	}
	return nil
}
