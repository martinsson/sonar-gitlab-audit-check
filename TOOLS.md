# Tool details

What the README leaves out: running without JBang, Windows, captures, tests,
and the tools used less often. Options are in each tool's `--help`.

## Running without JBang

Any JDK 25+ (the current LTS) and Maven. The code is a Maven project under `src/main/java`
(package `ch.ge.edg.sonar.gitlab.audit`); the `.java` files at the root are
only JBang entry points that point at it with `//SOURCES`. `JbangScriptsTest`
keeps it that way for every JBang script in the repository: at most 20 lines,
`//SOURCES` only under `src/main/java`, one `main` that calls the real one.
Older scripts that break the rule are listed in
`config/baseline/jbang-scripts.txt`, which may only shrink.

```bash
mvn -q package dependency:copy-dependencies -DoutputDirectory=target/libs
java -cp "target/classes:target/libs/*" ch.ge.edg.sonar.gitlab.audit.cli.sonaraudit.SonarAuditCheck \
    --url "$SONAR_URL" --token "$SONAR_TOKEN"
```

Every tool is in the `cli` package under the same name as its root script. On
Windows the classpath separator is `;`. The dependency versions are in
`pom.xml` and in the `//DEPS` lines of the root scripts: keep the two in sync.

## Windows

**CSVs open in Excel as they are.** The files meant for people
(`classement.csv`, the GitLab CSVs, `croisement.csv`) are semicolon-separated
with a UTF-8 BOM and CRLF, so a double-click or `start classement.csv` splits the
columns and keeps the accents. `--comma` writes the machine format instead. The
Sonar inventory is comma-separated by design; open it with Data → From
Text/CSV, origin UTF-8. The readers sniff the separator, so a file that went
through Excel and back still loads.

**The console.** The output is in French. The tools write in the console's code
page when talking to a terminal and in UTF-8 when redirected, and turn `—`, `≥`,
`→` into ASCII where the code page lacks them, so `chcp 65001` is not needed.
Colour is off in conhost unless the terminal announces itself; `--color
always|never` or `NO_COLOR` override it. The logic is in `runtime/Host.java` and
`runtime/Terminal.java`.

## Captures: `--dump-dir` and `--replay-dir`

`--dump-dir` writes every raw API response to disk, named after the request.
`--replay-dir` runs the whole audit from such a directory, with no URL and no
token:

```bash
jbang SonarAuditCheck.java --csv inventaire.csv --dump-dir ./captures
jbang SonarAuditCheck.java --replay-dir ./captures --csv rejoue.csv   # offline
```

Use it to diff responses between versions (unknown fields are ignored
silently, so drift never shows up as an error), to keep samples of the
unhealthy projects whose payloads break naive parsing, and to rank an instance
you cannot reach from a colleague's capture.

## Developing: the inner loop

Build with the Maven wrapper, `./mvnw`, never plain `mvn`: the machine's default JDK is often older
than the one the pom targets (25, see `maven.compiler.release`), and Maven then stops at "release
version 25 not supported". `./mvnw` and `./verify` both source `.mvn/use-jdk.sh`, which keeps
`JAVA_HOME` if it is new enough and otherwise looks for a JDK 25 (macOS `java_home`, SDKMAN,
`~/.jdks`, JBang, which downloads one on first use). With none it stops and says how to install one.
On Windows use Git Bash (`.\verify` does); `mvnw.cmd` does not select a JDK.

| What | Command | Time (warm) |
| --- | --- | --- |
| One test class | `./verify --test FooTest` | 3 to 5 s |
| One test method | `./verify --test FooTest#someMethod` | 3 to 5 s |
| Several | `./verify --test FooTest,BarTest` | a few s |
| All gates a push needs | `./verify` (`./verify --fix` formats first) | about 1 min |
| Docker tests, copy-paste | `./verify --full` | a few min |
| Mutants of what you changed | `./verify --mutants` | under a min for a small change |

`--test` is `./mvnw test -Dtest=... -Dsurefire.failIfNoSpecifiedTests=false` with Spotless,
Checkstyle, PMD, CPD and JaCoCo skipped. Error Prone and NullAway still run, as they are the
compiler. It is feedback while you work, not permission to push: the pre-push hook runs `./verify`.

## Notes on a batch of work

Decisions, compromises, behaviour changes, gate changes and reviewer disagreements are not written to
a file in the repository. The lead agent keeps them in its session memory or scratchpad and puts them
in the pull request (description, or a comment or attachment) when it opens it. Open questions that
outlive the PR go in `ARCHITECTURE.md` ("Open questions for the owner"). Details there.

## Agents

`AGENTS.md` holds the instructions for Claude Code and OpenCode, the skills are in `.claude/skills/`,
and every pull request gets two automatic reviews (`.github/workflows/revue.yml`). Details there.

## CI: every change lands on main through a green pipeline

Nobody pushes to `main`. A change goes on a branch, then a pull request (GitHub)
or a merge request (GitLab). It merges itself, without human review, once the
**`verify`** job is green: `./verify`, the same gates as the pre-push hook, in
about a minute; on GitHub, also once the automatic reviews pass (`AGENTS.md`). On Windows, `.\verify` in PowerShell or cmd runs `verify.cmd`,
which hands the bash script to Git Bash.

The pre-push hook runs `./verify` on the checked-out tree, so it refuses (and says why) unless that tree
is what you push: a rebase, merge, cherry-pick or revert in progress, tracked files with uncommitted
changes, or a pushed ref that is not `HEAD` all stop the push. Check out the branch, or push from a worktree of it.

Every night, and on demand (`gh workflow run verify`), **`verify-full`** runs
`./verify --full` on `main`: Docker integration tests and copy-paste
detection. It does not block anything. A red run is fixed by the next pull
request.

**Mutation testing (PIT) is not in CI**: it used up the CI budget. Run it
locally, beside your work: `./verify --mutants` mutates only the production
classes changed since `origin/main` (committed or not) and takes under a minute
for a small change. It never fails and blocks nothing; surviving mutants are in
`target/pit-reports/index.html`. The whole code base:
`./mvnw -Ppit test-compile pitest:mutationCoverage` (about 5 minutes, 99% killed today).

It cannot run on each merge: an auto-merge is made with the workflow token, and
GitHub starts no workflow for that token's events.

The ratchet compares with the target branch, so a `Ratchet-Override:` line in
one of the branch's commits still counts.

```bash
git switch -c my-change      # work, commit
git push -u origin my-change
gh pr create --fill          # auto-merge.yml sets it to merge when green
```

**GitHub.** `.github/workflows/verify.yml`, `revue.yml` and `auto-merge.yml`. The `main`
ruleset requires a pull request (no approval) and the `verify` check, plus the two review checks
(`AGENTS.md`). It also refuses force pushes and deletion, with no bypass. The
repository allows auto-merge and deletes merged branches. Pull requests from
forks run the checks but never merge themselves: on a public repository, that
would let anyone land code that merely passes the tests.

**SonarCloud.** `.github/workflows/sonar.yml` analyses the Java (with the JaCoCo coverage) and the
`viz/` JavaScript on every pull request and on `main`. It is informational: not a required check,
and the build never waits for the quality gate. Its settings (organization, project key, sources,
exclusions) are the `sonar.*` properties of `pom.xml`. Without the `SONAR_TOKEN` repository secret
(pull requests from forks, or before the project is set up on sonarcloud.io) the job skips the
analysis, stays green and leaves a notice.

**GitLab.** `.gitlab-ci.yml`, with the same two jobs, plus `auto-merge`.
`verify-full` runs only on the default branch. Scheduled and manual pipelines run only the weekly
report (`ci/audit-pages.yml`). Every image comes from the internal registry
(`docker-all.devops.etat-ge.ch`): the runner cluster validates image signatures and rejects
unsigned Docker Hub images (`SignatureValidationFailed`). The runner pod has no direct internet
egress, so the `before_script` routes Maven (the wrapper download and the dependency resolution)
through the cluster proxy `PROXY_URL`: it sets the proxy env vars and generates
`~/.m2/settings.xml` from it (Maven 3.9's transport ignores the JVM proxy properties). The
weekly report also needs the
CI/CD variables `SONAR_URL`, `SONAR_TOKEN`, `GITLAB_URL`, `GITLAB_APP_TOKEN` (masked for the
tokens), or the `pages` job stops with "Missing variable(s)". The user of `GITLAB_APP_TOKEN` also
needs the Reporter role or higher on this project, to read the published site back. The same job analyses one project
on demand: Run pipeline on the default branch with `AUDIT_PROJECT` (its GitLab path). Its Jira keys
and GoCD pipelines come from the CI/CD variable `AUDIT_MAPPING` ("One project up close"). That run does not run the
whole audit: it restores the published site (`ci/restore-pages.sh`), runs `ci/build-project.sh`, and publishes; the weekly
run restores it too, to keep the project folders. To have some projects analysed every week, put
their GitLab paths in the CI/CD variable `AUDIT_PROJECTS`, type **File**, one per line (`#` starts a
comment): after the whole report, the weekly run analyses each of them as `AUDIT_PROJECT` would
(`ci/build-listed-projects.sh`). A project the mapping does not list, or lists without Jira or GoCD,
is analysed without them: its DORA page then reads the deploys from release tags, or else from the
merges into the default branch, and says which. A project that fails is printed at the end and stops neither the others nor the
publication. The list names client projects: it is never committed. The rules and the reasons are
in the comments of `ci/audit-pages.yml`.

After `pages`, the job `archive` keeps the data of that run (`ci/archive-run.sh`) in the project's
package registry: Deploy → Package registry, packages `audit-report` (whole report) and
`audit-project.<group>.<name>` (one project, run alone or from `AUDIT_PROJECTS`), one version
per run, named by date and pipeline. It
needs no variable of its own. These are client data, shared inside the organisation only: the job
fails unless the project is private or internal.
Check once on the instance:

- Settings → General → Visibility: "Allow anyone to pull from package registry" is off;
- the package registry is enabled and accepts the size of a run (a refused upload prints it);
- no cleanup rule removes old packages.

Blocking
needs these project settings, which a file cannot set:

- Settings → Repository → Protected branches: `main`, allowed to merge:
  Maintainers, allowed to push and merge: **No one**.
- Settings → Merge requests → Merge checks: **Pipelines must succeed**.
  Approvals: none required.
- A project access token (role Developer, scope `api`) in the CI/CD variable
  `GITLAB_AUTOMERGE_TOKEN`, masked, **not** protected. Merge request pipelines
  run on unprotected branches. Without the token, `auto-merge` is skipped and a
  merge request waits for a click.
- `verify-full` needs a runner that allows the `docker:dind` service (privileged)
  for Testcontainers.

## Tests

- `testing/verify-against-real-sonarqube.sh` starts a real SonarQube in Docker,
  with a restricted token that sees four of six projects, and checks the gap is
  reported. Use it for anything about **what the API says**: a mock only
  confirms what its author believed.
- `testing/smoke-sonar.sh` and `testing/smoke-gitlab.sh` run against fake
  servers (`testing/fake-*.py`) in seconds, for **what the tools do with an
  answer**: odd shapes, retries, branches, exclusions, replay byte-identical.

What was learnt from the real API is in `KNOWLEDGE.md`.

## Ranking: `SonarRank.java`

Reads the Sonar inventory, makes no API calls, and writes `classement.csv`
with three lists in the `liste` column: `VELOCITE` (creating debt),
`DETTE_PORTEE` (carrying it), `ABANDON_RECENT`. Filter `retenu = O` for the
shortlist. Never-analysed and stale projects are not ranked; the rest is ranked
by percentile inside size strata, and a missing metric is dropped rather than
read as zero. The method is in `ANALYSIS.md`.

## One project up close: `ci/build-project.sh`

A focus on one project takes several tools; one command runs them, into a folder of its own:

```bash
GITLAB_URL=... GITLAB_APP_TOKEN=... JIRA_URL=... JIRA_TOKEN=... GOCD_URL=... GOCD_TOKEN=... \
  ci/build-project.sh group/subgroup/project          # Jira and GoCD: from the project mapping
python3 -m http.server -d public                     # then projet.html#g:group/subgroup/project
```

| Piece | Tool | In `public/projets/<path>/` |
|---|---|---|
| How the project is worked on | `GitLabProjectReport` (below) | `rapport.txt` |
| Work received, cycle, versions | `JiraExtract --project <keys> --days 90` (`dora/README.md`) | `jira-*.csv` |
| The four DORA measures | `DoraProject --days 365` (`dora/README.md`) | `dora/dora.html` |
| Activity and practices, if the whole report lacks them | `GitlabActivityAudit --only <path> --deep` | `inventaire.csv`, `pratiques.csv` |
| Its Sonar project, if the whole report lacks it | `SonarAuditCheck --only <keys>` | `sonar-inventaire*.csv` |
| The pair, for the same projects | `CrossAudit` | `croisement.csv` (and `appariement.csv`: the pairs the mapping or a human gave) |

**What the whole report lacks.** The script looks for the project in `public/data/pratiques.csv`.
When it is there, none of the last three rows runs: the project's page already reads the report.
When it is not (outside the deep-analysis selection, created since, or no report at all), the project
is measured alone, without the funnel's recency, floor, quotas or exclusion list, and the folder gets
those files. The report's own files are read, never written. On the project's page, a folder only
fills what the report does not have: once a later report measures the project, its lines win. One
exception: the report's `inventaire.csv` also lists projects it did not measure, without their
commits, and for those the folder's line replaces it. The overview page ignores these files, so its
figures do not move.

The Sonar keys are the mapping's, else the ones the CI and the pom declare. Sonar is read
(`SONAR_URL`, `SONAR_TOKEN`) only when the report's inventory does not know them; without any key,
the crossing uses the report's inventory (DevOps binding, names). A name suggestion in
`croisement.csv` made for one project alone has no rival projects to be compared with: check it
before writing it in the mapping's `sonar` column.

The script's header lists its variables (each tool's window, `DORA_TAG_PATTERN`, `JIRA_INSECURE`).
The Sonar keys, Jira keys and GoCD pipelines are not in the GitLab data: they are written by hand in
`mapping-projets.csv` (not tracked; `DoraLocate` suggests them, `dora/README.md`), one value per
cell, a project taking as many lines as it has values:

```
gitlab;sonar;jira;gocd;deploiement
group/subgroup/project;;ABC;project-prod;reachable
```

`sonar` is only needed when the CI and the pom do not name the project's Sonar key: it then pairs
them as `manuel`. `deploiement` is optional: how DORA reads the project's deploys, a value of
`--deploy-mapping` (`materials`, `reachable`, `merges`, `tags`; `dora/README.md`), one per project. Empty or
absent: `auto`. In GitLab CI, put the file's content in the variable `AUDIT_MAPPING`, type
**File**. Without a mapping, or for a project it does not list, nothing is read from Jira or GoCD.
Another project, or a rebuild of the whole report, never touches the folder; `viz/projet.html` shows it on
that project's page. On GitLab Pages it runs from the pipeline form, with `AUDIT_PROJECT`
(section "CI" above); the pages link to that form from every project. Run a tool alone only when you want that piece alone.

### `GitLabProjectReport.java` alone

```bash
jbang GitLabProjectReport.java --path group/subgroup/project
jbang GitLabProjectReport.java --path https://gitlab.com/group/proj/-/tree/main --days 365
```

A report on a single project's way of working: cadence (gaps, weekday, hour in
the author's own offset, commit size, lines touched over net lines),
contributors (bus factor, top share, identities), merge requests (lead time,
uncommented, self-merged, squash rate, delay to first review), then findings.
No Sonar needed. The token can be omitted on a public project, but MR notes
then answer 401 and the review section is reported missing.

Checked against gitlab.com:

- Merge commits are excluded everywhere: counting them crowns whoever presses
  *merge*.
- `statistics=true` is silently ignored below Reporter; absent is reported as
  absent.
- Bots are filtered by a deliberately narrow pattern, and the excluded
  identities are printed.
- When `--max-commits` or `--max-mrs` is hit, rates use the span actually
  covered, and say so.
- A high squash rate turns commit timestamps into merge times; the findings say
  so.

`gitlab/Gitlab.java` holds what both GitLab tools share: the client, `BOT_PATTERN`,
`identity()` and `isMerge()`. `sonar/Sonar.java` is its counterpart.

## The matcher on its own: `ProjectMapper.java`

It matches the rows of one CSV to another and grades each method. `CrossAudit`
calls it with a Sonar × GitLab preset; anything else names its columns:

```bash
jbang ProjectMapper.java --left cmdb.csv --right jira.csv \
    --left-key appli --right-key ref \
    --exact code:code=code_appli --names appli=libelle --plain-names \
    --report rapport.json
```

Methods are `id:left_column=right_column[?column=value]`. `--exact` needs strict
equality, `--derived` compares after normalisation, `--link` reads repository
URLs and is informative only, and `--names` runs last on what is left and only
suggests. The JSON report runs every method alone on every row: coverage,
agreement between methods, name-score precision and recall per threshold (to
pick `--seuil-nom` from evidence), and examples of failures to improve on next.
It contains project names; handle it like the CSVs.

## Charts: adding one

The look of the pages is in `viz/styles/`: `tokens.css` (colours, those of the charts included,
font, corners, shadows) and `pages.css` (layout and components). To try another look, start with
`tokens.css`. The DORA page inlines both files, then
`src/main/resources/ch/ge/edg/sonar/gitlab/audit/cli/doraproject/dora.css` for what only it has.

One chart is one file in `viz/charts/` and one `<script>` line in
`viz/index.html`; delete the line and it is gone. A chart calls
`Viz.add({ id, title, help, needs, uses, spec })`: `needs` the files it cannot
do without, `uses` the ones it reads if present. `spec` gets the data model of
`source.get()` (typed domain objects, never CSV rows or column names: the model
is documented at the top of `viz/source.js`) and returns a Vega-Lite or Vega
spec, or a sentence saying why there is nothing to draw. Shared helpers are in
`viz/app.js`. Reading files is the job of `viz/source-csv.js` alone: a new CSV
column is one line there, and a different source (an API) replaces that file
without touching a chart. Each chart's `…` menu opens its
spec in the Vega editor. A chart that answers the same question as a table of the
*Correspondance* tab declares `place: '<section id>'` and is drawn there, above that
table, instead of in the *Graphiques* tab (`non-apparies.js` does).

The activity charts' measures are a list at the top of
`viz/charts/quadrant.js`, with `lowerIsWorse` to flip an axis so the corner to
look at stays top right.
