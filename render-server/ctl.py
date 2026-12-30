# Lets the other scripts call ctl.sh on Mac, Linux and Windows (Windows cannot start a .sh file by itself, so Git Bash does it).
import os
import shutil
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def find_bash() -> str:
    if os.name != "nt":
        return "bash"
    # Never plain "bash" here: on Windows that can be WSL, which is a different system.
    git = shutil.which("git")
    roots = [*(Path(git).resolve().parents if git else []), Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "Git"]
    for root in roots:
        if (root / "bin" / "bash.exe").exists() and (root / "usr" / "bin").exists():
            return str(root / "bin" / "bash.exe")
    sys.exit("Git Bash not found: install Git for Windows")


BASH = find_bash()


def ctl(*a) -> str:
    args = [x.as_posix() if isinstance(x, Path) else str(x) for x in a]
    r = subprocess.run([BASH, (here / "ctl.sh").as_posix(), *args], capture_output=True, encoding="utf-8", errors="replace")
    if r.returncode:
        print(f"ctl.sh {args[0]} failed ({r.returncode}): {r.stderr.strip()[-300:]}", file=sys.stderr, flush=True)
    return r.stdout
