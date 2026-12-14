#!/usr/bin/env bash
# Analyses each project of a list, one after the other, as a one-project run does
# (ci/build-project.sh): the weekly run (ci/pages.sh, PAGES_RUN=full) calls it after the whole report,
# with the CI/CD variable AUDIT_PROJECTS, of type File.
#
#   ci/build-listed-projects.sh <list>
#
# The list: one GitLab path per line (group/sub/project), as in the gitlab column of the project
# mapping; what follows a # is a comment, blank lines are skipped, a path listed twice runs once.
# The project names are client data: the list is never committed.
#
# What the mapping gives a project (Jira keys, GoCD pipelines) is read as for a one-project run; a
# project the mapping does not list, or lists without them, is analysed without Jira or GoCD: its
# DORA page then reads the deploys from release tags, or else from the merges into the default
# branch, and says which. A
# project whose analysis is incomplete or fails does not stop the others, nor the publication of the
# site: this script ends with status 0 once the list is read, and prints what did not go through.
#
# Variables: those of ci/build-project.sh; BUILD_PROJECT replaces that script (the tests).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ $# -ne 1 ]; then
  echo "Usage: ci/build-listed-projects.sh <list of GitLab paths>" >&2
  exit 2
fi
[ -f "$1" ] || {
  echo "Not a file: $1 (AUDIT_PROJECTS must be a CI/CD variable of type File)." >&2
  exit 2
}

paths=()
while IFS= read -r line || [ -n "$line" ]; do
  line=${line//$'\r'/}
  line=${line%%#*}
  line=${line#"${line%%[![:space:]]*}"}
  line=${line%"${line##*[![:space:]]}"}
  [ -n "$line" ] || continue
  seen=""
  for p in "${paths[@]+"${paths[@]}"}"; do [ "$p" != "$line" ] || seen=1; done
  [ -n "$seen" ] || paths+=("$line")
done <"$1"

printf '\n=== Listed projects: %d\n' "${#paths[@]}"
incomplete=()
failed=()
for path in "${paths[@]+"${paths[@]}"}"; do
  status=0
  bash "${BUILD_PROJECT:-ci/build-project.sh}" "$path" || status=$?
  case "$status" in
  0) ;;
  1) incomplete+=("$path") ;;
  *) failed+=("$path") ;;
  esac
done

if [ ${#incomplete[@]} -gt 0 ]; then
  echo "LISTED PROJECTS INCOMPLETE (a piece failed, the folder is published): ${incomplete[*]}" >&2
fi
if [ ${#failed[@]} -gt 0 ]; then
  echo "LISTED PROJECTS NOT ANALYSED: ${failed[*]}" >&2
fi
echo "LISTED PROJECTS DONE: $((${#paths[@]} - ${#failed[@]})) of ${#paths[@]}"
