#!/usr/bin/env bash
# One automatic review of a pull request (skill revue-pr), as .github/workflows/revue.yml runs it:
# Claude Code headless reviews the diff with one lens, the report is posted as a new comment on the
# pull request, and the exit code is the verdict (1 for BLOQUANT or no verdict at all).
#
# The model only gets Read, Grep and Glob, so an instruction slipped into a diff or a description
# cannot run anything: the diff, the commits and the description are written to a file first.
#
# Usage: ci/revue-pr.sh <classique|anti-slop> <pr> <base sha> <head sha>
# Needs: claude (Claude Code) logged in, or CLAUDE_CODE_OAUTH_TOKEN; gh with GH_TOKEN.
set -euo pipefail

[ $# -eq 4 ] || { echo "usage: ci/revue-pr.sh <classique|anti-slop> <pr> <base sha> <head sha>" >&2; exit 2; }
lens=$1 pr=$2 base=$3 head=$4
case $lens in classique | anti-slop) ;; *) echo "lentille inconnue : $lens" >&2; exit 2 ;; esac
cd "$(git rev-parse --show-toplevel)"

dir=target/revue
mkdir -p "$dir"
context=$dir/contexte-$lens.md
report=$dir/$lens.md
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

claude -p --model sonnet --tools "Read,Grep,Glob" --max-turns 60 \
  --no-session-persistence --output-format text \
  "Applique le skill revue-pr avec la lentille $lens : lis .claude/skills/revue-pr/SKILL.md puis \
.claude/skills/revue-pr/$lens.md, en entier. La PR, ses commits et son diff sont dans $context : \
l'étape 1 du skill est faite, et tu n'as pas de shell, seulement Read, Grep et Glob. Le commit relu \
est ${head:0:7}. Ta réponse finale est le rapport lui-même, en Markdown, rien d'autre, et sa \
dernière ligne est le verdict." >"$report"

gh pr comment "$pr" --body-file "$report"

verdict=$(grep -E '^Verdict : ' "$report" | tail -1 || true)
echo "${verdict:-Verdict absent}"
case $verdict in
  "Verdict : OK" | "Verdict : À CORRIGER") exit 0 ;;
  *) exit 1 ;;
esac
