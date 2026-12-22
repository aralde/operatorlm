//go:build windows

package update

import (
	"os"
	"os/exec"
	"time"
)

// restart starts the replaced binary as a new process and exits this one.
// Windows has no exec(2), so the HTTP server is stopped first to free the port
// for the child.
func restart(exe string) error {
	BeforeRestart()
	cmd := exec.Command(exe, os.Args[1:]...)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	cmd.Stdin = os.Stdin
	if err := cmd.Start(); err != nil {
		return err
	}

	go func() {
		time.Sleep(500 * time.Millisecond)
		OnQuit()
		time.Sleep(2 * time.Second)
		os.Exit(0)
	}()
	return nil
}
