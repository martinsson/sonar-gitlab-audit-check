#!/usr/bin/env bash
# The analysis of one project, in its own folder: public/projets/<gitlab path>/. Analysing another
# project, or rebuilding the whole report (ci/build-pages.sh), never touches it; analysing the same
# project again replaces it.
#
#   GITLAB_URL=... GITLAB_APP_TOKEN=... ci/build-project.sh group/sub/project
#   JIRA_URL=... JIRA_TOKEN=... ci/build-project.sh group/sub/project ABC     # with Jira project ABC
#   (on Windows, from Git Bash)
#   python3 -m http.server -d public   # then http://localhost:8000/projet.html
#
# The folder is the project's dossier (the recipe of the rapport-projet-gitlab skill), each piece
# from one tool:
#   rapport.txt        GitLabProjectReport: cadence, contributors, merge requests, findings
#   jira-*.csv         JiraExtract --project <key>: tickets, status changes, versions (with a key)
#   dora/dora.html     DoraProject: the four DORA measures, a page of its own
#   manifest.json      the project, the Jira key, when, the files, and the pieces that failed
# and public/projets/index.json lists every project folder, for the pages to find them. The script
# copies the pages (viz/) too: projet.html lists the folder and shows it on that project's page, with
# the whole report if there is one.
#
# The pieces are independent: one that fails is reported and the others are kept; the script then
# ends with status 1.
#
# Optional variables:
#   REPORT_DAYS        GitLabProjectReport window (default: its own, 180)
#   JIRA_DAYS          JiraExtract window (default 90)
#   DORA_DAYS          DoraProject period (default 365)
#   DORA_TAG_PATTERN   release tags that count as deployments (default: DoraProject's, vYYYYMMDD)
#   JIRA_INSECURE      true: accept the self-signed certificate of Jira (JiraExtract, DoraProject)
#   PUBLIC_DIR         the site (default public)
#   AUDIT_CP           classpath of tools already built (skips the Maven build)
#
# Tokens come from the environment and are never printed. The output is client data: never commit
# it, and publish it only where access is limited to the project's members.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

# Les URLs des instances (GITLAB_URL, SONAR_URL, JIRA_URL, GOCD_URL) : dans l'environnement pour la
# CI, sinon dans audit-urls.sh du dépôt (fichier local, ignoré par git). Les tokens restent dans
# l'environnement.
[ -f audit-urls.sh ] && . ./audit-urls.sh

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

require_vars GITLAB_URL GITLAB_APP_TOKEN
[ -z "$jira" ] || require_vars JIRA_URL JIRA_TOKEN
build_tools

PUBLIC=${PUBLIC_DIR:-public}
OUT="$PUBLIC/projets/$path"
insecure=()
[ "${JIRA_INSECURE:-}" = true ] && insecure=(--insecure)
report_days=()
[ -n "${REPORT_DAYS:-}" ] && report_days=(--days "$REPORT_DAYS")
tags=()
[ -n "${DORA_TAG_PATTERN:-}" ] && tags=(--release-tag-pattern "$DORA_TAG_PATTERN")
jira_args=()
[ -n "$jira" ] && jira_args=(--jira "$jira" "${insecure[@]+"${insecure[@]}"}")

rm -rf "$OUT"
mkdir -p "$OUT"
failed=()

step "GitLabProjectReport: $path"
tool projectreport.GitLabProjectReport --path "$path" --color never \
  "${report_days[@]+"${report_days[@]}"}" >"$OUT/rapport.txt" || failed+=(GitLabProjectReport)

if [ -n "$jira" ]; then
  step "JiraExtract: $jira"
  tool jiraextract.JiraExtract --project "$jira" --days "${JIRA_DAYS:-90}" --out-dir "$OUT" --no-raw \
    "${insecure[@]+"${insecure[@]}"}" || failed+=(JiraExtract)
fi

step "DoraProject: $path"
tool doraproject.DoraProject --gitlab-project "$path" --days "${DORA_DAYS:-365}" --out-dir "$OUT/dora" \
  "${jira_args[@]+"${jira_args[@]}"}" "${tags[@]+"${tags[@]}"}" || failed+=(DoraProject)

files=""
sep=""
for f in "$OUT"/*.csv; do
  [ -f "$f" ] || continue
  files="$files$sep$(json_string "$(basename "$f")")"
  sep=", "
done
extras=""
sep=""
for f in rapport.txt dora/dora.html; do
  [ -s "$OUT/$f" ] || continue
  extras="$extras$sep$(json_string "$f")"
  sep=", "
done
failed_json=""
sep=""
for t in "${failed[@]+"${failed[@]}"}"; do
  failed_json="$failed_json$sep$(json_string "$t")"
  sep=", "
done
cat >"$OUT/manifest.json" <<EOF
{
  "project": $(json_string "$path"),
  "jira": $(json_string "$jira"),
  "generated": $(json_string "$(date -u +%Y-%m-%dT%H:%M:%SZ)"),
  "pipeline": $(json_string "${CI_PIPELINE_URL:-}"),
  "files": [$files],
  "extras": [$extras],
  "failed": [$failed_json]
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
cp -R viz/. "$PUBLIC/"

cat "$OUT/manifest.json"
if [ ${#failed[@]} -gt 0 ]; then
  echo "PROJECT INCOMPLETE: $OUT (failed: ${failed[*]})" >&2
  exit 1
fi
echo "PROJECT READY: $OUT"
