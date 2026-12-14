#!/usr/bin/env bash
# The script of the `pages` job (ci/audit-pages.yml): restores the site Pages serves, then adds this
# run to it, so that the deployment at the end of the job keeps what was there.
#
#   PAGES_RUN=full     the whole report (ci/build-pages.sh), then each project of the list
#                      AUDIT_PROJECTS, if set (ci/build-listed-projects.sh); the other project
#                      folders are kept
#   PAGES_RUN=project  one project only (ci/build-project.sh "$AUDIT_PROJECT"); the
#                      rest of the site is kept as it was
#
# The rules of the job set PAGES_RUN; without it, AUDIT_PROJECT decides (a local run).
# What a run does when there is no site to restore, or none can be read: ci/audit-pages.yml.
set -euo pipefail
cd "$(dirname "$0")/.."

run=${PAGES_RUN:-}
[ -n "$run" ] || { [ -n "${AUDIT_PROJECT:-}" ] && run=project || run=full; }

if [ "$run" = project ] && [ -z "${AUDIT_PROJECT:-}" ]; then
  echo "PAGES_RUN=project needs AUDIT_PROJECT (the GitLab path of the project to analyse)." >&2
  exit 2
fi
# Checked before the whole report, which takes hours.
if [ "$run" = full ] && [ -n "${AUDIT_PROJECTS:-}" ] && [ ! -f "$AUDIT_PROJECTS" ]; then
  echo "AUDIT_PROJECTS must be a file (a CI/CD variable of type File)." >&2
  exit 2
fi

# Built once, for the restore and the run.
# shellcheck source=ci/tools.sh
. ci/tools.sh
build_tools
export AUDIT_CP

restored=0
ci/restore-pages.sh || restored=$?
case "$restored" in
0 | 3 | 4) ;;
*)
  echo "Published site not restored (status $restored): publishing now would drop what it holds." >&2
  exit 1
  ;;
esac

case "$run" in
full)
  [ "$restored" != 4 ] || echo "WARNING: the published copy is gone: earlier project folders are not kept." >&2
  ci/build-pages.sh
  if [ -n "${AUDIT_PROJECTS:-}" ]; then ci/build-listed-projects.sh "$AUDIT_PROJECTS"; fi
  ;;
project)
  if [ "$restored" = 4 ]; then
    echo "The published copy is gone: run the whole report first (a pipeline without AUDIT_PROJECT)." >&2
    exit 1
  fi
  exec ci/build-project.sh "$AUDIT_PROJECT"
  ;;
*)
  echo "PAGES_RUN must be full or project, not: $run" >&2
  exit 2
  ;;
esac
