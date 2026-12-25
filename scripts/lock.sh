#!/usr/bin/env bash
# Usage: scripts/lock.sh <command> [<argument>...]. Runs the command when no other command holds the lock of this machine.
# The tests of npm run verify, its build and Stryker use this lock, because the timing tests fail on a loaded machine.
set -euo pipefail

if (($# == 0)); then
	echo "Usage: scripts/lock.sh <command> [<argument>...]" >&2
	exit 2
fi
# One file for all worktrees. It is not in $TMPDIR, because two shells can have different values for it.
lock="${SOUS_LOCK_FILE:-/tmp/sous-heavy.lock}"

# A command that holds the lock can start this script again. A second lock would wait for the first one without end.
if [[ "${SOUS_LOCK_HELD:-}" == "$lock" ]]; then
	exec "$@"
fi
export SOUS_LOCK_HELD="$lock"

# Python, because macOS has no flock command, and npm run tools:install needs Python on Linux and macOS.
# The command replaces Python and keeps the open file. The kernel releases the lock when the command ends, also after a kill.
exec python3 -I -c '
import fcntl, os, signal, sys
# Python changes these two signals, and the command would inherit SIGPIPE.
signal.signal(signal.SIGINT, signal.SIG_DFL)
signal.signal(signal.SIGPIPE, signal.SIG_DFL)
path, *command = sys.argv[1:]
# Another user of the machine must be able to open the file: the umask must not change its mode, and Linux can refuse O_CREAT
# for an existing file of another user in /tmp (fs.protected_regular).
def open_lock():
	try:
		return os.open(path, os.O_RDONLY)
	except FileNotFoundError:
		pass
	umask = os.umask(0)
	try:
		return os.open(path, os.O_RDONLY | os.O_CREAT | os.O_EXCL, 0o666)
	except FileExistsError:
		return os.open(path, os.O_RDONLY)
	finally:
		os.umask(umask)
lock = open_lock()
try:
	fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
	print(f"lock: Another command holds {path}. This command waits for it: {command[0]}", file=sys.stderr, flush=True)
	fcntl.flock(lock, fcntl.LOCK_EX)
os.set_inheritable(lock, True)
os.execvp(command[0], command)
' "$lock" "$@"
