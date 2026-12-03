#!/usr/bin/env bash
# Copies what this repository uses from the Unlockers skills library into .claude/, unchanged, and
# records each copy's hash in .claude/unlockers-skills-library.txt: ./verify fails on a copy edited
# by hand, since the next sync would erase the edit. docs/ comes whole: the skills link into it and
# its files into each other (a few files nothing here links to come along).
#
# Usage: ci/library-sync.sh [<git ref>]   (default: main), then review the diff and commit.
set -euo pipefail

# <path in the library> <copy here>
copies=(
  "docs .claude/docs"
  "skills/review-pr .claude/skills/review-pr"
  "skills/review-slop .claude/skills/review-slop"
  "agents/merger.md .claude/library/merger.md"
)

ref=${1:-main}
cd "$(git rev-parse --show-toplevel)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q https://github.com/unlockers-ai/unlockers-skills-library "$tmp"
git -C "$tmp" checkout -q "$ref"

targets=()
for copy in "${copies[@]}"; do
  read -r src dst <<<"$copy"
  rm -rf "$dst"
  mkdir -p "$(dirname "$dst")"
  cp -R "$tmp/$src" "$dst"
  targets+=("$dst")
done
{
  echo "Copied by ci/library-sync.sh from https://github.com/unlockers-ai/unlockers-skills-library"
  echo "commit $(git -C "$tmp" rev-parse HEAD)"
  echo
  find "${targets[@]}" -type f | sort | while read -r f; do echo "blob $(git hash-object "$f") $f"; done
  echo
  cat "$tmp/LICENSE"
} >.claude/unlockers-skills-library.txt
echo "synced unlockers-skills-library $(git -C "$tmp" rev-parse --short HEAD)"
