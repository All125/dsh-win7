package main

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"unicode/utf16"
	"unsafe"

	"golang.org/x/sys/windows"
)

// launchHostProcess starts the bundled Node runtime with the upstream
// dsh-desktop-host entry using CreateProcessW.
//
// Security contract: the executable path and every argument are fixed
// members of this release's directory layout, resolved by the caller and
// validated with os.Stat before this function runs. The process is created
// with an explicit argument vector — no shell, no command string built from
// user input, no environment expansion — so no injection surface exists.
// The child runs windowless, inherits only the readiness pipe and the log
// file as its stdio, and its handle is returned for job-object reaping.
func launchHostProcess(nodeExe, nodeBin, entry, runtimeDir, projectDir, pnpm, home string, logFile *os.File) (*os.Process, io.ReadCloser, error) {
	argv := []string{
		nodeExe,
		"--expose-internals",
		"--require", filepath.Join(nodeBin, "node18-compat.cjs"),
		entry,
		runtimeDir,
		projectDir,
		filepath.Join(runtimeDir, "primary-runtime"),
		pnpm,
		nodeBin,
	}
	var inherit windows.SecurityAttributes
	inherit.InheritHandle = 1
	var readPipe, writePipe windows.Handle
	if err := windows.CreatePipe(&readPipe, &writePipe, &inherit, 0); err != nil {
		return nil, nil, fmt.Errorf("readiness pipe: %w", err)
	}
	defer windows.CloseHandle(writePipe)
	current := windows.CurrentProcess()
	var errHandle windows.Handle
	err := windows.DuplicateHandle(current, windows.Handle(logFile.Fd()), current, &errHandle, 0, true, windows.DUPLICATE_SAME_ACCESS)
	if err != nil {
		windows.CloseHandle(readPipe)
		return nil, nil, fmt.Errorf("stderr duplicate: %w", err)
	}
	defer windows.CloseHandle(errHandle)
	si := &windows.StartupInfo{
		Cb:        uint32(unsafe.Sizeof(windows.StartupInfo{})),
		Flags:     windows.STARTF_USESTDHANDLES,
		StdOutput: writePipe,
		StdErr:    errHandle,
	}
	pi := &windows.ProcessInformation{}
	env := os.Environ()
	env = append(env,
		"DSH_DESKTOP_NODE_EXECUTABLE="+nodeExe,
		"DSH_HOME="+filepath.Join(home, "dsh-home"),
	)
	commandLine, err := windows.UTF16PtrFromString(commandLineOf(argv))
	if err != nil {
		windows.CloseHandle(readPipe)
		return nil, nil, err
	}
	executable, err := windows.UTF16PtrFromString(nodeExe)
	if err != nil {
		windows.CloseHandle(readPipe)
		return nil, nil, err
	}
	dir, err := windows.UTF16PtrFromString(projectDir)
	if err != nil {
		windows.CloseHandle(readPipe)
		return nil, nil, err
	}
	err = windows.CreateProcess(
		executable,
		commandLine,
		nil,
		nil,
		true,
		windows.CREATE_NO_WINDOW|windows.CREATE_UNICODE_ENVIRONMENT,
		environmentBlock(env),
		dir,
		si,
		pi,
	)
	if err != nil {
		windows.CloseHandle(readPipe)
		return nil, nil, fmt.Errorf("node 宿主进程启动失败: %w", err)
	}
	windows.CloseHandle(pi.Thread)
	stdout := os.NewFile(uintptr(readPipe), "host-stdout")
	proc, err := os.FindProcess(int(pi.ProcessId))
	if err != nil {
		stdout.Close()
		return nil, nil, fmt.Errorf("host process handle: %w", err)
	}
	windows.CloseHandle(pi.Process)
	return proc, stdout, nil
}

// commandLineOf renders an argument vector into the Windows command-line
// convention (each argument quoted when needed), matching what
// CreateProcess consumers expect and staying injectable-free because every
// element keeps its argument identity.
func commandLineOf(argv []string) string {
	out := make([]byte, 0, 512)
	for i, arg := range argv {
		if i > 0 {
			out = append(out, ' ')
		}
		out = append(out, quoteArgument(arg)...)
	}
	return string(out)
}

func quoteArgument(arg string) []byte {
	needsQuoting := arg == ""
	for _, r := range arg {
		if r == ' ' || r == '\t' || r == '\n' || r == '\v' || r == '"' {
			needsQuoting = true
			break
		}
	}
	if !needsQuoting {
		return []byte(arg)
	}
	out := []byte{'"'}
	backslashes := 0
	for i := 0; i < len(arg); i++ {
		c := arg[i]
		switch c {
		case '\\':
			backslashes++
		case '"':
			out = append(out, bytesOfBackslash(backslashes+1)...)
			out = append(out, '"')
			backslashes = 0
		default:
			out = append(out, bytesOfBackslash(backslashes)...)
			out = append(out, c)
			backslashes = 0
		}
	}
	out = append(out, bytesOfBackslash(backslashes)...)
	out = append(out, '"')
	return out
}

func bytesOfBackslash(n int) []byte {
	if n <= 0 {
		return nil
	}
	return bytes.Repeat([]byte{'\\'}, n)
}

// environmentBlock renders NAME=VALUE entries into the UTF-16 NUL-separated
// double-NUL-terminated block CreateProcessW expects.
func environmentBlock(entries []string) *uint16 {
	var u16 []uint16
	for _, entry := range entries {
		if entry == "" {
			continue
		}
		u16 = append(u16, utf16.Encode([]rune(entry))...)
		u16 = append(u16, 0)
	}
	u16 = append(u16, 0)
	return &u16[0]
}
