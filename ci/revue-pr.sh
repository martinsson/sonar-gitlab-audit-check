#!/usr/bin/env bash
# One automatic review of a pull request, as .github/workflows/revue.yml runs it: Claude Code applies
# one lens skill (review-pr or review-slop, from the Unlockers library) to the diff, the report is
# posted as a new comment, and the exit code is the verdict: 1 on a Critical finding, or when no
# report with a summary line came back ("not reviewed" is never "no finding").
#
# The review runs with the base's rules (AGENTS.md, the lens skills, the docs, the Claude settings),
# so a pull request that rewords a rule is not judged by its own wording. The model gets Read, Grep
# and Glob only: the diff, the commits and the description go in a file first, its final answer is
# the report, and GH_TOKEN is kept from it. Limits: whoever can push a branch here can change this
# workflow itself; forks get no secret. It overwrites those rule files in the working tree: run it
# in CI or in a scratch worktree.
#
# Usage: ci/revue-pr.sh <review-pr|review-slop> <pr> <base sha> <head sha>
# Needs: claude (Claude Code) logged in, or CLAUDE_CODE_OAUTH_TOKEN; gh with GH_TOKEN.
set -euo pipefail

[ $# -eq 4 ] || { echo "usage: ci/revue-pr.sh <review-pr|review-slop> <pr> <base sha> <head sha>" >&2; exit 2; }
lens=$1 pr=$2 base=$3 head=$4
cd "$(git rev-parse --show-toplevel)"

dir=target/revue
mkdir -p "$dir"
context=$dir/context-$lens.md
report=$dir/$lens.md
rm -f "$report"
merge_base=$(git merge-base "$base" "$head")
{
  echo "# PR #$pr"
  gh pr view "$pr" --json title,body --jq '"## \(.title)\n\n\(.body)"'
  echo
  echo "## Commits"
  git log --format='- %h %s%n%n%b' "$base..$head"
  echo "## Diff (git diff $base...$head)"
  echo '```diff'
  git diff "$base...$head"
  echo '```'
} >"$context"

for rules in AGENTS.md CLAUDE.md .claude/settings.json .claude/docs .claude/skills/review-pr \
  .claude/skills/review-slop; do
  # A rule the base does not have yet (the pull request that adds it) stays as the PR has it.
  git cat-file -e "$base:$rules" 2>/dev/null && git checkout -q "$base" -- "$rules"
done

env -u GH_TOKEN claude -p --model sonnet --tools "Read,Grep,Glob" --max-turns 80 \
  --no-session-persistence --output-format text \
  "Run the $lens skill: read .claude/skills/$lens/SKILL.md and follow it in full, with every file \
it links. Compare $head, base $base, merge base $merge_base, PR #$pr. You have no shell and cannot \
write files: the PR description, its commits and its diff are in $context, so protocol steps 1 \
and 2 are done; read whole files and search the repository with Read, Grep and Glob. Your final \
answer is the report itself, in full, and nothing else. This repository's own rules for reviews \
are in AGENTS.md." >"$report"

summary=$(grep -E '[0-9]+ Critical, [0-9]+ Major, [0-9]+ Minor' "$report" | tail -1 || true)
[ -n "$summary" ] || { echo "no report with a summary line: not reviewed" >&2; cat "$report" >&2; exit 1; }
gh pr comment "$pr" --body-file "$report"
echo "$summary"
[[ $summary =~ (^|[^0-9])0\ Critical ]]
