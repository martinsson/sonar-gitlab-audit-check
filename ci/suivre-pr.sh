#!/usr/bin/env bash
# Waits until a GitHub pull request needs someone, then says why; the skill suivre-pr runs it in a
# loop. Read-only. The last line is one of:
#   FUSIONNEE | FERMEE      over; comments that came in since are printed above
#   CI_ROUGE                a check failed (listed above, with its link)
#   CONFLIT                 the branch no longer merges into main
#   COMMENTAIRES            comments or reviews newer than --depuis (printed above)
#   EN_ATTENTE              nothing new within --max seconds: run it again
# Before it, "depuis: <time>" is the --depuis to pass next time, so a comment is reported once.
#
# Usage: ci/suivre-pr.sh <pr> [--depuis <ISO 8601 UTC>] [--max <seconds>]
# --max defaults to 110 s, under the 2 min an agent's shell command may last by default.
set -euo pipefail

[ $# -ge 1 ] || { echo "usage: ci/suivre-pr.sh <pr> [--depuis <time>] [--max <seconds>]" >&2; exit 2; }
pr=$1
shift
depuis=1970-01-01T00:00:00Z
max=110
while [ $# -gt 0 ]; do
  case $1 in
    --depuis) depuis=$2; shift 2 ;;
    --max) max=$2; shift 2 ;;
    *) echo "option inconnue : $1" >&2; exit 2 ;;
  esac
done

end=$((SECONDS + max))
while :; do
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  pr_json=$(gh pr view "$pr" --json state,mergeable,statusCheckRollup,comments,reviews)
  inline=$(gh api "repos/{owner}/{repo}/pulls/$pr/comments" --paginate \
    --jq ".[] | select(.created_at > \"$depuis\") | \"- \(.user.login), \(.path):\(.line // .original_line) : \(.body)\"")

  # A check run has a conclusion, a commit status a state.
  failed=$(jq -r '.statusCheckRollup[]
    | select((.conclusion // .state) as $c
        | ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"] | index($c))
    | "- \(.name // .context) : \(.detailsUrl // .targetUrl)"' <<<"$pr_json")
  comments=$(jq -r --arg d "$depuis" '
    (.comments[] | select(.createdAt > $d) | "- \(.author.login) : \(.body)"),
    (.reviews[] | select(.submittedAt > $d and .body != "") | "- \(.author.login) (revue \(.state)) : \(.body)")' <<<"$pr_json")
  comments="$comments${inline:+
$inline}"
  [ -n "${comments//[[:space:]]/}" ] || comments=""

  # Merged or closed: still print what came in since, a review may land after the merge.
  case $(jq -r .state <<<"$pr_json") in
    MERGED | CLOSED)
      [ -n "$comments" ] && echo "$comments"
      echo "depuis: $now"
      [ "$(jq -r .state <<<"$pr_json")" = MERGED ] && echo FUSIONNEE || echo FERMEE
      exit 0
      ;;
  esac

  if [ -n "$failed" ]; then
    echo "$failed"
    echo "depuis: $depuis"
    echo CI_ROUGE
    exit 0
  fi
  if [ "$(jq -r .mergeable <<<"$pr_json")" = CONFLICTING ]; then
    echo "depuis: $depuis"
    echo CONFLIT
    exit 0
  fi
  if [ -n "$comments" ]; then
    echo "$comments"
    echo "depuis: $now"
    echo COMMENTAIRES
    exit 0
  fi
  if [ "$SECONDS" -ge "$end" ]; then
    echo "depuis: $depuis"
    echo EN_ATTENTE
    exit 0
  fi
  sleep 15
done
