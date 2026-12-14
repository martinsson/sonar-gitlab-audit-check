#!/usr/bin/env bash
# Builds the weekly report for GitLab Pages: runs the usual chain (SonarAuditCheck, GitlabActivityAudit
# --deep, CrossAudit, Vues), with no LLM involved, and writes a static site: the viz/ pages, the CSVs
# in data/, and data/manifest.json, which the pages read when they open.
#
# The CI job `pages` (ci/audit-pages.yml) runs it; it runs the same way locally:
#   SONAR_URL=... SONAR_TOKEN=... GITLAB_URL=... GITLAB_APP_TOKEN=... ci/build-pages.sh
#   python3 -m http.server -d public   # then http://localhost:8000 (file:// cannot fetch the CSVs)
#
# In GitLab CI, CI_PROJECT_URL and CI_DEFAULT_BRANCH give the pages the link that analyses one
# project (data/manifest.json, analysis_pipeline_url).
#
# Optional variables:
#   AUDIT_SINCE        activity window in days (--since, default 90)
#   AUDIT_TOP          deep-pass budget (--top, default 200)
#   AUDIT_EXCLUSIONS   the exclusions list, read on both sides: a CI/CD variable of type File, or
#                      of type Variable holding the list itself. Unset: the tools read
#                      exclusions.txt, if there is one.
#   AUDIT_SONAR_ARGS, AUDIT_GITLAB_ARGS  more options for either tool, split on spaces
#   AUDIT_CP           classpath of tools already built (skips the Maven build)
#   AUDIT_WORK         working directory (default target/pages-audit)
#   PUBLIC_DIR         the site (default public)
#
# Tokens come from the environment and are never printed. The output is client data: publish it
# only inside the client's organisation, and never commit it.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

# Les URLs des instances (GITLAB_URL, SONAR_URL, JIRA_URL, GOCD_URL) : dans l'environnement pour la
# CI, sinon dans audit-urls.sh du dépôt (fichier local, ignoré par git). Les tokens restent dans
# l'environnement.
# shellcheck source=/dev/null
[ -f audit-urls.sh ] && . ./audit-urls.sh

WORK=${AUDIT_WORK:-target/pages-audit}
PUBLIC=${PUBLIC_DIR:-public}

require_vars SONAR_URL SONAR_TOKEN GITLAB_URL GITLAB_APP_TOKEN
build_tools

# The site is rebuilt, except projets/: the analyses of one project (ci/build-project.sh) stay.
rm -rf "$WORK"
mkdir -p "$PUBLIC"
find "$PUBLIC" -mindepth 1 -maxdepth 1 ! -name projets -exec rm -rf {} +
mkdir -p "$WORK" "$PUBLIC/data"

exclusions=()
exclusions_file=exclusions.txt # the tools' own default
if [ -n "${AUDIT_EXCLUSIONS:-}" ]; then
  exclusions_file=$AUDIT_EXCLUSIONS
  # A File variable is a path to an existing file. Anything else is the list itself (type Variable),
  # except one line starting with /: a path that is missing, which must not become a one-entry list.
  if [ ! -f "$exclusions_file" ]; then
    case "$AUDIT_EXCLUSIONS" in
    /*$'\n'* | [!/]*) ;;
    *)
      echo "AUDIT_EXCLUSIONS: no such file: $AUDIT_EXCLUSIONS" >&2
      exit 2
      ;;
    esac
    exclusions_file=$WORK/exclusions.txt
    printf '%s\n' "$AUDIT_EXCLUSIONS" >"$exclusions_file"
  fi
  exclusions=(--exclusions "$exclusions_file")
fi
# For the manifest; the tools print their own count. Same rule as Exclusions.load: cut at #, skip blanks.
exclusion_entries=0
if [ -f "$exclusions_file" ]; then
  exclusion_entries=$(sed 's/#.*//' "$exclusions_file" | grep -c '[^[:space:]]' || true)
fi

# Unquoted on purpose: extra options are split on spaces.
read -r -a sonar_args <<<"${AUDIT_SONAR_ARGS:-}"
read -r -a gitlab_args <<<"${AUDIT_GITLAB_ARGS:-}"
[ -n "${AUDIT_SINCE:-}" ] && gitlab_args+=(--since "$AUDIT_SINCE")
[ -n "${AUDIT_TOP:-}" ] && gitlab_args+=(--top "$AUDIT_TOP")

step "1. Sonar inventory"
tool sonaraudit.SonarAuditCheck --csv "$WORK/sonar-inventaire.csv" \
  "${exclusions[@]+"${exclusions[@]}"}" "${sonar_args[@]+"${sonar_args[@]}"}"

step "2. GitLab activity and practices"
tool activity.GitlabActivityAudit --deep --out-dir "$WORK" \
  "${exclusions[@]+"${exclusions[@]}"}" "${gitlab_args[@]+"${gitlab_args[@]}"}"

step "3. Crossing"
tool cross.CrossAudit --sonar "$WORK/sonar-inventaire.csv" --gitlab "$WORK/pratiques.csv" \
  --out "$WORK/croisement.csv"

step "4. Views"
tool vues.Vues --in "$WORK/croisement.csv"

step "Site: $PUBLIC"
cp -R viz/. "$PUBLIC/"

# The pages load `files` (recognised by their columns, as when dropped); `extras` are links only:
# the views have the same columns as croisement.csv and would replace it.
json_list() {
  local sep="" f out=""
  for f in "$@"; do
    [ -f "$WORK/$f" ] || continue
    cp "$WORK/$f" "$PUBLIC/data/$f"
    out="$out$sep\"$f\""
    sep=", "
  done
  printf '[%s]' "$out"
}

files=$(json_list sonar-inventaire.csv sonar-inventaire-historique.csv inventaire.csv pratiques.csv \
  croisement.csv sonar-gitlab.csv gitlab-actifs-sans-sonar.csv sonar-sans-gitlab.csv appariement.csv)
extras=$(json_list croisement-essentiel.csv croisement-derive.csv croisement-non-apparies.csv)
# The form that runs the analysis of one project (ci/audit-pages.yml, AUDIT_PROJECT): the pages add
# &var[AUDIT_PROJECT]=<path> to it (viz/links.js). Known only in GitLab CI.
analysis_pipeline=""
if [ -n "${CI_PROJECT_URL:-}" ] && [ -n "${CI_DEFAULT_BRANCH:-}" ]; then
  analysis_pipeline="${CI_PROJECT_URL%/}/-/pipelines/new?ref=$(url_encode "$CI_DEFAULT_BRANCH")"
fi
# What the measure depended on, so that two archived runs can be compared: the commit of the tools,
# the options (empty: that commit's default) and the exclusions list.
excluded=""
if [ -f "$exclusions_file" ]; then
  cp "$exclusions_file" "$PUBLIC/data/exclusions.txt"
  excluded=exclusions.txt
fi
cat >"$PUBLIC/data/manifest.json" <<EOF
{
  "generated": $(json_string "$(date -u +%Y-%m-%dT%H:%M:%SZ)"),
  "pipeline": $(json_string "${CI_PIPELINE_URL:-}"),
  "tool_commit": $(json_string "${CI_COMMIT_SHA:-}"),
  "options": {
    "since": $(json_string "${AUDIT_SINCE:-}"),
    "top": $(json_string "${AUDIT_TOP:-}"),
    "sonar_args": $(json_string "$(without_secrets "${AUDIT_SONAR_ARGS:-}")"),
    "gitlab_args": $(json_string "$(without_secrets "${AUDIT_GITLAB_ARGS:-}")")
  },
  "exclusions": $(json_string "$excluded"),
  "exclusion_entries": $exclusion_entries,
  "sonar_url": $(json_string "$SONAR_URL"),
  "gitlab_url": $(json_string "$GITLAB_URL"),
  "analysis_pipeline_url": $(json_string "$analysis_pipeline"),
  "files": $files,
  "extras": $extras
}
EOF
cat "$PUBLIC/data/manifest.json"
echo "SITE READY: $PUBLIC/index.html"
