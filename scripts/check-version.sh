#!/usr/bin/env bash
# Fails if the spec changed but info.version did not increase.
# The repo starts with no spec, so a missing file is handled:
#   absent on base and head -> pass
#   new in this branch       -> pass (any version; Studio rejects reuse of a published one)
#   deleted in this branch   -> fail
set -euo pipefail
base="${1:-origin/main}"
spec="${2:-openapi.yaml}"

on_base=true
git cat-file -e "$base:$spec" 2>/dev/null || on_base=false
on_head=true
[ -f "$spec" ] || on_head=false

if ! $on_base && ! $on_head; then
  echo "No $spec on $base or in this branch; nothing to check."; exit 0
fi
if $on_base && ! $on_head; then
  echo "::error file=$spec::$spec exists on $base but was deleted in this branch."; exit 1
fi
if ! $on_base; then
  echo "New spec: $spec at version $(yq '.info.version' "$spec")."; exit 0
fi

if git diff --quiet "$base"...HEAD -- "$spec"; then
  echo "Spec unchanged; no version bump needed."; exit 0
fi

new=$(yq '.info.version' "$spec")
old=$(git show "$base:$spec" | yq '.info.version')

highest=$(printf '%s\n%s\n' "$old" "$new" | sort -V | tail -n1)
if [ "$new" = "$old" ] || [ "$highest" != "$new" ]; then
  echo "::error file=$spec::Spec changed but info.version ($new) is not greater than $base ($old)."
  exit 1
fi
echo "Version bump OK: $old -> $new"
