# sonar-audit-check

Read-only diagnostics for auditing a SonarQube portfolio and the GitLab projects
behind it. Java, run with JBang. The tools only read what they audit. The one
write is a CI job that keeps each run's data in the package registry of the
audit's own project ([TOOLS.md](TOOLS.md)).

| Tool | What it answers |
|---|---|
| `SonarAuditCheck` | What can my token see, how much is invisible to it, and what does each project measure |
| `SonarRank` | Which Sonar projects to look at first, from that inventory, with no API call |
| `GitlabActivityAudit` | Which GitLab projects are really worked on, and with what practices |
| `CrossAudit` | Which Sonar project is which GitLab project, and what the two say together |
| `Vues` | Readable extracts of the crossing |
| `viz/index.html` | Charts of all of the above, in the browser |
| `viz/projet.html` | One project, Sonar or GitLab, with everything the audit knows about it |
| `viz/source.js`, `viz/source-csv.js` | The data-source layer of both pages: the only code that knows the data comes from CSV files |
| `ci/build-pages.sh` | All of the above, every week, on GitLab Pages |
| `ci/build-project.sh` | **Focus on one project**: its GitLab report, Jira and DORA in one command, in its own folder, shown by `viz/projet.html` |

Developing: `./verify` runs every gate, `./verify --test FooTest` one test in seconds, `./mvnw` is the Maven
wrapper (picks JDK 25 itself); see the inner loop in `TOOLS.md`.

Further reading: `COLUMNS.md` (every CSV column), `TOOLS.md` (running without
JBang, Windows, captures, tests, the less-used tools), `ANALYSIS.md` and
`GITLAB_ANALYSIS.md` (the method on each side), `KNOWLEDGE.md` (what the
SonarQube API really returns).

---

## The usual run: Sonar, GitLab, then both

The most common use: inventory Sonar, audit GitLab, cross the two, then read
the result as views and charts. The first two steps call the instances; the
rest works from the CSVs on disk and can be re-run freely.

The URLs of the instances can be written once in `instances.env` (copy `instances.env.example`; git
ignores it). The Java tools read it in the folder you run from, the `ci/` scripts at the repository
root; the scripts in `probes/` and `frontend-inventory/` do not. An option wins over an environment
variable, which wins over the file. Tokens are read from the environment or the command line only.

```bash
export SONAR_URL=https://sonar.example.com   SONAR_TOKEN=squ_xxxxxxxx
export GITLAB_URL=https://gitlab.example.com GITLAB_APP_TOKEN=glpat-xxxxxxxx

# 1. Sonar inventory: inventaire.csv, plus inventaire-historique.csv (the history series)
jbang SonarAuditCheck.java --csv inventaire.csv

# 2. GitLab, the whole instance: rank by commit activity, then measure practice
#    on the selection → ./audit/inventaire.csv and ./audit/pratiques.csv
jbang GitlabActivityAudit.java --deep --out-dir ./audit

# 3. Cross the two → ./audit/croisement.csv, ./audit/sonar-gitlab.csv (every Sonar project
#    against all of GitLab), and ./audit/appariement.csv, kept between runs
jbang CrossAudit.java --sonar inventaire.csv --gitlab ./audit/pratiques.csv \
    --out ./audit/croisement.csv

# 4. Views: important columns first, projects drifting badly, active projects Sonar does not see
jbang Vues.java --in ./audit/croisement.csv

# 5. Charts: open the page, drop the four CSVs on it
open viz/index.html
```

`--deep` is what makes step 3 possible: it reads the Sonar key out of each
project's CI and `pom.xml`. Without it you get the GitLab funnel and shortlist
only, for far fewer calls.

A project to leave out of everything goes in `exclusions.txt` (see
[Leaving projects out](#leaving-projects-out)); both steps 1 and 2 read it.

Other entry points:

```bash
jbang SonarRank.java --in inventaire.csv --out classement.csv   # Sonar shortlist, no API call
ci/build-project.sh my/group/project                            # focus on one project
```

**Every week, without anyone running it**: a pipeline schedule runs the same chain in GitLab CI and
publishes the charts on GitLab Pages, with the CSVs already loaded (`ci/build-pages.sh`, `ci/audit-pages.yml`).

**Focus on one project: one command.** The focus takes several tools, and `ci/build-project.sh
group/sub/project` runs them all into the project's dossier in `public/projets/<path>/`:
`GitLabProjectReport`, `JiraExtract --project` over 90 days (when the project mapping,
`mapping-projets.csv`, gives its Jira keys), and `DoraProject` over 365 days, with the GoCD pipelines
the mapping gives; a piece that fails is noted and the others kept. A project the whole report has
not measured is measured too (`TOOLS.md`). Run one of the tools alone only for that one
piece (`TOOLS.md`, "One project up close"). Each project keeps its folder:
analysing another one, or rebuilding the whole report with `ci/build-pages.sh`, leaves it alone, and
`viz/projet.html` shows it on that project's page (links to the report and the DORA page, its Jira
project preselected).
On GitLab Pages, the same focus runs from the pipeline form: **Run pipeline** on the default
branch with `AUDIT_PROJECT=group/sub/project` analyses that
project alone and keeps the rest of the site; every project the pages show links to that form,
prefilled (`ci/audit-pages.yml`).

Each tool's `--help` lists its options and ends with more recipes:
whole-instance runs, longer windows, SonarQube Cloud.

---

## Setup

- **JBang**: `curl -Ls https://sh.jbang.dev | bash -s - app setup`, or `brew
  install jbangdev/tap/jbang`, `sdk install jbang`, `choco install jbang`. It
  fetches a JDK and the dependencies on first run. Without JBang: `TOOLS.md`.
- **Sonar token**: a **User token** (`squ_…`, My Account → Security). An
  analysis token cannot read these endpoints. `Browse` per project is enough;
  Administer System adds the real project total, See Source Code adds blame.
  The tool says what it could not reach. Prefer a dedicated audit account: an
  admin token sees everything and hides the gap you are trying to measure.
- **GitLab token**: a personal access token with `read_api`. Approvals, DORA
  and push rules need GitLab Enterprise; the tool reads the plan up front and
  leaves those columns empty on Community, rather than guessing.

The output is in French.

---

## Why this exists

A SonarQube ranking is misleading before it starts:

- **`search_projects` filters silently.** It returns only what your token can
  browse — no error, just a shorter list, and the projects that fall out tend to
  be the neglected ones. `SonarAuditCheck` compares visible against real and
  prints the gap:

  ```
    Projets visibles avec ce token : 4
    Projets réellement présents    : 6
    → 2 projet(s) hors de ton périmètre. Ton classement sera tronqué
      de 33% sans aucun message d'erreur.
  ```

  `Total réel indisponible` means the token lacks Administer System: the gap is
  unknown, not zero.
- **The main branch is not the last scan.** A project scanned only on `develop`
  looks never analysed. The tool reads each project's most recently analysed
  branch (`--main-branch-only` restores the naive read).
- **Absent is not zero.** A missing measure stays empty in every CSV; it is never
  ranked as a zero.
- **Sonar says nothing about projects never onboarded**, nor about how code is
  worked on. That is the GitLab side's job, and the crossing tells the two apart.

The framing throughout is **debt velocity, not debt level**: new-code metrics
over overall ones, debt ratio over debt size, trends over the activity window.

---

## The GitLab side

`GitlabActivityAudit` spends its calls where they matter. A funnel —
inventory, recency gate, real commit counts, activity floor, then a quota
across size strata, namespaces and a random control sample — picks ~200
projects; only those get the expensive practice pass (`--deep`: branch
protection, MRs and approvals, pipelines, CI contents, the Sonar key).
Every exclusion is counted with its reason in `inventaire.csv`, so the
percentages in `pratiques.csv` always have a population behind them. The method
is in `GITLAB_ANALYSIS.md`.

**The Sonar key is the hard part.** The Sonar job usually comes from a shared
template through `include:`, so the tool asks GitLab for the expanded CI
(`ci/lint`), resolves `${CI_PROJECT_PATH_SLUG}`-style variables, and for Maven
reads `groupId:artifactId` from the `pom.xml`. Keys are cached by commit SHA in
`.sonar-keys.json`. An unresolved key stays empty: a wrong join is worse than
none.

---

## Crossing the two: `CrossAudit`

Reads both CSVs, makes no API calls. Every pair carries the method that made it
and a confidence:

| Method | Confidence |
|---|---|
| Key read from the CI, or `groupId:artifactId` from the pom, equals a Sonar key | exact |
| Sonar's own GitLab binding points at the project | exact |
| Sonar key normalised against the GitLab path; unique pom name equals a Sonar name | derived |
| Name similarity (TF-IDF, typo-tolerant, one-to-one) | suggestion — never counted |

The match rate is itself a finding: a low one means nobody can tell whether a
repo is analysed without checking by hand. The run then reports what neither
side shows alone: active projects Sonar never sees, CI configured for Sonar with
nothing received, debt created on unreviewed code, code that moves with neither
tests nor review, debt carried by dead repos, tests that run while coverage
never arrives.

`pratiques.csv` holds only the selected projects, so from the Sonar side most
projects would look unmatched only because their repository was not drawn.
When `inventaire.csv` is next to it (as `GitlabActivityAudit --out-dir`
leaves it), every Sonar project is also searched in the whole GitLab
inventory, with the same rules, into `sonar-gitlab.csv`: one row per Sonar
project, its repository, how it was found and whether that repository is in
the selection. Repositories found that way no longer count as active projects
without Sonar. The derived methods are replayed on the exact pairs and the
agreement is printed, so you can see what they are worth on your instance.

Two complete lists of what the crossing cannot show come out of the same run:
`gitlab-actifs-sans-sonar.csv` (GitLab repositories with 5 human commits or more that no Sonar
project points at, from the whole inventory) and `sonar-sans-gitlab.csv` (Sonar projects no
repository carries). They fill the *Correspondance* tab of the charts page; columns in `COLUMNS.md`.

### Correcting the pairs by hand

The pairs are kept in `appariement.csv` next to `pratiques.csv` and replayed on
each run, row by row, on the `confiance` column:

| `confiance` | Next run |
|---|---|
| `manuel` | Paired with the key in `droite_key`, whatever the methods say |
| `rejete` | No pair, never proposed again |
| `exact`, `derived` | Kept; recomputed only if the Sonar key disappeared |
| `suggestion`, `none` | Recomputed, since a newer method may find them |

To confirm a suggestion write `manuel`; to fix a pair put the right key in
`droite_key` and write `manuel`; to refuse one write `rejete`. `--reapparier`
recomputes `exact` and `derived` too but keeps the hand-made rows. The previous
file is left as `appariement.csv.bak`. `ProjectMapper.java` is the matcher on
its own, for any two CSVs: `TOOLS.md`.

---

## Leaving projects out

`SonarAuditCheck` and `GitlabActivityAudit` read `--exclusions <file>`, or
`exclusions.txt` in the current directory. One entry per line, matched against
the GitLab path or the Sonar key; `*` is one path segment, `**` any number, case
is ignored, `#` starts a comment.

```text
equipe-x/bac-a-sable      # throwaway prototype
formation/**              # training exercises
org.exemple:*-demo        # Sonar keys work the same way
```

`exclusions.example.txt` is a starting point. In the GitLab Pages job the list
is the CI/CD variable `AUDIT_EXCLUSIONS`, type File or Variable, protected
(`ci/audit-pages.yml`).

On the GitLab side an excluded project stays in `inventaire.csv` with `exclu` =
`liste d'exclusion`, and is counted like any other exclusion. On the Sonar side
it is dropped, and the console says how many.

---

## Charts: `viz/index.html`

A static page. Drop the CSVs on it: `./audit/inventaire.csv`, `pratiques.csv`,
`croisement.csv` and `inventaire-historique.csv`. Files are recognised by their
columns and read in the browser, never sent anywhere; the chart libraries load
from jsDelivr. The top of the page lists which files each chart needs and the
command that writes them.

| Chart | Question |
|---|---|
| Coverage funnel | How many GitLab projects make it to a recent Sonar measure |
| Activity × *measure* | Lines changed against issues/kLOC, coverage, new-code coverage, debt ratio… one dot per paired project; the top-right corner is where to act |
| Issue density drift | Where each project's issue density started and where it is now |
| Practices by namespace | Share of each team's projects following each practice |
| Map of the estate | Commits by namespace, coloured by quality gate, dark where Sonar sees nothing |
| History | Issues/kLOC over time, one small chart per project |

**One project: `viz/projet.html`.** Same files, same drop zone; add
`sonar-gitlab.csv` so projects outside the selection are paired too. Search a Sonar
key or a GitLab path; the page follows the safe pairs (exact, derived, manual)
and gives each linked project its own column, so one Sonar project for several
GitLab ones, or the reverse, shows side by side. Suggestions are listed, never
followed. It adds what Sonar does not show for one project: trends from the
history, GitLab activity, practices and the crossed indicators, with links to
both instances once their URLs are filled in.

**Where the data comes from.** The pages never read a CSV themselves: `viz/source-csv.js`
(`CsvSource`) recognises each file by its columns and turns it into typed domain objects (numbers,
millisecond dates, booleans, `null` for an empty cell), and everything else in `viz/` consumes those.
The model, with every field, and how to plug another source (an API, say) in are documented at the top
of `viz/source.js`. `node viz/source-csv.check.js` checks the typing; `./verify` runs it with the other
front-end checks.

The **Correspondance** tab holds two full, searchable tables: active GitLab repositories Sonar does not see,
and Sonar projects no repository carries. Above the first, the chart *Projets actifs sans projet Sonar*
shows the most active unpaired projects of the selection, 40 at a time ("40 de plus"), coloured by
whether their CI mentions Sonar (it needs `croisement.csv`).

**Links from every project.** Each project mark in the charts and each row of the Correspondance
tables links to the project in GitLab, to its Sonar dashboard when a Sonar key is known, and to the
pipeline that analyses it alone. A click on a mark opens GitLab (or Sonar) in a new tab and lists
the three links above the chart; the tooltip says so. The addresses come from `data/manifest.json`
(`gitlab_url`, `sonar_url`, `analysis_pipeline_url`, written by `ci/build-pages.sh` from the CI
variables) and are built in one place, `viz/links.js`; a missing address or key gives no link. They need `gitlab-actifs-sans-sonar.csv` and
`sonar-sans-gitlab.csv`, written by `CrossAudit` next to `sonar-gitlab.csv`.

The wheel zooms the y axis only; double-click resets. **Exporter une page
autonome** downloads one HTML file with the charts, their data and the
libraries, which opens offline: zip it before emailing (mail servers block
`.html`), or publish it on GitLab Pages. It holds project names and quality
figures, so check who receives it. Next to a `data/manifest.json` (what the weekly
report publishes), both pages load the CSVs it lists on their own, and those of every
`projets/<path>/` folder that `projets/index.json` lists; the Jira files of several folders add up. Adding a chart: `TOOLS.md`.

---

## Not yet done

Per-file work, on both sides: change frequency against complexity per file,
exclusions against the real repository size, quality gate events against what
was merged anyway, and `GIT_DEPTH` in CI against Sonar's empty blame.

## Licence

TODO — pick one before making the repo public.
