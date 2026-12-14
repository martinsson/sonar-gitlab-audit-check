# shellcheck shell=bash
# The run store of ci/archive-run.sh: the generic package registry of the project that runs the
# pipeline (https://docs.gitlab.com/user/packages/generic_packages/). One package per kind of run,
# one version per run, one file run.tar.gz. Nothing expires; a package goes only if someone removes
# it or a cleanup rule is set on the project.
#
# This upload is the one exception to the audit's read-only rule (AGENTS.md): with the job token,
# into its own project. Another store replaces this file, with the same function (ci/archive-run.sh).
#
# Variables, set by GitLab CI: CI_API_V4_URL CI_PROJECT_ID CI_PROJECT_VISIBILITY CI_JOB_TOKEN. The
# token is never printed.

store_save() {
  local kind=$1 id=$2 dir=$3 archive size url status
  require_vars CI_API_V4_URL CI_PROJECT_ID CI_PROJECT_VISIBILITY CI_JOB_TOKEN
  # Client data, shared inside the organisation only: a public project would let it out.
  case "$CI_PROJECT_VISIBILITY" in
  private | internal) ;;
  *)
    echo "Not archived: this project is $CI_PROJECT_VISIBILITY, and a run is only kept in a private or internal one." >&2
    return 1
    ;;
  esac
  archive=$dir.tar.gz
  # Each step says when it fails: the caller runs this function under ||, where set -e stops nothing.
  tar -czf "$archive" -C "$dir" . || {
    echo "Not archived: the run could not be packed ($dir)." >&2
    return 1
  }
  size=$(wc -c <"$archive" | tr -d ' ')
  url="$CI_API_V4_URL/projects/$CI_PROJECT_ID/packages/generic/$kind/$id/run.tar.gz"
  # The header comes from standard input, so the token is in no command line (ps) and no log.
  status=$(printf 'JOB-TOKEN: %s\n' "$CI_JOB_TOKEN" |
    curl -sS -o /dev/null -w '%{http_code}' -H @- --upload-file "$archive" "$url") || {
    echo "Upload failed: $url" >&2
    return 1
  }
  case "$status" in
  200 | 201) ;;
  *)
    echo "Upload refused (HTTP $status, $size bytes): $url" >&2
    return 1
    ;;
  esac
  echo "Archived: package $kind, version $id, $size bytes."
}
