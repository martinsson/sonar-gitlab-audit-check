#!/usr/bin/env bash
# Puts the site GitLab Pages currently serves back into the site folder, before a run adds to it.
# GitLab Pages replaces the whole site at each deployment: without this, a run that analyses one
# project would publish that project alone, and the weekly report would drop every project folder.
#
# The site is the artifact of the latest successful `pages` job on the default branch. LastPagesJob
# finds that job in the list of jobs, whatever ran since: GitLab's "artifacts of a ref" endpoint only
# looks in the latest successful pipeline, which after a merge holds no `pages` job. The job token may
# not list jobs, so both reads use GITLAB_APP_TOKEN, which must see this project.
#
#   ci/restore-pages.sh
#
# Exit status: 0 restored; 3 no `pages` job ever succeeded, so no site to restore; 1 the jobs could not
# be read, or that job's artifact could not be downloaded or extracted. The caller decides what each
# means for its run (ci/pages.sh).
#
# Variables: GITLAB_URL (the instance running this pipeline) GITLAB_APP_TOKEN; CI_PROJECT_PATH
# CI_DEFAULT_BRANCH (set by GitLab CI); PUBLIC_DIR, the site (default public); PAGES_JOB, the job
# whose artifact holds it (default pages). The token is never printed.
set -euo pipefail
cd "$(dirname "$0")/.."

# shellcheck source=ci/tools.sh
. ci/tools.sh

require_vars GITLAB_URL GITLAB_APP_TOKEN CI_PROJECT_PATH CI_DEFAULT_BRANCH
PUBLIC=${PUBLIC_DIR:-public}
job=${PAGES_JOB:-pages}
build_tools

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

step "Restore the published site: job $job, branch $CI_DEFAULT_BRANCH"
found=0
id=$(tool pagesjob.LastPagesJob --project "$CI_PROJECT_PATH" --branch "$CI_DEFAULT_BRANCH" --job "$job") ||
  found=$?
case "$found" in
0) ;;
3)
  echo "No successful job $job on $CI_DEFAULT_BRANCH yet: nothing to restore."
  exit 3
  ;;
*) exit 1 ;;
esac
url="${GITLAB_URL%/}/api/v4/projects/$(url_encode "$CI_PROJECT_PATH")/jobs/${id//$'\r'/}/artifacts"

# The header comes from a file descriptor, so the token is in no command line (ps) and no log. A
# redirect (object storage) is followed without it: curl would send it to the other host.
answer=$(curl -sS -o "$tmp/site.zip" -w '%{http_code} %{redirect_url}' \
  -H @<(printf 'PRIVATE-TOKEN: %s\n' "$GITLAB_APP_TOKEN") "$url") || {
  echo "Download failed: $url" >&2
  exit 1
}
status=${answer%% *}
case "$status" in
30[1278])
  status=$(curl -sS -L -o "$tmp/site.zip" -w '%{http_code}' "${answer#* }") || status=000
  ;;
esac
if [ "$status" != 200 ]; then
  echo "Download refused (HTTP $status; artifacts expired?): $url" >&2
  exit 1
fi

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
