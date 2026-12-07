#!/usr/bin/env bash
# Puts the site GitLab Pages currently serves back into the site folder, before a run adds to it.
# GitLab Pages replaces the whole site at each deployment: without this, a run that analyses one
# project would publish that project alone, and the weekly report would drop every project folder.
#
# The site is the artifact of the latest successful `pages` job on the default branch, downloaded
# with the job's own token (the job token may read its own project's artifacts):
#   GET $CI_API_V4_URL/projects/$CI_PROJECT_ID/jobs/artifacts/<default branch>/download?job=pages
#   with the header JOB-TOKEN: $CI_JOB_TOKEN
#
#   ci/restore-pages.sh
#
# Exit status: 0 restored; 3 nothing to restore (no such artifact yet, or it expired); 1 the download
# or the extraction failed. The caller decides what each means for its run (ci/pages.sh).
#
# Variables: CI_API_V4_URL CI_PROJECT_ID CI_DEFAULT_BRANCH CI_JOB_TOKEN (set by GitLab CI);
# PUBLIC_DIR, the site (default public); PAGES_JOB, the job whose artifact holds it (default pages).
# The token is never printed.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

require_vars CI_API_V4_URL CI_PROJECT_ID CI_DEFAULT_BRANCH CI_JOB_TOKEN
PUBLIC=${PUBLIC_DIR:-public}
job=${PAGES_JOB:-pages}
url="${CI_API_V4_URL%/}/projects/$(url_encode "$CI_PROJECT_ID")/jobs/artifacts/$(url_encode "$CI_DEFAULT_BRANCH")/download?job=$(url_encode "$job")"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

step "Restore the published site: job $job, branch $CI_DEFAULT_BRANCH"
# The header comes from a file descriptor, so the token is in no command line (ps) and no log.
status=$(curl -sS -L -o "$tmp/site.zip" -w '%{http_code}' \
  -H @<(printf 'JOB-TOKEN: %s\n' "$CI_JOB_TOKEN") "$url") || {
  echo "Download failed: $url" >&2
  exit 1
}
case "$status" in
200) ;;
404)
  echo "No artifact of job $job on $CI_DEFAULT_BRANCH (none yet, or expired): nothing to restore."
  exit 3
  ;;
*)
  echo "Download refused (HTTP $status): $url" >&2
  exit 1
  ;;
esac

mkdir "$tmp/x"
if command -v unzip >/dev/null; then
  unzip -q "$tmp/site.zip" -d "$tmp/x"
else
  # The CI image is a JDK: `jar` reads zip files.
  (cd "$tmp/x" && jar xf "$tmp/site.zip")
fi
# The artifact holds the site under public/, whatever PUBLIC_DIR is here.
[ -d "$tmp/x/public" ] || {
  echo "The artifact has no public/ folder: not a site." >&2
  exit 1
}
mkdir -p "$PUBLIC"
cp -R "$tmp/x/public/." "$PUBLIC/"
echo "Restored: $(find "$PUBLIC" -type f | wc -l | tr -d ' ') file(s) in $PUBLIC"
