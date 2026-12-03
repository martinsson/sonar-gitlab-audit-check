#!/usr/bin/env bash
# Copies what this repository uses from the Unlockers skills library into .claude/, unchanged: the
# review skills review-pr and review-slop, the merger agent, and docs/ (they link to it, and its
# files link to each other). Never edit the copies: what this repository does differently goes in
# AGENTS.md, which the library's skills read as "the project's conventions doc".
#
# Usage: ci/library-sync.sh [<git ref>]   (default: main), then review the diff and commit.
set -euo pipefail

ref=${1:-main}
cd "$(git rev-parse --show-toplevel)"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone -q https://github.com/unlockers-ai/unlockers-skills-library "$tmp"
git -C "$tmp" checkout -q "$ref"

rm -rf .claude/docs .claude/skills/review-pr .claude/skills/review-slop .claude/agents/merger.md
mkdir -p .claude/agents .claude/skills
cp -R "$tmp/docs" .claude/docs
cp -R "$tmp/skills/review-pr" "$tmp/skills/review-slop" .claude/skills/
cp "$tmp/agents/merger.md" .claude/agents/
{
  echo "Copied by ci/library-sync.sh from https://github.com/unlockers-ai/unlockers-skills-library"
  echo "commit $(git -C "$tmp" rev-parse HEAD)"
  echo
  cat "$tmp/LICENSE"
} >.claude/unlockers-skills-library.txt
echo "synced unlockers-skills-library $(git -C "$tmp" rev-parse --short HEAD)"
