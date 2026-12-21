#!/usr/bin/env python3
"""Restore the Cobra Robot version from backup/v1-robot.

The backup (backup/v1-robot/) holds the exact files of the robot version:
index.html, src/, assets/characters/cobra/ and PROJECT_MAP.md. This script
copies them over the project and removes the files that belong only to the
new cat rig (assets/characters/cat/, src/character/ if present).

Usage:
    python3 tools/restore_v1_robot.py

After it runs, sync dist/ and deploy again to publish the reverted version.
"""

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKUP = ROOT / "backup" / "v1-robot"

# Paths to put back from the backup (file or directory).
RESTORE = ["index.html", "src", "assets/characters/cobra", "PROJECT_MAP.md"]

# Paths created by the cat version that must not stay after a revert.
REMOVE = ["assets/characters/cat", "src/character"]


def main():
    if not BACKUP.is_dir():
        raise SystemExit(f"backup folder not found: {BACKUP}")
    for rel in REMOVE:
        target = ROOT / rel
        if target.exists():
            shutil.rmtree(target) if target.is_dir() else target.unlink()
            print("removed", rel)
    for rel in RESTORE:
        source = BACKUP / rel
        target = ROOT / rel
        if source.is_dir():
            if target.exists():
                shutil.rmtree(target)
            shutil.copytree(source, target)
        else:
            shutil.copy2(source, target)
        print("restored", rel)
    print("Done. Sync dist/ and deploy to publish the Cobra Robot version again.")


if __name__ == "__main__":
    main()
