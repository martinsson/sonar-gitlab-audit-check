Hand-written from the Jira Server / Data Center REST v2 and Jira Software agile (`/rest/agile/1.0`)
response shapes, not captured from any instance; projects, ids and values are synthetic. The Sprint
field is the Data Center text form (`com.atlassian.greenhopper.service.sprint.Sprint@…[id=…]`) as it
is remembered, never seen on a real instance. `field.json`, `status.json` and `versions-ABC.json` are
the ones of `../extract`.

- `search-process.json`: the light-plus search, five tickets in three projects (QUIET has one only).
- `search-history.json`: the same search with `expand=changelog` for ABC and XYZ.
- `boards-ABC.json` (scrum), `boards-XYZ.json` (kanban); `sprints-board-3-0.json` and
  `sprints-board-3-2.json` are the two pages of the scrum board's sprints.
