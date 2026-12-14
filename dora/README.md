# DORA extraction: Jira and GoCD

Four tools, PAT-authenticated, GET only. The scripts here are JBang entry
points; the code is in `src/main/java/.../cli/` (`DoraProject`, `JiraExtract`,
`GocdExtract`, `DoraLocate` and their subpackages), under every gate. Every CSV
can also be written for a tool with `--comma`.

For the focus on one project (GitLab report, Jira and DORA together, in a folder of its own), don't
chain the tools by hand: `ci/build-project.sh group/sub/project` runs them (`TOOLS.md`, "One
project up close"). The tools below, alone, are for one piece.

| Script | Input | Output |
|---|---|---|
| `DoraProject` | a GitLab project, its prod GoCD pipeline(s) and Jira project(s), each optional but GitLab | the four DORA measures: `dora-donnees.json`, `dora.html`, `middleware-import.sql` |
| `DoraLocate` | a GitLab project | the Jira project(s) and GoCD pipelines that probably go with it, and the extraction commands |
| `JiraExtract` | Jira project key(s) | `jira-tickets.csv`, `jira-transitions.csv`, `jira-versions.csv`, `jira-tickets.jsonl` |
| `GocdExtract` | pipeline name(s) or group(s) | `gocd-runs.csv`, `gocd-stages.csv`, `gocd-commits.csv`, `gocd-runs.jsonl` |

Output goes under `extraction/` by default, which is git-ignored: it is client
data. The CSVs follow the repository's format for people (semicolon, UTF-8
BOM, CRLF, decimal comma, local time). The `.jsonl` files keep the raw API
objects, so a new rule (what counts as a production incident, which pipeline
is prod) can be applied without extracting again.

```bash
export GITLAB_URL=… GITLAB_APP_TOKEN=…
export JIRA_URL=…   JIRA_TOKEN=…     # Jira Data Center PAT, sent as Bearer
export GOCD_URL=…   GOCD_TOKEN=…     # GoCD PAT, sent as Bearer

jbang dora/DoraLocate.java --gitlab-project group/sub/project
jbang dora/JiraExtract.java --project ABC --out-dir extraction/project/jira
jbang dora/GocdExtract.java --pipeline project-build,project-deploy-prod --out-dir extraction/project/gocd
```

## DoraProject: the four measures for one project, now

```bash
jbang dora/DoraProject.java --gitlab-project group/sub/project \
    --gocd-pipeline project-deploy-prod --jira ABC
open extraction/project/dora/dora.html
```

It reads, over `--days` (90 by default):

- **GitLab**: the merge requests merged into the default branch, each with its
  commits (one call per MR, the `--max-mrs` most recent).
- **GoCD** (`--gocd-pipeline`, the pipeline(s) whose successful run *is* a
  production deploy): every run, and the project's commits it deployed, walking
  the upstream pipelines exactly as `GocdExtract` does.
- **Without GoCD**, the release tags of the default branch, when there are some
  in the period (`--release-tag-pattern`, `^v\d{8}` by default): each one is a
  deploy, see « Release tags » below. Without GoCD nor release tags, every merge
  into the default branch counts as a deploy, as Middleware does without CI.
- **Jira** (`--jira`): the issues created in the period whose type is one of
  `--incident-types` (`Incident,Bug` by default; the types seen are printed, to
  adjust). `--incident-jql` replaces the search: every issue it returns is an
  incident.

It writes three files in `--out-dir` (`extraction/<project>/dora` by default):

- `dora-donnees.json`: what was read. `--from dora-donnees.json` rebuilds the
  others with no call at all.
- `dora.html`: a self-contained page, no script and nothing external.
  - At the top, the four measures, each with its DORA 2023 band (elite, high,
    medium, low; the thresholds of DevLake's dashboard).
  - The rules applied.
  - Then the deploys, merge requests and incidents they are made of (with
    release tags, the features each tag delivered).
  - The JSON is embedded too.
- `middleware-import.sql`: the deploys and incidents for Middleware HQ (with
  release tags, the incidents only: the tags are not exported).

The page has the look of the pages of `viz/`, whose stylesheets it embeds. With `--site-root`, the
path from `dora.html` to the root of a site of those pages (`../../`), its banner also leads to the
overview and to the project's page there: `ci/build-project.sh` passes it, so that the DORA page of
a project analysed on GitLab Pages and its project page lead to each other.

The rules, also printed on the page:

| Measure | Rule |
|---|---|
| Deployment frequency | successful deploys per week (with release tags: tags per week) |
| Lead time for changes | median, from a commit's author date to the first successful deploy that carried it (with release tags: per feature and tag, from its last commit's author date to the tag; without GoCD nor tags: from an MR's first commit to its merge). A failed run retried without a new material carries nothing in GoCD's eyes: its commits go to the next successful run of the same pipeline |
| Change failure rate | deploys, successful or not, followed by at least one incident before the next deploy, over all deploys: Middleware's own rule, so both give the same figure |
| Time to restore | median, from an incident's creation to its Jira resolution date |

**What a deploy is, and which commits it deployed** (`--deploy-mapping`):

- `materials`: what the run embarked, upstream pipelines included, as above;
  without GoCD, each merge. Release tags are not read.
- `reachable`, « reached main »: for GoCD runs whose materials do not name the
  project's commits. Whatever is merged on the default branch before a
  successful run is deployed by it: each merge request goes to the first
  successful run scheduled at or after its merge. Its lead time runs from its
  first commit's author date to that run. A commit pushed without a merge
  request is not counted. Without GoCD, each merge.
- `merges`: `reachable` for a project whose merge requests are reviewed outside
  GitLab. The changes are the merge commits of the default branch (its
  first-parent history), not GitLab merge requests: each goes to the first
  successful run scheduled at or after it. It brings the commits its second
  parent reaches and its first does not, and its lead time runs from the oldest
  of their author dates to that run. A commit pushed straight to the branch is
  not counted (the console says how many). A `git pull` merge on the default
  branch counts as one merge carrying what it brought in. Without GoCD, each
  merge is a deploy. `auto` never picks it. Not tried on a real GitLab yet.
- `tags`: release tags, below. GoCD is then not read, even if given.
- `auto`, the default. With `--gocd-pipeline`: `materials`, or `reachable` when
  no run carries a commit of the project; tags are not even listed. Without it: `tags` when the period has at least one release tag on
  the default branch, otherwise each merge is a deploy. The console says which
  was applied.

**Release tags** (`--deploy-mapping tags`, or `auto` without GoCD). For a
project whose CI tags each release on the default branch, several times a day,
on a `ci(release): set release version …` commit followed by
`ci(release): set next SNAPSHOT version …`:

- **Deploy.** A tag whose name matches `--release-tag-pattern` (a regular
  expression searched in the name, `^v\d{8}` by default) and whose commit is on
  the default branch (its commits since 30 days before the period). Always
  successful. Its date is its creation: the tagger's date (`created_at` of the
  tags API, annotated tags only), otherwise the committer date of the tagged
  commit.
- **What it delivered.** The commits reachable from it and not from the previous
  release tag: GitLab's `compare?from=<previous>&to=<tag>&straight=false`, by
  commit SHA. The first tag of the period is compared to the last release tag
  before it; with none, its commits are those it reaches, committed in the
  period. Merge commits (two parents or more, merges of main into a branch
  included) and `ci(release):` commits are left out.
- **Features**, tag by tag:
  1. the Jira key of the title, read with
     `^(\w+)(\([^)]*\))?!?:\s*(\[([A-Z][A-Z0-9]+-\d+)\])?`
     (`feat(scope)!: [ABC-123] …`; a key elsewhere in the title is not read);
  2. otherwise the key of the branch whose merge into the default branch brought
     the commit: the commit is reachable from the merge's second parent and not
     from its first, and the merge is `Merge branch 'feature/ABC-123_…' into
     'main'` (or `bugfix/ABC-123_…`);
  3. otherwise a `feat:` or `fix:` is a feature alone, « sans story »; any other
     type (chore, test, refactor, docs, style, build, ci, perf, or no type) is
     not counted, and the page gives their number by type.

  A chore, test or refactor attached by 1 or 2 belongs to its feature. A
  feature shipped in pieces counts once per tag that delivers a piece.
- **Lead time**, per feature and tag: from the author date of the feature's last
  commit delivered by that tag (the latest author date) to the tag. The page
  shows beside it the same from the latest committer date. Median, as
  everywhere else.
- **Deployment frequency**: tags per week. **Change failure rate and time to
  restore** are unchanged: the Jira incidents, each after the last tag before
  it.
- **The page** has a « Tags de version » table: per tag, its date and the tag
  it is compared to, each feature with its commits, its last commit and both
  lead times, and the commits left out by type; tags with no work commit say
  so; then the totals.
- **Not exported**: `middleware-import.sql` says so and carries only the
  incidents.
- **Limits.** GitLab computes a compare in one block, with the file diffs and no
  paging. When it takes too long GitLab cuts it and says `compare_timeout`; a
  refused or cut compare marks the tag « (incomplet) ». Between two tags hours
  apart this should not happen, but it has not been tried on a real GitLab yet.
  Neither have the tags API's `created_at` for annotated tags, nor the
  `parent_ids` of compare commits.

How it is built (`cli/doraproject`), so that another deploy source, or a push
to DevLake's REST API, reuses it:

0. **The lead time** (`LeadTime`) is given to the command: what leaves, from
   when to when, and how the page words it. `LeadTimes.of` picks the default
   from the deploy source; another calculation is passed to the `DoraProject`
   constructor, with no option for it on the command line.

1. **A deploy source** (`Deploy.Source`) yields deploys: name, environment,
   date, deployed commit, repository, kind. `TagReader` is the one there is.
   A version file in another repository pointing to one of these tags would
   be another source of the same shape. GoCD stays on its own path: its runs
   carry the commits GoCD says they embarked, not one deployed commit.
2. **What each deploy delivered** (`DeliveryReader`): the compare of its commit
   to the previous deploy's, whatever the source.
3. **Features and lead times** (`DeliveredFeatures`), from the delivered
   commits only. The page reads this; DevLake would only need step 1.

### Apache DevLake

`devlake/README.md` runs a DevLake stack (Podman or Docker Compose, Helm on
OpenShift) and says where DevLake's formulas differ from ours. Feeding it our
deploys will go through its REST webhook API, from the shared deploy list
(step 1 above; issue #52).

### Importing into Middleware HQ

Middleware (open source, `middlewarehq/middleware`) has no import nor webhook
in its released versions: it reads deploys from GitHub Actions only and
incidents from revert MRs only (a `deployments-webhook` branch exists upstream,
unmerged since July 2025). Its database has room for other sources, so the
script writes there, in the most standard way available:

1. Link the GitLab project in Middleware as usual (Integrations → GitLab, then
   add the repository to a team). Middleware reads the MRs itself; the script
   refuses to run until the repository is there.
2. Run the script against Middleware's database, as often as needed (every row
   is inserted or updated, nothing deleted):

   ```bash
   psql "postgresql://postgres:postgres@localhost:5434/mhq-oss" -f middleware-import.sql
   # or, with the Docker image: docker exec -i middleware psql -U postgres -d mhq-oss < middleware-import.sql
   ```

What it writes: one deployment workflow per GoCD pipeline and one run per GoCD
run, and the repository's teams switched to workflow deploys; one incident
service per Jira project, attached to those teams, and one incident per issue.
Middleware reads a workflow's provider as an enum that knows only
`GITHUB_ACTIONS` and `CIRCLE_CI`, and syncs only the first: the workflow
declares `CIRCLE_CI`, its id (`gocd:<pipeline>`) and `meta` say where it comes
from. No Middleware sync touches these rows.

Checked against Middleware's schema (commit 844eb42) on PostgreSQL 16, read
back by Middleware's own analytics server: same deploy count, change failure
rate and time to restore as the page.

## DoraLocate: an exploratory aid

**Jira.** It reads the project's commits, merge requests (title, branch,
description) and branch names over `--days`, extracts every `ABC-123`-shaped
key, and ranks the prefixes. Each prefix is checked against Jira, which drops
look-alikes such as `UTF-8` or `ISO-8859`. If the GitLab Jira integration is
configured and readable (Maintainer), its project key is shown first. A
prefix cited in at least 5 % of commits gets an extraction command.

**GoCD.** Without admin rights, a pipeline's git repository is only visible in
its runs, so the first search reads one history page per visible pipeline and
saves an index (`extraction/gocd-index.json`, reused for a day, `--refresh-index`
to rebuild). It matches pipelines whose git URL has the project's path
(http and ssh forms alike), then follows dependency materials downstream:
build, then staging deploy, then prod deploy. Pipelines that never ran have no
known material and cannot be matched.

Both answers are suggestions to check by eye, project by project.

## JiraExtract

It takes every issue of the project(s) updated in the last `--days` (`--jql`
replaces the query), with all fields and the full changelog. If the search
truncates a changelog, the issue is fetched on its own.

- **`jira-tickets.csv`**: one row per issue. Type, status and status
  category, priority, resolution. Created, first in progress, last done and
  resolved dates, with resolution and cycle times in days. Components, fix and
  affected versions, labels, parent and epic. Then extra columns: every custom
  field whose name suggests environment, severity, impact, incident, cause or
  detection, plus any `--field` (id or name).
- **`jira-transitions.csv`**: every status change: issue, date, from, to, and
  the target's category (`new`, `indeterminate`, `done`). Authors are left out.
- **`jira-versions.csv`**: the project's versions with release dates, a
  possible cross-check for production releases.

It uses `/rest/api/2/search`, falling back to `/rest/api/latest/search`. Only
run against a fake so far: the first real run on Jira 11.3.10 is the test.

## GocdExtract

It reads every run scheduled in the last `--days` for the named pipelines,
plus all pipelines of each `--group`.

- **`gocd-runs.csv`**: one row per run.
  - Counter, label, scheduled time.
  - Automatic or forced trigger.
  - Outcome (`succès`, `échec`, `annulé`, `en cours`) and per-stage results.
  - Git repositories and upstream revisions.
  - The commits embarked: count, first and last commit dates, first commit → run time in hours.
  - The Jira keys found in their messages.
  - `plateforme_supposee` is a guess from words in the name (prod, recette, dev…): check it.
- **`gocd-stages.csv`**: one row per stage run.
  - Result, manual or automatic approval, rerun, start.
  - End and duration with `--durations`, which costs one more call per stage.
- **`gocd-commits.csv`**: every commit a run embarked, with the path it came by:
  - `direct`: a git material of the run itself;
  - `build/12`: arrived through that upstream run.

  When the previous prod deploy took `recette/3` and this one `recette/5`,
  the commits of `recette/4` and `recette/5` count. The same applies at every
  level down to git (`--max-upstream` bounds the calls per run). A forced
  rebuild with no new commit embarks nothing, which is what GoCD records.

Checked against a real GoCD 25.3.0 in Docker: a build → staging → prod chain,
with a manual prod stage and a failing deploy.

## Active projects and work types: `JiraExtract --activity`

A light run, for every project at once (no `--project`) or the ones given:

```bash
jbang dora/JiraExtract.java --activity            # created or resolved in 90 days, or in progress now
jbang dora/JiraExtract.java --activity --days 30 --project ABC,XYZ
```

One search (1000 tickets a page), five fields (project, type, status, created, resolution date), no
changelog: for 50 000 tickets, about 50 calls. The query is
`(created >= -90d OR resolved >= -90d OR statusCategory = "In Progress")`, never `updated`: a late
comment moves it. It writes `jira-tickets.csv` only (same columns; the cycle and status-change
columns stay empty, and there is no `jira-transitions.csv` or `jira-versions.csv`). A ticket done
without a resolution has no date here: Jira only dates what has a resolution.

`viz/projet.html` reads that file (drop it with the other CSVs; the page sees tickets, sprints and
transitions as typed objects from `viz/source-csv.js`, see the top of `viz/source.js`). With no project selected it lists
the **active** projects (at least 5 tickets created or finished in the window, adjustable), each with
what comes in, what goes out and what is in progress now, and a bar per ticket family; hovering the bar
gives the count per ticket type. The estimated cycle is work in progress divided by throughput
(Little's law): lots in progress for few finished is work started and not finished. On a project's
page, a Jira section (the Jira project is picked by hand and remembered; the link to GitLab is not in
any CSV) shows the same, the share of each family (functional, technical, fix, other: guessed from the
type name, see `Jira.classify` in `viz/jira.js`) and, when the CSV comes from the full extraction, the
cycle time (first "in progress" to last close). Sub-tasks and epics are not counted. The slider narrows
the window in the page, counting tickets finished or created in it.

## How teams work: `JiraExtract --process`, and the project page

`--activity` stays the cheap overview. `--process` answers « how does each team work »: flow, sprints,
delivery, hygiene. Like `--activity` it runs one search over all projects (never `updated`), then adds
calls for the **active** projects only (at least `--min-active` tickets, 5 by default, created or
resolved in the window).

| Mode | Calls (50 000 tickets, 40 projects, 15 active) | Writes |
|---|---|---|
| `--activity` | ~50 searches (1000 per page, 5 fields) | `jira-tickets.csv` |
| `--process` | ~50 searches, now with fixVersions, parent, Epic Link, Sprint and story points; then per active project: 1 boards call, 1 versions call, 1-2 sprint pages per scrum board whose sprints lack dates in the ticket field; plus `/field` once | `jira-tickets.csv` (+ `points`, `nb_sprints`, `sprint_ids`), `jira-projets.csv`, `jira-sprints.csv`, `jira-versions.csv` |
| `--process --history` | the above, then 1 search per 100 tickets resolved in the window or in progress now, active projects only (changelog), +1 call per ticket whose changelog the search truncates, +1 `/status` | also `jira-transitions.csv` |
| no flag | one search per 100 tickets of the given projects, with changelog | full extraction, see above |

```bash
jbang dora/JiraExtract.java --process --history --days 90 --out-dir extraction/jira
```

**Fields are found by schema, not by id**: `/rest/api/2/field`, custom `com.pyxis.greenhopper.jira:gh-sprint`
(Sprint), `…:gh-epic-link` (Epic Link), `…:jsw-story-points` or, failing that, a numeric custom field
named like « Story Points ». A missing field leaves its column empty and is printed; the page then says
« not read », never zero. The Sprint value is parsed from the Data Center text
(`…Sprint@1a[id=7,rapidViewId=3,state=CLOSED,name=…,startDate=…,endDate=…]`, names and goals may contain
commas) or from a JSON object; an unreadable sprint is ignored.

**New files**

| File | Columns |
|---|---|
| `jira-tickets.csv` (`--process`) | the usual ones, then `points`, `nb_sprints`, `sprint_ids` (ids joined by `\|`); `versions_corrigees`, `parent`, `epic` are now filled; `mis_a_jour_le` stays empty |
| `jira-projets.csv` | `projet`, `type_tableau` (scrum, kanban, simple, mixte, inconnu), `tableaux`, `remarque` (why unknown: no Jira Software, no permission) |
| `jira-sprints.csv` | `sprint_id`, `sprint`, `etat`, `debut_le`, `fin_le`, `termine_le`, `tableau`, `source` (`champ` or `agile`; the agile API wins for dates) |
| `jira-versions.csv` | as before, for active projects |
| `jira-transitions.csv` | as before (`cle`, `le`, `de`, `vers`, `categorie_vers`), for resolved or in-progress tickets of active projects |

The agile API (`/rest/agile/1.0/board?projectKeyOrId=`, `/board/{id}/sprint`) needs Jira Software; a 404
or 403 is reported and written as `inconnu`, the extraction goes on.

### The structure file (optional)

`jira-structure.yaml`, dropped with the CSVs into `viz/projet.html`, maps status names to generic stages
(`todo`, `doing`, `review`, `test`, `waiting`, `done`), says which ticket types are work, and which
stages start and end the cycle. Example with every key: `dora/jira-structure.example.yaml`. Per-project
entries add to `default`; a status not listed falls back to Jira's category (new = todo, indeterminate =
doing, done = done). The metric code reads stages only, never a status name (`viz/jira-metrics.js`);
`viz/jira-signals.js` holds the signals and their default thresholds, editable in the page (kept in the
browser, « Régler les seuils »). `node viz/jira-metrics.check.js` checks the pure functions, and `node viz/source-csv.check.js` the reading
of the CSV files (the only place that knows their columns).

### Reading the project page (`#j:KEY`, click a project in the overview)

Everything is a hint to discuss with the team, never a verdict. The window slider applies throughout.

- **Flux**: created vs resolved per week (the stock grows when blue stays above green); WIP in weeks of
  throughput (Little's law); share of corrections among created tickets (maintenance vs development);
  age of tickets in progress, oldest 10 listed (without history the age runs from creation, so it is a
  maximum); closures per weekday and the share on the busiest day (lots rather than flow). With
  history: cycle median, p85 and p85/median (long tail), time per status (where tickets wait),
  tickets resolved without ever being in progress (board filled after the fact), reopen rate.
  Limit: a ticket reopened and not yet closed again is outside the history query, so the reopen rate is a
  minimum.
- **Sprint**: tickets in two sprints or more (carry-over), sprint length and regularity, share of a
  sprint's tickets resolved within the sprint (12 h tolerance), share of those closed in the last 2
  days. Needs `--process`; dates from the field, else the agile API.
- **Livraison**: versions released in the window and tickets per version (one big release, or
  continuous), gap between releases, tickets per epic, age of open epics. Limit: an epic with no
  ticket created, resolved or in progress in the window is not in the extraction.
- **Hygiène**: tickets created without estimate or without epic/parent, resolved without fixVersion. A
  field nobody ever fills in that project is shown as « never used », not as a failing.
- **Signaux** group these under four headings; each states the figure and its threshold.

**Guesses, to check on a real Jira**: the Data Center sprint text format; that the agile API answers with
the PAT; the schema of the story-points field on your instance; that `parent` holds an epic or
sub-task parent on Jira 11; nothing here has run against a real Jira, only against hand-written
fixtures (`src/test/resources/fixtures/jira-handmade/process/`).
