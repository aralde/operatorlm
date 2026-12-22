//go:build !windows

package update

import (
	"log"
	"os"
	"syscall"
)

// restart replaces the current process image with the updated binary. The
// PID is kept, so systemd and other supervisors keep tracking the service.
// Once the server has been stopped there is no way back, so a failed exec
// exits non-zero and leaves recovery to the supervisor or the next launch.
func restart(exe string) error {
	BeforeRestart()
	err := syscall.Exec(exe, append([]string{exe}, os.Args[1:]...), os.Environ())
	log.Printf("update: exec %s failed: %v", exe, err)
	os.Exit(1)
	return err
}
