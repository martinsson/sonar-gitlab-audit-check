# CSV column dictionary

Five CSV files come out of these tools. This file says what every column holds,
and — more usefully — how to read the ones that are easy to misread.

| File | Written by | Separator |
|---|---|---|
| inventory CSV | `SonarAuditCheck --csv` | semicolon + BOM by default, comma with `--comma` |
| `classement.csv` | `SonarRank --out` | semicolon + BOM by default, comma with `--comma` |
| `inventaire.csv` | `GitlabActivityAudit --out-dir` | semicolon + BOM by default, comma with `--comma` |
| `pratiques.csv` | `GitlabActivityAudit --out-dir --deep` | semicolon + BOM by default, comma with `--comma` |
| `croisement.csv` | `CrossAudit --out` | semicolon + BOM by default, comma with `--comma` |

The last two are written by the same run and are meant to be read as a pair:
`pratiques.csv` covers only the selected projects, `inventaire.csv` covers the
portfolio they came from. Any percentage drawn from the practices file needs the
inventory to supply its denominator.

## One rule that applies to all four

**An empty cell is not a zero.** It means the measure is absent, or could not be
read — and those are different findings from a measured zero. Nothing in these
files imputes a value: no column is filled in with 0 to make a table look
complete. Every time you filter or sort, decide deliberately what empty should
do, because a spreadsheet will silently sort it as the smallest value and put
the projects you know least about at one end of your ranking.

---

## 1. Sonar inventory — `SonarAuditCheck --csv`

One row per visible project. This is the raw material for `SonarRank`; nothing
here is scored or ranked.

| Column | Meaning |
|---|---|
| `key` | SonarQube project key. Join key for everything downstream |
| `name` | Display name |
| `analysisDate` | Date of the last analysis, on whichever branch was scanned last (see `branch` below). **Empty = never analysed on any branch** |
| `days_since_analysis` | Days since that date. Empty for never-analysed projects |

Then the measures, exactly as SonarQube returns them. They cost nothing extra:
the same one call per hundred projects carries all of them.

**Size and shape**

| Column | Meaning | Read it as |
|---|---|---|
| `ncloc` | Lines of code, excluding comments and blanks | Size. Used for stratification |
| `files` | Files analysed | Sanity check on `ncloc` |
| `complexity` | Cyclomatic complexity | Paired with change frequency, this is where refactoring pays |
| `cognitive_complexity` | Cognitive complexity | Closer to "hard to read" than the cyclomatic one |
| `comment_lines_density` | Comment lines, % | Weak on its own; useful against `complexity` |
| `duplicated_lines_density` | Duplicated lines, % of total | Level, not velocity |
| `new_duplicated_lines_density` | Duplication in new code, % | Copy-paste in fresh work |

**Tests and coverage**

| Column | Meaning | Read it as |
|---|---|---|
| `coverage` | Overall test coverage, % | Never read alone — see the note below |
| `line_coverage` / `branch_coverage` | The two halves of it, % | High line, low branch = tests that execute code without deciding anything |
| `new_coverage` | Coverage of new code in the leak period, % | The one that reflects current habits |
| `lines_to_cover` | Lines the analyser considers coverable | **0 means the percentage is meaningless**, not that coverage is bad |
| `uncovered_lines` | Of those, how many are not covered | Gives the effort a volume. 40% on 200 lines and 40% on a monolith are not the same job |
| `tests` | Unit tests SonarQube saw | `0` = no suite it can see. Not the same as low coverage |
| `test_failures` / `test_errors` | Failing and erroring tests | Non-zero means the suite is red and shipping anyway |
| `skipped_tests` | Tests marked skipped | The quiet way a suite stops protecting anything |
| `test_success_density` | Passing tests, % | |

**Debt and defects**

| Column | Meaning | Read it as |
|---|---|---|
| `sqale_index` | Remediation cost, in minutes | Debt in absolute terms. **Was fetched and silently dropped from this CSV until now** |
| `sqale_debt_ratio` | Remediation cost ÷ development cost, % | Debt carried, relative to size |
| `sqale_rating` | Maintainability rating, `1`–`5` | 1 = A … 5 = E |
| `bugs` / `vulnerabilities` / `code_smells` | The counts behind the three ratings | These add up and divide by `ncloc`. The ratings do not |
| `violations` | All open issues | |
| `reliability_rating` | Bug rating, `1`–`5` | 1 = A … 5 = E |
| `security_rating` | Vulnerability rating, `1`–`5` | 1 = A … 5 = E |
| `security_hotspots` | Hotspots raised | |
| `security_hotspots_reviewed` | Hotspots reviewed, % | |

**New code**

| Column | Meaning | Read it as |
|---|---|---|
| `new_lines` | Lines of new code in the leak period | Denominator. **0 or empty means no velocity can be computed** |
| `new_violations` | Issues raised on new code | Numerator of the injection rate |
| `new_bugs` / `new_vulnerabilities` / `new_code_smells` | Split of the above | Which kind of debt is being created |
| `alert_status` | Quality gate: `OK`, `ERROR`, `WARN` | Says which gate, not which standard — gates differ per project |

**The coverage column, specifically.** An analysed project with no coverage
report still gets `coverage = 0.0`, derived from `lines_to_cover` — it is
present, and it sorts last, correctly. The measure is genuinely *empty* mainly
for projects never analysed at all, and for languages whose analyser reports no
lines to cover. So a large count of empty `coverage` cells reads mostly as a
never-analysed count. `KNOWLEDGE.md §2` has the measurement behind this.

**And that is exactly why `tests` is here.** `coverage = 0` is two different
findings that call for opposite responses: a team with no test suite, and a team
with 400 passing tests whose coverage report never reaches SonarQube. The
percentage cannot tell them apart; `tests` and `lines_to_cover` can. The second
case is a CI plumbing problem worth an afternoon, and it is invisible in every
report that looks only at the percentage — `CrossAudit` surfaces it by name.

**Not every instance knows every metric.** `api/measures/search` rejects the
whole request — 400, no measures at all — if a single metric key is unknown to
it. The tool asks `api/metrics/search` once and sends only the intersection,
naming anything it dropped. Without that, one renamed metric on an older
SonarQube would return a portfolio with no measures rather than one measure
fewer.

**The ratings are ordinal, not numeric.** A `sqale_rating` of 4 is not twice as
bad as 2, and averaging them produces a number with no meaning. Filter on them;
do not do arithmetic with them.

**Which branch the row describes.** `search_projects` and `measures/search`
only know the main branch. A project whose CI scans `develop` and nothing else
comes back from them with no date and no measures, indistinguishable from a
project never analysed. The tool therefore asks `api/project_branches/list`
for every project and takes the most recently analysed branch, main or not.
The last three columns say what it did:

| Column | Meaning |
|---|---|
| `branch` | Branch the date and every measure come from. Empty when the branch list was unavailable, or with `--main-branch-only` |
| `is_main_branch` | `true` if that branch is the Sonar main branch, `false` otherwise |
| `main_branch_analysisDate` | What `search_projects` reported for the main branch. Empty while `is_main_branch` is `false` means the project was **never** analysed on its main branch, and was invisible to the naive extraction |

Two cases still come out empty: projects scanned only on merge requests
(`api/project_pull_requests/list`, not consulted), and Community Edition
instances, where branches do not exist and every scan lands on main.

### What SonarQube knows about the repository

Two more calls per project (skip them with `--no-bindings`) read what the
instance itself records about where the code lives. `CrossAudit` uses them.

| Column | Meaning |
|---|---|
| `alm` | DevOps platform the project is bound to (`gitlab`, `github`, …), from `api/alm_settings/get_binding`. Empty = no binding. `illisible (HTTP n)` = the binding could not be read, which is **not** the same as no binding |
| `alm_repository` | For GitLab, the numeric **GitLab project ID**. The only join that involves no name |
| `liens` | Links typed into the project, from `api/project_links/search`, as `type url` separated by ` | ` |

A binding exists only for projects created or bound through SonarQube's GitLab
integration. A project born from `-Dsonar.projectKey=…` in a pipeline has
none, so a low count here describes how the estate was set up, not a failure.
Links are typed by hand and never checked by the instance.

### Trend over `--activity-days`

One more call per project (`api/measures/search_history`, skip it with
`--no-trend`) reads every analysis in the window, on the same branch the
measures come from. The other columns are a snapshot; these say which way the
project is moving.

| Column | Meaning |
|---|---|
| `tendance_analyses` | Distinct analysis dates in the window with at least one of the three metrics |
| `tendance_jours` | Days between the first and last of those analyses. **Not** the window you asked for: 3 analyses 12 days apart in a 90-day window measure 12 days |
| `violations_pente_mois` | Slope of the raw issue count, in issues per 30 days |
| `violations_kloc_pente_pct_mois` | Slope of issues/kLOC, as a % of its mean, per 30 days. **The column to rank on.** Negative means the code is getting cleaner |
| `dette_ratio_pente_pct_mois` | The same for `sqale_debt_ratio`, so effort-weighted |

The series these slopes are computed from are written next to the inventory, as
`<name>-historique.csv`: `key`, `date`, then `violations`, `ncloc`,
`sqale_debt_ratio`, one row per analysis date. An empty cell is a measure absent
on that date, not zero. `viz/index.html` draws them.

**Slopes come from a least-squares fit, not last minus first.** Analyses land
when CI runs, not on a schedule, and a single outlier at one end (a quality
profile tightened the day before) would otherwise set the whole trend.

**Read the density column, not the raw count.** A growing project gains issues
even when every line is cleaner than before: the fixture `org:sain` gains 15
issues a month while its issues/kLOC falls 2.7 % a month.

**Empty means "cannot say", not "stable".** A slope needs at least 3 analyses
spanning 14 days. A relative slope also needs a non-zero mean, because a
project with no issues has no percentage change. Sonar's housekeeping thins
old snapshots (about one a week after a month), so windows longer than a few
months have fewer points than analyses were run. A quality-profile change shows
up as a step in the series. Check `api/project_analyses/search` events before
blaming the team for it.

---

## 2. `classement.csv` — `SonarRank`

Three ranked lists stacked in one file, distinguished by the `liste` column.
Filter `liste` first, then `retenu`.

| Column | Meaning |
|---|---|
| `liste` | Which list this row belongs to — see below |
| `rang` | Rank within the list. **Empty when the project is excluded from ranking** |
| `retenu` | `O` = on the shortlist, `N` = ranked but below the cut |
| `key`, `name` | From the inventory |
| `strate` | Size stratum: `XS` <1k, `S` 1k–10k, `M` 10k–100k, `L` >100k lines |
| `score` | Weighted mean of the percentiles present. Higher = worse. Empty when excluded |
| `signaux_presents` | How many of the 4 signals were actually available (0–4). `VELOCITE` only |
| `exclusion` | Why the project was removed from ranking. Empty means it was ranked |

`liste` takes three values:

- **`VELOCITE`** — the main ranking: projects *creating* debt. `retenu = O` is
  the top decile of each stratum.
- **`DETTE_PORTEE`** — high `sqale_debt_ratio` with no new code. Debt *carried*,
  not created. `retenu = O` marks the top 30.
- **`ABANDON_RECENT`** — stale 90–365 days with a high debt ratio: someone
  stopped working on a project in bad shape. `retenu = O` marks the top 30.

`exclusion` takes three values, and an excluded project is removed from the
ranking rather than penalised in it:

- `trop petit` — below `--min-ncloc`; any ratio on it is volatile noise.
- `pas de code neuf sur la fenêtre` — no new lines, so velocity is undefined.
- `trop peu de signaux` — fewer than `--min-signals` measures available. A
  project ranked on one signal is a guess wearing a number.

### The percentile columns

| Column | Signal | Weight |
|---|---|---|
| `pct_issues_neuves_par_kloc` | `new_violations ÷ new_lines × 1000` | 1.0 |
| `pct_couverture_code_neuf` | `new_coverage` | 1.0 |
| `pct_duplication_code_neuf` | `new_duplicated_lines_density` | 1.0 |
| `pct_ratio_dette` | `sqale_debt_ratio` | 0.5 |

Each is a percentile rank **within the project's own size stratum**, 0–100, and
in all four **higher means worse**. That includes coverage, whose sign is
inverted on the way in — `pct_couverture_code_neuf = 90` means *less covered
than 90% of comparable projects*, not better than them. Getting this backwards
inverts the whole reading, so it is worth checking against one project you know.

An empty percentile means that signal was absent for this project. It is dropped
from the mean rather than imputed, which is what `signaux_presents` is there to
tell you: a score of 70 on 4 signals and a score of 70 on 2 are not comparable
claims.

### Raw columns

`ncloc`, `new_lines`, `new_violations`, `new_coverage`, `coverage`,
`new_duplicated_lines_density`, `sqale_debt_ratio`, `sqale_rating`,
`reliability_rating`, `security_rating`, `alert_status`, `analysisDate`,
`days_since_analysis` are copied verbatim from the inventory, so a rank can be
argued with without opening two files. Same meanings as §1.

---

## 3. `inventaire.csv` — `GitlabActivityAudit --csv`

One row per project **in scope**, including every project excluded along the
way. The excluded rows are the point: they carry the denominator.

### Identity and metadata, from the project inventory

| Column | Meaning |
|---|---|
| `id` | GitLab numeric project id |
| `path` | `path_with_namespace` — the join key against Sonar, when a join is attempted |
| `name` | Project name |
| `namespace` | Full group path. What the per-namespace selection cap counts |
| `default_branch` | Branch all commit and pipeline measures are taken on |
| `visibility` | `private`, `internal`, `public` |
| `created_at` | Project creation |
| `last_activity_at` | Last activity of **any** kind — see the warning below |
| `archived`, `fork`, `mirror` | `true`/`false`. Each is an exclusion reason |
| `total_commits` | All-time commit count, from project statistics. Needs Reporter |
| `repo_size` | Repository size in bytes. Fallback for stratification when `total_commits` is absent |
| `bucket` | Size stratum: `A(<100)`, `B(<1k)`, `C(<10k)`, `D(>10k)` all-time commits |

**`last_activity_at` is not an activity measure.** Any event moves it — an issue
comment, a label change, a wiki edit. A repository with no commits in two years
and a busy issue tracker looks recent here. It is used as a *filter* precisely
because it errs by over-including, never by under-including; it is not used, and
should not be used, as a ranking.

### Commit activity, measured over `--since` days

| Column | Meaning |
|---|---|
| `last_commit` | Date of the newest commit seen on the default branch |
| `commits_window` | **Human** commits in the window. Empty = not measured, see below |
| `commits_bots` | Commits attributed to bots, filtered out of `commits_window` |
| `authors_window` | Distinct human authors. Worth ±1 — identities are normalised, not resolved |
| `merge_commits` | Commits with more than one parent |
| `reverts` | Commits whose title starts with `Revert`/`revert:`. A direct quality signal, needing neither Sonar nor environments |
| `active_days` | Distinct days carrying a commit. 40 commits over 12 weeks ≠ 40 in one day |
| `commits_per_week` | `commits_window × 7 ÷ --since`. The ranking measure |
| `tronque` | `true` = paging stopped at `--max-commit-pages`, so the count is a **floor**, not a total |

**`commits_window` empty versus 0.** Empty means the commits could not be read —
a 403, or an error — and the project is excluded as *activité non mesurable*.
Zero means it was read and there was nothing there. Reading a permission gap as
inactivity would drop exactly the projects most likely to need attention. The
same holds for projects set aside at inventory time (`exclu` = `miroir`,
`dépôt vide`, …): they are not counted either, and their window columns stay
empty — *not measured*, never *no activity*.

**A repository whose only activity is Renovate** shows `commits_window = 0` with
`commits_bots > 0`. That is a finding, not an empty row, and it gets its own
exclusion label.

**Squash-merge teams look inactive here.** A group squashing every MR to a single
commit shows 5–10× fewer commits than an identical team using merge commits.
This is a workflow difference, not an activity difference. Read `commits_window`
next to `mr_fusionnees` in `pratiques.csv` before concluding anything.

### Funnel outcome

| Column | Meaning |
|---|---|
| `exclu` | Why the project left the funnel. Empty = it survived to the draw |
| `fuite_filtre` | `true` = found by the validation sample: marked inactive by `last_activity_at`, yet has commits. A measured false negative of the recency gate |
| `selectionne` | `true` = in the deep-analysis budget |
| `motif_selection` | *Why* it was selected — see below |

`exclu` values: `liste d'exclusion` (see README, *Leaving projects out*), `archivé`, `dépôt vide`, `miroir`, `fork non divergé`,
`sans branche par défaut`, `inactif > Nj`, `sous le plancher (N commits)`,
`activité robotique seule (N commits de bots)`,
`activité non mesurable (HTTP 403)`.

`motif_selection` values, and why the distinction matters:

- `tête de strate X` — top of its size bucket. The core of the selection.
- `mono-auteur, forte activité` — bus-factor slot. Raw ranking buries these.
- `témoin aléatoire` — **the control sample.** Drawn at random from everything
  above the activity floor, seeded by `--seed` so runs reproduce. This is what
  lets a report say "practice coverage is X among the selected, Y among a random
  draw of the rest". Excluding these rows when computing headline figures is the
  whole point — they are the comparison, not part of the result.
- `reliquat de budget` — the budget was not exhausted by the quota slices and
  the remainder went back to the ranking.
- `analyse ciblée` — asked for by name (`--only`), without the funnel: only in a project's folder
  (`ci/build-project.sh`), never in the whole report's figures.

---

## 4. `pratiques.csv` — `GitlabActivityAudit --deep --pratiques`

One row per **selected** project. Everything here costs API calls, which is why
it only exists for the ~200 that the funnel chose.

| Column | Meaning |
|---|---|
| `path`, `motif_selection`, `bucket`, `commits_window`, `authors_window` | Carried over from the inventory, so this file stands alone |
| `branche_protegee` | Default branch appears in the protected branches list |
| `push_verrouille` | Its push access level is *no one* — pushes must go through a merge request |
| `mr_fusionnees` | Merge requests merged into the default branch during the window |
| `ttm_median_j` | **Median** days from MR creation to merge. Median deliberately: the mean is noise here |
| `auto_merge` | MRs merged by their own author |
| `notes_par_mr` | Mean comment count per MR. A rough "was it actually read" |
| `echantillon_approbations` | How many MRs were sampled for approvals (≤10, Enterprise only) |
| `part_approuvee` | Share of that sample with at least one approval, 0–1 |
| `auto_approbation` | Approvals given by the MR's own author, within the sample |
| `pipelines` | Pipelines on the default branch in the window (last 100 max) |
| `taux_succes` | Share of those that succeeded, 0–1 |
| `incidents_rouges` | Red streaks on the default branch. Consecutive failures are **one** incident, not several |
| `retour_au_vert_h` | Median hours from the first failure of a streak to the next success. **Not a DORA metric** — see below |
| `rouge_non_resolu` | `1` = still red at the end of the window. The incident is real, its duration is not yet known |
| `environnements` | Environments declared. **`0` invalidates the DORA column** |
| `deploiements` | Deployments over the window, summed from DORA deployment frequency |
| `dora_indispo` | `true` = DORA returned 403/404. Not available, as distinct from zero |
| `ci_sonar` | The **fully expanded** CI configuration mentions Sonar — the project *intends* to be scanned. Shared templates included |
| `ci_securite` | It includes SAST, secret detection or dependency scanning |
| `cle_sonar` | The `sonar.projectKey` the scanner sends. **The join key against the Sonar inventory.** Empty when it cannot be resolved without guessing |
| `source_cle_sonar` | Where the key was read: `sonar-project.properties`, `ci/lint`, `includes suivis`, or why it is empty |
| `fichiers` | Space-separated list of watched files found: `.gitlab-ci.yml`, `README.md`, `CODEOWNERS`, `Dockerfile`, `renovate.json` |
| `id` | GitLab project ID. Joined against the Sonar inventory's `alm_repository` |
| `fenetre_j` | The `--since` window, in days. What `CrossAudit` multiplies the Sonar slope by |
| `lignes_modifiees` | Lines added + deleted on the default branch over the window (`with_stats`), bots and merge commits excluded. Empty if the commits could not be read |
| `commits_lignes` | Commits those lines were summed over. Lower than `commits_window`, which counts merges |
| `lignes_tronquees` | `true` = pagination stopped at `--max-commit-pages`, so `lignes_modifiees` is undercounted |
| `cle_pom` | `groupId:artifactId` of the root `pom.xml` — the key `sonar-maven-plugin` uses when the CI gives none. `groupId` inherited from `<parent>` when absent. Empty when there is no `pom.xml`, or when a `${…}` property is left in it. **A second join key**, graded on its own |
| `nom_pom` | `<name>` of the root `pom.xml`: the display name Sonar shows for a Maven analysis |

**`lignes_modifiees` counts everything in the repository**, including lockfiles,
generated code and docs, while Sonar only counts the code it analyses. A
regenerated `package-lock.json` can add thousands of lines and no issues at all.
Treat a low ratio on a project with a large lockfile as unproven.

### Three columns that will mislead you if read plainly

**`branche_protegee = false` may mean "not allowed to look".** Reading protected
branches needs a higher role than the rest of this file — Maintainer on most
GitLab versions. On a Reporter token the call returns 403 and the column
currently records `false`, which reads as *unprotected* when the truth is
*unknown*. Until that is fixed, check the role your token's user holds before
reporting anything from this column. A run that also shows `push_verrouille`
false everywhere, with no exceptions at all, is the signature of this problem
rather than of a portfolio with no protection anywhere.

**`deploiements = 0` with `environnements = 0` says nothing about deployment.**
DORA counts deployments to declared environments. A project deploying daily from
a pipeline that never registers a `production` environment scores zero. That is
a data-availability finding, and a different conversation from a project that
genuinely does not deploy.

**`retour_au_vert_h` is not `time_to_restore_service`.** DORA measures restoring
a *service*, which requires a production event to date. Without declared
environments there is none, and nothing here substitutes for one. This column
measures how long the team leaves the default branch broken — a CI fact, not a
production one. It is free, though: it comes out of the same pipeline list that
already produces `pipelines` and `taux_succes`, at no extra API cost. Statuses
that are neither `success` nor `failed` — canceled, skipped, running, manual —
are skipped rather than read as the end of an outage.

**`ci_sonar` is about intent, not results.** It says the pipeline is configured
to run Sonar, not that Sonar has data. That is exactly what makes it useful
without a working Sonar↔GitLab join: `ci_sonar = true` on a project absent from
the SonarQube inventory is a concrete, checkable finding on its own.

**`ci_sonar` undercounts when the run says it fell back.** The column is read
from the CI configuration with every `include:` expanded — normally by
`GET /projects/:id/ci/lint`, which returns the whole tree already merged. Where
the token is refused that call, the tool follows the `include: project:`
directives itself, and it only sees what it knows how to read: no `component:`,
no `remote:`, no dynamic includes. The run prints which route was used and how
often. A parc read mostly through the fallback has a `ci_sonar` that is a floor,
not a count.

**`cle_sonar` empty is three different things**, and `source_cle_sonar` says
which. *No Sonar in the pipeline at all* — the honest zero. *Sonar runs but the
key is a variable this tool cannot compute*, reported as `variable non résolue`
with the raw text, because publishing a half-expanded key would produce a wrong
join against SonarQube, which is worse than no join. Or *the key is implicit* —
the scanner defaulting to a key derived by the GitLab integration rather than
one written down anywhere. GitLab's own predefined variables
(`CI_PROJECT_PATH_SLUG`, `CI_PROJECT_PATH`, `CI_PROJECT_NAME`, `CI_PROJECT_ID`
and friends) *are* computed here, at no extra API call — they are how a shared
template names a project it cannot hard-code, so they are the common case rather
than the exception. `CI_PROJECT_NAME` is the last segment of the path, not the
display name (that one is `CI_PROJECT_TITLE`).

**The Maven case has its key outside the CI.** The shared Sonar component
(`include: component: …/gitlab-components/sonar/…`) takes an optional
`project_key` input. Left empty, the Maven scanner defaults to
`groupId:artifactId` from the `pom.xml` — which is why the instance's keys look
like `ch.ge.equipe-a:service-a`. `cle_sonar` then reads `variable non
résolue : ${SONAR_PROJECT_KEY}`, and `cle_pom` carries the key. When
`project_key` is set, it lands in `cle_sonar` (read from the rendered job via
`ci/lint`, or from the `inputs:` of the include in the fallback, which does not
expand components).

### What is not here, on purpose

No per-person columns, no lines added or removed, no commit-message quality
score. The unit of analysis is the project throughout; author counts feed a bus
factor judgement and nothing else. `GITLAB_ANALYSIS.md §8` has the reasoning.

---

## 5. `croisement.csv` — `CrossAudit`

One row per project in `pratiques.csv`, matched or not. Every column is
prefixed with the side it came from — `gl_` for GitLab, `sq_` for SonarQube —
because without the prefix `coverage` and `commits_window` on one row read as
one measurement, when they are two systems, two dates and two definitions.

These columns are shared with `ProjectMapper --out`, which writes the same
thing without the `gl_`/`sq_` columns.

| Column | Meaning |
|---|---|
| `projet` | GitLab path of the project. First on purpose: freeze this column in the spreadsheet and every row stays identifiable while you scroll right |
| `methode_jointure` | How the pair was made, tried in this order: `clé lue dans la CI`, `clé Maven du pom`, `liaison DevOps Sonar → GitLab`, `mapping namespace GL→Sonar`, `clé normalisée = chemin GitLab`, `nom du pom = nom Sonar` (only when that name designates a single Sonar project), `noms ressemblants (TF-IDF)`, or `aucune` |
| `confiance` | `exact`, `derived`, `suggestion`, `none`, or, when taken from a hand-corrected `appariement.csv`, `manuel` (pair set by hand, counted as sure) and `rejete` (pair refused by hand). See README, *Correcting the pairs by hand* |
| `candidat_nom` | Best name-similarity candidate, when the safer methods failed. Filled **even when it was rejected** (see `rejet_nom`) |
| `score_nom` | Its score, 0–1 |
| `second_nom` | The runner-up and its score. A close runner-up is why a candidate gets rejected as ambiguous |
| `rejet_nom` | Why no suggestion was made: `sous le seuil`, `ambigu`, `numéros différents`, `aucun candidat`, `déjà proposé à <path>` |
| `m_cle_ci`, `m_cle_pom`, `m_liaison`, `m_ns_map`, `m_chemin`, `m_nom_pom` | What each method designates **on its own**, whether or not it was the one applied. Several keys = ambiguous (for example a monorepo bound more than once) |
| `m_liens` | Sonar keys whose typed links point to this GitLab project. **Informative only**, never used to join |
| `liens_concorde` | `oui`/`non`: do those links agree with the pair that was made. Empty when there is no link or no pair |
| `m_noms_libre` | The name-similarity candidate against **all** Sonar projects, ignoring what was already matched, with its score and, if it would have been rejected, why. This is what the matching report is evaluated on |
| `gl_…` | Columns carried over from `pratiques.csv` |
| `sq_…` | Columns carried over from the Sonar inventory. **All empty when nothing matched** |
| `issues_par_kloc_modifie` | Issues gained over the GitLab window per 1000 lines changed: `sq_violations_pente_mois / 30 × gl_fenetre_j ÷ (gl_lignes_modifiees / 1000)`. Negative = changes remove more issues than they add |
| `issues_par_commit` | The same numerator divided by `gl_commits_lignes` |

The two ratios use the Sonar **slope** scaled to the GitLab window rather than
a Sonar delta, because the two windows never line up: analyses fall when CI
runs. Both are empty for unmatched rows, when Sonar has no slope, or when
`gl_lignes_tronquees` is `true`, because an undercounted denominator would
inflate the ratio with no warning. The console finding lists only pairs with at
least 5 analyses and 500 changed lines. Below that, the ratio is noise.

**How the name similarity works.** Names are split into words: accents,
case, and the space/dash/dot/underscore separators are ignored, and camelCase
is split. Numbers are taken out of the words. Each word is weighted by how rare
it is across both inventories (TF-IDF), so `api`, `service` or the company
prefix count for almost nothing, with no list to maintain. Words of four
letters or more also match with a small typo (Jaro-Winkler ≥ 0.9). The last
segment of the GitLab path counts double. The namespace helps break ties but
cannot create a match on its own. On top of that there are three guards:
`--seuil-nom` (default 0.5), `--marge-nom` (default 0.1) between the best and
second candidate, and one-to-one matching, so a Sonar project is proposed only
once. If both names carry numbers and the numbers differ, the candidate is
dropped: `sirh-v2` matches `sirh`, but `app1` never matches `app2`.

**`confiance = suggestion` is not a match.** Those rows are name resemblances
for a human to confirm, and they are excluded from every count the run prints.
Two projects called `api` in different namespaces resemble each other perfectly
and are not the same project. Filter on this column before doing anything with
the file.

**An unmatched Sonar project may just not have been drawn.** `pratiques.csv`
holds only the projects the GitLab audit selected, not the whole estate. The
count of Sonar projects with no GitLab match is bounded by that, not by the
integration's health — the run says so, and it is the one number in the
crossing that is easy to over-read.

**The match rate belongs in the report.** It is not a diagnostic about the
tool. A low rate says the GitLab↔SonarQube integration is not configured, which
is the same class of governance finding as the never-analysed projects — and it
is the finding that has to be fixed before any of the others can be trusted at
scale.

---

## 5b. `sonar-gitlab.csv` — `CrossAudit`, every Sonar project against all of GitLab

One row per Sonar project. `croisement.csv` only looks at the projects the
GitLab audit selected, so from the Sonar side most projects look unmatched
when their repository simply was not drawn. This file searches the whole
`inventaire.csv`. Written when `inventaire.csv` sits next to `pratiques.csv`
(or `--inventaire` names it), next to `--out`.

Order of the methods: the sure pairs of `croisement.csv` (manual ones
included, `rejete` never proposed again), Sonar's DevOps binding against the
whole inventory, then derived methods that pair only when they designate a
single repository — the import key Sonar generates (`<path>_<id>`), the key
normalised against the full path or its tail, the key's short name
(artifactId, or the plain key) against the last segment or GitLab name, the
Sonar name the same way — and last, name similarity, one-to-one, as
suggestions. Several repositories with the same name (copies, forks, personal
namespaces) give a suggestion only, broken by name similarity or else by
activity.

| Column | Meaning |
|---|---|
| `sonar_key`, `sonar_name` | The Sonar project |
| `gitlab_path`, `gitlab_id` | The repository found. Empty when none |
| `methode` | How: `croisement : …` (taken from the crossing), `liaison DevOps Sonar → GitLab`, one of the derived methods above, `noms ressemblants (TF-IDF)`, or `aucune` |
| `confiance` | `exact`, `derived`, `manuel` (all three counted as sure), `suggestion`, `none` |
| `score` | Name similarity of the pair, 0–1. Empty for pairs taken from the crossing |
| `autres_candidats` | The other repositories in play, with their scores: same-name copies, the runner-up, or the paths sharing one Sonar key |
| `raison` | For `none`: `sous le seuil`, `ambigu`, `homonymes non départagés (…)`, `déjà proposé à <key>`, `aucun candidat` |
| `cles_sonar_sur_ce_projet` | How many Sonar projects point at this repository. Above 1 is common: modules, branches analysed as projects, old keys |
| `dans_selection` | `oui` if the repository is among the projects the GitLab audit selected |
| `gl_commits_window`, `gl_last_activity_at`, `gl_exclu` | From `inventaire.csv`: is the repository alive, and why it was left out of the selection |
| `sq_analysisDate`, `sq_ncloc` | From the Sonar inventory |

The console also replays the derived methods on the exact pairs and prints
how often they agree: that is what lets them count as sure.

## 5b. The two lists of what cannot be found — `CrossAudit`

Written next to `sonar-gitlab.csv`, in the same run, only when `inventaire.csv` is there. They are
shown in the *Correspondance* tab of `viz/index.html`. They start from the whole GitLab inventory and
from the Sonar × all GitLab search, so they do not depend on the `pratiques.csv` sample.
`croisement-non-apparies.csv` (section 6) keeps its own, narrower scope; the two can disagree on
purpose.

### `gitlab-actifs-sans-sonar.csv`

One row per GitLab repository with **5 human commits or more** in the window that no Sonar project
points at surely, most active first. Repositories on the exclusion list are left out. A repository
any sure pair names, in the crossing or in the Sonar × all GitLab search, is not here, and that
includes every repository sharing a Sonar key.

| Column | Meaning |
|---|---|
| `gitlab_path`, `gitlab_id` | The repository |
| `commits_window`, `authors_window`, `last_activity_at`, `last_commit` | Its activity, from `inventaire.csv` |
| `dans_selection` | `oui` if the deep pass read its CI and pom. `non`: only names and Sonar's DevOps binding could find it, so "not found" is weaker |
| `ci_sonar` | `oui`/`non` from the CI, **empty when the CI was not read** |
| `cle_lue` | The Sonar key the CI or the pom declares. A key with no Sonar project behind it is the clearest finding |
| `candidat_sonar` | A Sonar project whose name resembles it: a suggestion, never counted |
| `raison` | `clé Sonar lue dans la CI ou le pom, aucun projet Sonar ne la porte`, `la CI mentionne Sonar, clé non lue`, `ressemblance de nom, à confirmer`, `dans la sélection, aucune trace de Sonar`, `hors sélection : CI et pom non lus, …` |
| `fork`, `exclu`, `lignes_modifiees` | As in `inventaire.csv` and `pratiques.csv` (lines: selected repositories only) |

### `sonar-sans-gitlab.csv`

One row per Sonar project that no repository carries surely, newest analysis first (never analysed
last).

| Column | Meaning |
|---|---|
| `sonar_key`, `sonar_name` | The Sonar project |
| `etat` | `introuvable` (no candidate that counts), `suggestion à confirmer` (a probable repository, to confirm or reject in `appariement.csv`), `dépôt exclu` (the repository exists but the audit sets it aside at inventory time: exclusion list, empty, mirror, undiverged fork, no default branch) |
| `raison` | For `introuvable`: why no candidate (`sous le seuil`, `ambigu`, `aucun candidat`, …). For the others, what is to be done or why the repository is set aside |
| `gitlab_candidat`, `methode`, `confiance`, `score`, `autres_candidats` | The repository found, how, and the runners-up. Empty for `introuvable` |
| `sq_analysisDate`, `sq_days_since_analysis`, `sq_ncloc` | From the Sonar inventory |
| `alm`, `alm_repository` | Sonar's own binding. A binding to a repository the inventory does not hold is worth a look |

## 6. Views — `Vues --in croisement.csv`

Extractions of `croisement.csv`, written next to it. No API calls, no joining,
nothing recomputed. Each view picks columns and orders rows, so it cannot
disagree with the crossing. This is a prototype: the column lists are at the
top of `Vues.java`, meant to be edited.

**`croisement-essentiel.csv`** has every row and every column, with the ones read first moved
to the front: `projet`, `confiance`, the density slope, issues per kLOC changed,
quality gate, last analysis, activity, review, appsec, size, debt, coverage.

**`croisement-derive.csv`** has matched projects only (`exact`/`derived`/`manuel`). Without a Sonar
side there is no slope to read. Rows are sorted by the number of signals, then
by density slope. The columns are grouped: the derivative, how credible it is
(analyses, days, freshness), the work it relates to (commits, lines, authors),
the safety nets that should have stopped it (review, auto-merge, new-code
issues and coverage, appsec, quality gate, pipeline health), and scale.

`signaux` is the one added column. It lists named reasons rather than a score,
because a score hides which reason weighs, and the reason tells you what to do.
The thresholds are prototype choices:

| Signal | Rule |
|---|---|
| `densité en hausse` | `sq_violations_kloc_pente_pct_mois` > +2 |
| `modifs ajoutent des issues` | `issues_par_kloc_modifie` > 0 |
| `code neuf > 10 issues/kLOC` | `sq_new_violations / sq_new_lines` × 1000 > 10, with ≥ 200 new lines |
| `code neuf < 50 % couvert` | `sq_new_coverage` < 50 |
| `aucune revue` | ≥ 20 commits and 0 merged MR |
| `auto-merge > 50 %` | more than half of ≥ 5 merged MRs merged by their author |
| `sans appsec` | `gl_ci_securite` = `false` (an empty cell is not `false`) |
| `quality gate rouge` | `sq_alert_status` = `ERROR` |
| `analyse périmée` | ≥ 20 commits and last analysis > 30 days old: the slope describes old code |

**`croisement-non-apparies.csv`** has the projects that nothing pairs with Sonar
(`suggestion`, `none`, `rejete`) and that have at least one human commit in the
window, most active first (`gl_commits_window`, then `gl_lignes_modifiees`). The
columns are the clues for finding the key by hand: what the CI and the pom say
(`gl_cle_sonar`, `gl_source_cle_sonar`, `gl_cle_pom`, `gl_nom_pom`) and the
name candidates (`candidat_nom`, `score_nom`, `rejet_nom`, `m_noms_libre`). Only
the `pratiques.csv` sample is there: a project outside the selection has no row.
