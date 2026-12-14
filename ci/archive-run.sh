#!/usr/bin/env bash
# Keeps the data of the run the `pages` job just published: the site only ever holds the latest one.
# The CI job `archive` (ci/audit-pages.yml) runs it on the artifact of `pages`; it can be retried
# alone, without running the audit again.
#
#   PAGES_RUN=full     keeps data/ of the site, as a run of kind audit-report, and each project folder
#                      this pipeline wrote, as for a project run; folders restored from earlier runs
#                      are not kept again
#   PAGES_RUN=project  keeps projets/<AUDIT_PROJECT>/, as a run of a kind of that project:
#                      audit-project.group.app for group/app
#
# A run is identified by the date its manifest gives and by the pipeline. What is kept has the layout
# of the site, so that reading a run back is unpacking it. A folder that cannot be kept does not stop
# the others; the script then ends with status 1.
#
# Where runs are kept is behind one function, which the store file defines (RUN_STORE, default
# ci/run-store-packages.sh):
#   store_save <kind> <id> <dir>   keeps the content of <dir> as run <id> of <kind>; fails if it
#                                  could not, and says why: it runs under ||, where set -e stops
#                                  nothing
#
# Variables: PAGES_RUN, AUDIT_PROJECT (with PAGES_RUN=project), CI_PIPELINE_ID, CI_PIPELINE_URL (which
# project folders a full run wrote), PUBLIC_DIR (the site, default public), RUN_STORE, and those of
# the store.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

require_vars PAGES_RUN CI_PIPELINE_ID
PUBLIC=${PUBLIC_DIR:-public}

# The value of a one-line string field of a manifest, as ci/tools.sh's json_string writes it.
manifest_field() {
  sed -n "s/.*\"$2\": *\"\\([^\"]*\\)\".*/\\1/p" "$1" | head -n 1
}

# Keeps <folder> of the site as one run: data/ is the whole report (audit-report), projets/<path>/
# a project, with one kind per project so that its history is listed on its own.
archive_folder() {
  local folder=$1 kind manifest date tmp status=0
  case "$folder" in
  data) kind=audit-report ;;
  *)
    kind=${folder#projets/}
    kind=audit-project.${kind//\//.}
    ;;
  esac
  manifest="$PUBLIC/$folder/manifest.json"
  [ -f "$manifest" ] || {
    echo "Nothing to archive: no $manifest." >&2
    return 1
  }
  date=$(manifest_field "$manifest" generated | tr -d ':-')
  [ -n "$date" ] || {
    echo "No \"generated\" date in $manifest: the run cannot be named." >&2
    return 1
  }
  tmp=$(mktemp -d)
  mkdir -p "$tmp/run/$folder"
  cp -R "$PUBLIC/$folder/." "$tmp/run/$folder/"
  step "Archive: $kind $date-$CI_PIPELINE_ID"
  store_save "$kind" "$date-$CI_PIPELINE_ID" "$tmp/run" || status=$?
  rm -rf "$tmp"
  return "$status"
}

# shellcheck source=ci/run-store-packages.sh
. "${RUN_STORE:-ci/run-store-packages.sh}"

case "$PAGES_RUN" in
full)
  failed=0
  archive_folder data || failed=1
  if [ -n "${CI_PIPELINE_URL:-}" ] && [ -d "$PUBLIC/projets" ]; then
    while IFS= read -r manifest; do
      [ "$(manifest_field "$manifest" pipeline)" = "$CI_PIPELINE_URL" ] || continue
      folder=${manifest#"$PUBLIC/"}
      folder=${folder%/manifest.json}
      archive_folder "$folder" || failed=1
    done < <(find "$PUBLIC/projets" -name manifest.json | LC_ALL=C sort)
  fi
  exit "$failed"
  ;;
project)
  require_vars AUDIT_PROJECT
  archive_folder "projets/$(gitlab_path "$AUDIT_PROJECT")"
  ;;
*)
  echo "PAGES_RUN must be full or project, not: $PAGES_RUN" >&2
  exit 2
  ;;
esac
