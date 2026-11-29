package main

import (
	"fmt"
	"unsafe"

	"golang.org/x/sys/windows"
)

// assignKillOnCloseJob places the host process in a job object whose handle
// this shell owns. When the shell closes the handle — normally at exit, or
// after a crash — Windows reclaims the host and every process it spawned.
//
// AssignProcessToJobObject requires PROCESS_SET_QUOTA (and
// PROCESS_TERMINATE) on the process handle; opening with a narrower mask
// fails with Access denied and the kill-on-close guarantee silently never
// applies.
func assignKillOnCloseJob(pid int) (uintptr, error) {
	job, err := windows.CreateJobObject(nil, nil)
	if err != nil {
		return 0, err
	}
	info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{}
	info.BasicLimitInformation.LimitFlags = windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
	if _, err = windows.SetInformationJobObject(
		job,
		windows.JobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&info)),
		uint32(unsafe.Sizeof(info)),
	); err != nil {
		windows.CloseHandle(job)
		return 0, err
	}
	process, err := windows.OpenProcess(
		windows.PROCESS_SET_QUOTA|windows.PROCESS_TERMINATE, false, uint32(pid))
	if err != nil {
		windows.CloseHandle(job)
		return 0, fmt.Errorf("OpenProcess(宿主): %w", err)
	}
	defer windows.CloseHandle(process)
	if err = windows.AssignProcessToJobObject(job, process); err != nil {
		windows.CloseHandle(job)
		return 0, fmt.Errorf("AssignProcessToJobObject: %w", err)
	}
	return uintptr(job), nil
}

func closeHandle(h uintptr) {
	_ = windows.CloseHandle(windows.Handle(h))
}
