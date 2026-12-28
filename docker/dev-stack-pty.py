# Runs a command on a terminal of its own and types for the tests of dev-stack.sh. Standard input: JSON
# {"argv": [...], "env": {...}, "steps": [["what to wait for", "what to type" or null], ...]}. A null closes the input
# (Ctrl-D). Prints everything the terminal showed; ends with the command's exit code, or 97 when a wait timed out.
import json, os, pty, select, sys, time

plan = json.load(sys.stdin)
pid, fd = pty.fork()
if pid == 0:
    os.execvpe(plan["argv"][0], plan["argv"], plan["env"])
shown = b""
seen = 0


def read(timeout):
    global shown
    if not select.select([fd], [], [], timeout)[0]:
        return True
    try:
        chunk = os.read(fd, 65536)
    except OSError:
        return False
    shown += chunk
    return bool(chunk)


def done(code):
    sys.stdout.write(shown.decode("utf-8", "replace").replace("\r\n", "\n"))
    sys.exit(code)


for wait, typed in plan["steps"]:
    end = time.time() + 60
    while wait.encode() not in shown[seen:]:
        if time.time() > end or not read(0.2):
            os.kill(pid, 9)
            done(97)
    seen = shown.index(wait.encode(), seen) + len(wait.encode())
    # A hidden question turns the echo off just after it is printed.
    time.sleep(0.2)
    os.write(fd, b"\x04" if typed is None else (typed + "\n").encode())
end = time.time() + 90
while read(0.2):
    if time.time() > end:
        os.kill(pid, 9)
        done(97)
done(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
