#!/usr/bin/env bash
# One automatic review of a pull request, as .github/workflows/revue.yml runs it: Claude Code applies
# one lens skill (review-pr or review-slop, from the Unlockers library) to the diff, the report is
# posted as a new comment, and the exit code is the verdict: 1 on a Critical finding, or when no
# report with a summary line came back ("not reviewed" is never "no finding").
#
# The model gets no shell (Read, Grep, Glob, Write), so the diff, the commits and the description
# are written to a file first, and GH_TOKEN is kept from it. Whoever can open a pull request from a
# branch of this repository can change this workflow anyway; forks get no secret.
#
# Usage: ci/revue-pr.sh <review-pr|review-slop> <pr> <base sha> <head sha>
# Needs: claude (Claude Code) logged in, or CLAUDE_CODE_OAUTH_TOKEN; gh with GH_TOKEN.
set -euo pipefail

[ $# -eq 4 ] || { echo "usage: ci/revue-pr.sh <review-pr|review-slop> <pr> <base sha> <head sha>" >&2; exit 2; }
lens=$1 pr=$2 base=$3 head=$4
case $lens in review-pr | review-slop) ;; *) echo "unknown lens: $lens" >&2; exit 2 ;; esac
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

env -u GH_TOKEN claude -p --model sonnet --tools "Read,Grep,Glob,Write" --permission-mode acceptEdits \
  --max-turns 80 --no-session-persistence --output-format text \
  "Run the $lens skill: read .claude/skills/$lens/SKILL.md and follow it in full, with every file \
it links. Compare $head, base $base, merge base $merge_base, PR #$pr. You have no shell: the PR \
description, its commits and its diff are in $context, so protocol steps 1 and 2 are done; read \
whole files and search the repository with Read, Grep and Glob. report_path: $report. This \
repository's own rules for reviews are in AGENTS.md." >/dev/null

[ -f "$report" ] || { echo "no report: not reviewed" >&2; exit 1; }
gh pr comment "$pr" --body-file "$report"

summary=$(grep -E '[0-9]+ Critical, [0-9]+ Major, [0-9]+ Minor' "$report" | tail -1 || true)
echo "${summary:-no summary line: not reviewed}"
[ -n "$summary" ] && [[ $summary =~ (^|[^0-9])0\ Critical ]]
