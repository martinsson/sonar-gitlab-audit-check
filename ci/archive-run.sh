#!/usr/bin/env bash
# Keeps the data of the run the `pages` job just published: the site only ever holds the latest one.
# The CI job `archive` (ci/audit-pages.yml) runs it on the artifact of `pages`; it can be retried
# alone, without running the audit again.
#
#   PAGES_RUN=full     keeps data/ of the site, as a run of kind audit-report
#   PAGES_RUN=project  keeps projets/<AUDIT_PROJECT>/, as a run of a kind of that project:
#                      audit-project.group.app for group/app
#
# A run is identified by the date its manifest gives and by the pipeline. What is kept has the layout
# of the site, so that reading a run back is unpacking it.
#
# Where runs are kept is behind one function, which the store file defines (RUN_STORE, default
# ci/run-store-packages.sh):
#   store_save <kind> <id> <dir>   keeps the content of <dir> as run <id> of <kind>; fails if it
#                                  could not
#
# Variables: PAGES_RUN, AUDIT_PROJECT (with PAGES_RUN=project), CI_PIPELINE_ID, PUBLIC_DIR (the site,
# default public), RUN_STORE, and those of the store.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

require_vars PAGES_RUN CI_PIPELINE_ID
PUBLIC=${PUBLIC_DIR:-public}

case "$PAGES_RUN" in
full)
  kind=audit-report
  folder=data
  ;;
project)
  require_vars AUDIT_PROJECT
  path=${AUDIT_PROJECT#/}
  path=${path%/}
  # One kind per project, so that its history is listed on its own.
  kind=audit-project.${path//\//.}
  folder=projets/$path
  ;;
*)
  echo "PAGES_RUN must be full or project, not: $PAGES_RUN" >&2
  exit 2
  ;;
esac

manifest="$PUBLIC/$folder/manifest.json"
[ -f "$manifest" ] || {
  echo "Nothing to archive: no $manifest." >&2
  exit 1
}
date=$(sed -n 's/.*"generated": *"\([^"]*\)".*/\1/p' "$manifest" | tr -d ':-')
[ -n "$date" ] || {
  echo "No \"generated\" date in $manifest: the run cannot be named." >&2
  exit 1
}

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/run/$folder"
cp -R "$PUBLIC/$folder/." "$tmp/run/$folder/"

step "Archive: $kind $date-$CI_PIPELINE_ID"
# shellcheck source=ci/run-store-packages.sh
. "${RUN_STORE:-ci/run-store-packages.sh}"
store_save "$kind" "$date-$CI_PIPELINE_ID" "$tmp/run"
