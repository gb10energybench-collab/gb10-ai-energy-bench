#!/usr/bin/env bash
# Fails if any file meant for the public repository names an author, the internal platform, or a local path.
# Run from the repository root before every push.
set -u
pattern='dpani|panigrahy|kota|alems|/home/|/mnt/'
hits=$(grep -rIniE "$pattern" --exclude-dir=.git --exclude=check_anonymity.sh . || true)
if [ -n "$hits" ]; then
  echo "ANONYMITY CHECK FAILED:"
  echo "$hits" | head -40
  exit 1
fi
echo "anonymity check passed"
