#!/usr/bin/env bash
# The analysis of one project, in its own folder: public/projets/<gitlab path>/. Analysing another
# project, or rebuilding the whole report (ci/build-pages.sh), never touches it; analysing the same
# project again replaces it.
#
#   GITLAB_URL=... GITLAB_APP_TOKEN=... ci/build-project.sh group/sub/project
#   JIRA_URL=... JIRA_TOKEN=... ci/build-project.sh group/sub/project ABC     # with Jira project ABC
#   GOCD_URL=... GOCD_TOKEN=... ci/build-project.sh group/sub/project "" app-prod   # with its pipeline
#   (on Windows, from Git Bash)
#   python3 -m http.server -d public   # then http://localhost:8000/projet.html
#
# The GitLab path is all a project needs. ProjectKeys finds the rest and keeps it in the mapping,
# appariement.csv: the Sonar key (already there, else in the CSVs of the global inventory, else read
# in the repository's CI or pom), and the Jira project and GoCD production pipeline(s), which are
# given once and read back on the next runs. A key given again replaces the one kept. The mapping and
# the global CSVs are in $PUBLIC_DIR/data, or in ./audit when only the manual run was done.
#
# The folder is the project's dossier (the recipe of the rapport-projet-gitlab skill), each piece
# from one tool:
#   rapport.txt        GitLabProjectReport: cadence, contributors, merge requests, findings
#   jira-*.csv         JiraExtract --project <key>: tickets, status changes, versions (with a key)
#   dora/dora.html     DoraProject: the four DORA measures, a page of its own
#   manifest.json      the project, its keys, when, the files, and the pieces that failed
# and public/projets/index.json lists every project folder, for the pages to find them. projet.html
# shows the folder on that project's page, on top of the whole report.
#
# The pieces are independent: one that fails is reported and the others are kept; the script then
# ends with status 1.
#
# Optional variables:
#   REPORT_DAYS        GitLabProjectReport window (default: its own, 180)
#   JIRA_DAYS          JiraExtract window (default 90)
#   DORA_DAYS          DoraProject period (default 365)
#   DORA_TAG_PATTERN   release tags that count as deployments (default: DoraProject's, vYYYYMMDD)
#   AUDIT_DATA         the folder of appariement.csv and the global inventory CSVs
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

if [ $# -lt 1 ] || [ $# -gt 3 ]; then
  echo "Usage: ci/build-project.sh <gitlab path> [jira project key] [gocd pipeline(s)]" >&2
  exit 2
fi
path=${1#/}
path=${path%/}
jira=${2:-}
gocd=${3:-}
case "/$path/" in
*/../* | */./* | *//*)
  echo "Not a GitLab path: $1 (group/sub/project expected)." >&2
  exit 2
  ;;
esac

require_vars GITLAB_URL GITLAB_APP_TOKEN
[ -z "$jira" ] || require_vars JIRA_URL JIRA_TOKEN
[ -z "$gocd" ] || require_vars GOCD_URL GOCD_TOKEN
build_tools

PUBLIC=${PUBLIC_DIR:-public}
OUT="$PUBLIC/projets/$path"
insecure=()
[ "${JIRA_INSECURE:-}" = true ] && insecure=(--insecure)
report_days=()
[ -n "${REPORT_DAYS:-}" ] && report_days=(--days "$REPORT_DAYS")
tags=()
[ -n "${DORA_TAG_PATTERN:-}" ] && tags=(--release-tag-pattern "$DORA_TAG_PATTERN")
data=${AUDIT_DATA:-}
if [ -z "$data" ]; then
  data="$PUBLIC/data"
  if [ ! -f "$data/manifest.json" ] && [ -d audit ]; then data=audit; fi
fi

rm -rf "$OUT"
mkdir -p "$OUT"
failed=()

step "ProjectKeys: $path"
given=()
[ -z "$jira" ] || given+=(--jira "$jira")
[ -z "$gocd" ] || given+=(--gocd-pipeline "$gocd")
keys=$(tool projectkeys.ProjectKeys --gitlab-project "$path" --appariement "$data/appariement.csv" \
  "${given[@]+"${given[@]}"}") || failed+=(ProjectKeys)
sonar=""
while IFS='=' read -r name value; do
  [ -n "$value" ] || continue
  case "$name" in
  sonar) sonar=$value ;;
  jira) jira=$value ;;
  gocd) gocd=$value ;;
  esac
done <<<"${keys//$'\r'/}"

# A key kept from an earlier run may come without the access to its instance: the piece that needs
# it is reported, and the DORA measures are computed without it.
dora_args=()
if [ -n "$jira" ] && [ -n "${JIRA_URL:-}" ] && [ -n "${JIRA_TOKEN:-}" ]; then
  dora_args+=(--jira "$jira" "${insecure[@]+"${insecure[@]}"}")
fi
if [ -n "$gocd" ]; then
  if [ -n "${GOCD_URL:-}" ] && [ -n "${GOCD_TOKEN:-}" ]; then
    dora_args+=(--gocd-pipeline "$gocd")
  else
    echo "GoCD not read: GOCD_URL / GOCD_TOKEN missing (pipeline(s) $gocd)." >&2
    failed+=(GoCD)
  fi
fi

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
  "${dora_args[@]+"${dora_args[@]}"}" "${tags[@]+"${tags[@]}"}" || failed+=(DoraProject)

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
  "sonar": $(json_string "$sonar"),
  "jira": $(json_string "$jira"),
  "gocd": $(json_string "$gocd"),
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
