#!/usr/bin/env bash
# The analysis of one project, in its own folder: public/projets/<gitlab path>/. Analysing another
# project, or rebuilding the whole report (ci/build-pages.sh), never touches it; analysing the same
# project again replaces it.
#
#   GITLAB_URL=... GITLAB_APP_TOKEN=... ci/build-project.sh group/sub/project
#
# Only the GitLab path is given. The project's Jira keys and GoCD pipelines come from the project
# mapping, maintained by hand: $AUDIT_MAPPING, else mapping-projets.csv at the repository root, with
# the columns gitlab, sonar, jira, gocd (one value per cell, several lines for several values; sonar
# is not read yet), and optionally deploiement, a value of DoraProject --deploy-mapping (empty:
# auto). Reading Jira and GoCD also needs JIRA_URL / JIRA_TOKEN and GOCD_URL / GOCD_TOKEN. Without a
# mapping, or for a project it does not list, the analysis uses GitLab alone.
#   (on Windows, from Git Bash)
#   python3 -m http.server -d public   # then http://localhost:8000/projet.html
#
# The folder is the project's dossier (the recipe of the rapport-projet-gitlab skill), each piece
# from one tool:
#   rapport.txt        GitLabProjectReport: cadence, contributors, merge requests, findings
#   jira-*.csv         JiraExtract --project <keys>: tickets, status changes, versions
#   dora/dora.html     DoraProject: the four DORA measures, a page of its own
#   manifest.json      the project, the Jira keys, when, the files, and the pieces that failed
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
#   AUDIT_MAPPING      the project mapping (a CI/CD variable of type File)
#   PUBLIC_DIR         the site (default public)
#   AUDIT_CP           classpath of tools already built (skips the Maven build)
#
# Tokens come from the environment and are never printed. The output is client data: never commit
# it, and publish it only where access is limited to the project's members.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

if [ $# -ne 1 ]; then
  echo "Usage: ci/build-project.sh <gitlab path>" >&2
  exit 2
fi
path=${1#/}
path=${path%/}
case "/$path/" in
*/../* | */./* | *//*)
  echo "Not a GitLab path: $1 (group/sub/project expected)." >&2
  exit 2
  ;;
esac

require_vars GITLAB_URL GITLAB_APP_TOKEN
mapping=${AUDIT_MAPPING:-mapping-projets.csv}
if [ -n "${AUDIT_MAPPING:-}" ] && [ ! -f "$AUDIT_MAPPING" ]; then
  echo "AUDIT_MAPPING must be a file (a CI/CD variable of type File)." >&2
  exit 2
fi
build_tools

jira=""
gocd=""
deploy=""
if [ -f "$mapping" ]; then
  step "Mapping: $path"
  resources=$(tool projectmapping.ProjectResources --mapping "$mapping" --gitlab-project "$path")
  while IFS='=' read -r name value; do
    case "$name" in
    jira) jira=$value ;;
    gocd) gocd=$value ;;
    deploiement) deploy=$value ;;
    esac
  done <<<"${resources//$'\r'/}"
else
  echo "No project mapping ($mapping): GitLab only." >&2
fi

PUBLIC=${PUBLIC_DIR:-public}
OUT="$PUBLIC/projets/$path"
insecure=()
[ "${JIRA_INSECURE:-}" = true ] && insecure=(--insecure)
report_days=()
[ -n "${REPORT_DAYS:-}" ] && report_days=(--days "$REPORT_DAYS")
tags=()
[ -n "${DORA_TAG_PATTERN:-}" ] && tags=(--release-tag-pattern "$DORA_TAG_PATTERN")
rm -rf "$OUT"
mkdir -p "$OUT"
failed=()

# Listed in the mapping without access to its instance: reported as failed, the rest still runs.
read_jira=""
dora_args=()
[ -n "$deploy" ] && dora_args+=(--deploy-mapping "$deploy")
if [ -n "$jira" ]; then
  if [ -n "${JIRA_URL:-}" ] && [ -n "${JIRA_TOKEN:-}" ]; then
    read_jira=true
    dora_args+=(--jira "$jira" "${insecure[@]+"${insecure[@]}"}")
  else
    echo "Jira not read: JIRA_URL / JIRA_TOKEN missing (project(s) $jira)." >&2
    failed+=(Jira)
  fi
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

if [ -n "$read_jira" ]; then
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
  "jira": $(json_string "$jira"),
  "gocd": $(json_string "$gocd"),
  "generated": $(json_string "$(date -u +%Y-%m-%dT%H:%M:%SZ)"),
  "pipeline": $(json_string "${CI_PIPELINE_URL:-}"),
  "tool_commit": $(json_string "${CI_COMMIT_SHA:-}"),
  "options": {
    "report_days": $(json_string "${REPORT_DAYS:-}"),
    "jira_days": $(json_string "${JIRA_DAYS:-}"),
    "dora_days": $(json_string "${DORA_DAYS:-}"),
    "dora_tag_pattern": $(json_string "${DORA_TAG_PATTERN:-}"),
    "deploy_mapping": $(json_string "$deploy")
  },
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
