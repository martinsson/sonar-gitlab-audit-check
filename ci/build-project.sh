#!/usr/bin/env bash
# The analysis of one project, in its own folder: public/projets/<gitlab path>/. Analysing another
# project, or rebuilding the whole report (ci/build-pages.sh), never touches it; analysing the same
# project again replaces it.
#
#   GITLAB_URL=... GITLAB_TOKEN=... ci/build-project.sh group/sub/project
#   JIRA_URL=... JIRA_TOKEN=... ci/build-project.sh group/sub/project ABC     # with Jira project ABC
#   python3 -m http.server -d public   # then http://localhost:8000/projet.html
#
# The folder holds what projet.html shows for that project on top of the whole report:
#   rapport.txt        GitLabProjectReport: cadence, contributors, merge requests, findings
#   jira-*.csv         JiraExtract --project <key>: tickets, status changes, versions (with a key)
#   manifest.json      the project, the Jira key, when, and the files
# and public/projets/index.json lists every project folder, for the pages to find them.
#
# Optional variables:
#   PROJECT_DAYS     window in days, for both tools (default: theirs, 180 and 365)
#   PUBLIC_DIR       the site (default public)
#   AUDIT_CP         classpath of tools already built (skips the Maven build)
#
# Tokens come from the environment and are never printed. The output is client data: never commit
# it, and publish it only where access is limited to the project's members.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

if [ $# -lt 1 ] || [ $# -gt 2 ]; then
  echo "Usage: ci/build-project.sh <gitlab path> [jira project key]" >&2
  exit 2
fi
path=${1#/}
path=${path%/}
jira=${2:-}
case "/$path/" in
*/../* | */./* | *//*)
  echo "Not a GitLab path: $1 (group/sub/project expected)." >&2
  exit 2
  ;;
esac

require_vars GITLAB_URL GITLAB_TOKEN
[ -z "$jira" ] || require_vars JIRA_URL JIRA_TOKEN
build_tools

PUBLIC=${PUBLIC_DIR:-public}
OUT="$PUBLIC/projets/$path"
days=()
[ -n "${PROJECT_DAYS:-}" ] && days=(--days "$PROJECT_DAYS")

rm -rf "$OUT"
mkdir -p "$OUT"

step "GitLabProjectReport: $path"
tool projectreport.GitLabProjectReport --path "$path" --color never \
  "${days[@]+"${days[@]}"}" >"$OUT/rapport.txt"

if [ -n "$jira" ]; then
  step "JiraExtract: $jira"
  tool jiraextract.JiraExtract --project "$jira" --out-dir "$OUT" --no-raw \
    "${days[@]+"${days[@]}"}"
fi

files=""
sep=""
for f in "$OUT"/*.csv; do
  [ -f "$f" ] || continue
  files="$files$sep$(json_string "$(basename "$f")")"
  sep=", "
done
cat >"$OUT/manifest.json" <<EOF
{
  "project": $(json_string "$path"),
  "jira": $(json_string "$jira"),
  "generated": $(json_string "$(date -u +%Y-%m-%dT%H:%M:%SZ)"),
  "pipeline": $(json_string "${CI_PIPELINE_URL:-}"),
  "files": [$files],
  "extras": ["rapport.txt"]
}
EOF

# The index: every folder that has a manifest, whatever run wrote it.
entries=""
sep=""
while IFS= read -r m; do
  p=${m#"$PUBLIC/projets/"}
  entries="$entries$sep$(json_string "${p%/manifest.json}")"
  sep=", "
done < <(find "$PUBLIC/projets" -name manifest.json | LC_ALL=C sort)
printf '{ "projects": [%s] }\n' "$entries" >"$PUBLIC/projets/index.json"

cat "$OUT/manifest.json"
echo "PROJECT READY: $OUT"
