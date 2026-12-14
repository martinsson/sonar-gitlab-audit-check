#!/usr/bin/env bash
# What the ci/ scripts share. Sourced from the repository root, it only
# defines functions: `build_tools` builds the tools once with the Maven wrapper (TOOLS.md, "Running
# without JBang") unless AUDIT_CP is already the classpath of tools built, and `tool` runs one.

# The URLs of the instances may be kept in instances.env, one NAME=value per line (not tracked; see
# instances.env.example). A variable already set wins. As runtime.InstancesFile does for the tools.
load_instances() {
  local line name value current
  [ -f instances.env ] || return 0
  while IFS= read -r line || [ -n "$line" ]; do
    line=${line//$'\r'/}
    name=${line%%=*}
    name=${name#"${name%%[![:space:]]*}"}
    name=${name%"${name##*[![:space:]]}"}
    [[ $name =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    case "$name" in
    *_URL) ;;
    *) continue ;;
    esac
    value=${line#*=}
    value=${value#"${value%%[![:space:]]*}"}
    value=${value%"${value##*[![:space:]]}"}
    current=${!name:-}
    if [ -z "${current//[[:space:]]/}" ] && [ -n "$value" ]; then export "$name=$value"; fi
  done <instances.env
}

# Fails with the list of the variables in "$@" that are empty or unset, once instances.env is read.
require_vars() {
  local missing="" v
  load_instances
  for v in "$@"; do
    [ -n "${!v:-}" ] || missing="$missing $v"
  done
  if [ -n "$missing" ]; then
    echo "Missing variable(s):$missing (CI/CD variables, masked for the tokens; URLs may go in instances.env)." >&2
    exit 2
  fi
}

step() { printf '\n=== %s\n' "$1"; }

# A GitLab path as the scripts name its folder: without a leading or trailing slash.
gitlab_path() {
  local path=${1#/}
  printf '%s' "${path%/}"
}

build_tools() {
  if [ -z "${AUDIT_CP:-}" ]; then
    step "Build"
    ./mvnw -q -B compile dependency:copy-dependencies -DoutputDirectory=target/libs -DincludeScope=runtime \
      -Dspotless.check.skip=true -Dcheckstyle.skip=true
    AUDIT_CP="target/classes:target/libs/*"
  fi
  # shellcheck source=.mvn/use-jdk.sh
  JDK_ROOT=$PWD . .mvn/use-jdk.sh
  JAVA=java
  if [ -n "${JAVA_HOME:-}" ]; then JAVA="$JAVA_HOME/bin/java"; fi
}

tool() {
  local main=$1
  shift
  "$JAVA" -cp "$AUDIT_CP" "ch.ge.edg.sonar.gitlab.audit.cli.$main" "$@"
}

# Extra options are recorded with a run, and printed: never with what looks like a credential.
without_secrets() {
  case "$1" in
  *token* | *password* | *glpat-*) printf '(masked)' ;;
  *) printf '%s' "$1" ;;
  esac
}

# On one line: a tab or a line break in a value (a CI variable) would make the JSON invalid.
json_string() { printf '"%s"' "$(printf '%s' "$1" | tr '\n\r\t' '   ' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"; }

# Percent-encodes one URL component (a path segment, a query value): everything but A-Z a-z 0-9 - _ . ~
url_encode() {
  local s=$1 out="" c i
  local LC_ALL=C
  for ((i = 0; i < ${#s}; i++)); do
    c=${s:i:1}
    case "$c" in
    [A-Za-z0-9._~-]) out+=$c ;;
    *) out+=$(printf '%%%02X' "'$c") ;;
    esac
  done
  printf '%s' "$out"
}
