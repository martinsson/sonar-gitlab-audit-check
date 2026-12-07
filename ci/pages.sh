#!/usr/bin/env bash
# The script of the `pages` job (ci/audit-pages.yml): restores the site Pages serves, then adds this
# run to it, so that the deployment at the end of the job keeps what was there.
#
#   PAGES_RUN=full     the whole report (ci/build-pages.sh); the project folders are kept
#   PAGES_RUN=project  one project only (ci/build-project.sh "$AUDIT_PROJECT" "$AUDIT_JIRA"); the
#                      rest of the site is kept as it was
#
# The rules of the job set PAGES_RUN; without it, AUDIT_PROJECT decides (a local run).
# A full run whose restore fails goes on without the project folders (the report matters more);
# a one-project run whose restore fails stops: publishing would replace the whole report with one
# project. With no site to restore (status 3), it publishes that project alone.
set -euo pipefail
cd "$(dirname "$0")/.."

run=${PAGES_RUN:-}
[ -n "$run" ] || { [ -n "${AUDIT_PROJECT:-}" ] && run=project || run=full; }

if [ "$run" = project ] && [ -z "${AUDIT_PROJECT:-}" ]; then
  echo "PAGES_RUN=project needs AUDIT_PROJECT (the GitLab path of the project to analyse)." >&2
  exit 2
fi

# Built once, for the restore and the run.
# shellcheck source=ci/tools.sh
. ci/tools.sh
build_tools
export AUDIT_CP

restored=0
ci/restore-pages.sh || restored=$?

case "$run" in
full)
  [ "$restored" = 0 ] || echo "WARNING: site not restored (status $restored): earlier project folders are not kept." >&2
  exec ci/build-pages.sh
  ;;
project)
  if [ "$restored" != 0 ] && [ "$restored" != 3 ]; then
    echo "Published site not restored (status $restored): publishing now would drop what it holds." >&2
    exit 1
  fi
  args=("$AUDIT_PROJECT")
  [ -n "${AUDIT_JIRA:-}" ] && args+=("$AUDIT_JIRA")
  exec ci/build-project.sh "${args[@]}"
  ;;
*)
  echo "PAGES_RUN must be full or project, not: $run" >&2
  exit 2
  ;;
esac
