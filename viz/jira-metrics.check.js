/*
 * Vérifie à la main les fonctions pures de jira-structure.js, jira-metrics.js et jira-signals.js :
 *   node viz/jira-metrics.check.js
 * Sans cadre de test (la page n'en a pas) : un assert qui échoue arrête le script avec un code non nul.
 */
const assert = require('node:assert/strict');
const S = require('./jira-structure.js');
const M = require('./jira-metrics.js');
const G = require('./jira-signals.js');

// ── Structure ──
const parsed = S.parse(`# commentaire
default:
  ignore_types: [Epic, "Sous-tâche"]
projects:
  ABC:
    board: scrum
    stages:
      review: ["En revue"]
      waiting:
        - Bloqué
    cycle:
      start: [doing]
`);
const abc = S.forProject(parsed, 'ABC');
assert.equal(abc.board, 'scrum');
assert.equal(S.stageOf(abc, 'en revue', 'indeterminate'), 'review');
assert.equal(S.stageOf(abc, 'Bloqué', 'indeterminate'), 'waiting');
assert.equal(S.stageOf(abc, 'Inconnu', 'new'), 'todo');
assert.equal(S.stageOf(S.forProject(null, 'X'), 'Foo', 'done'), 'done');
assert.equal(S.isWork(abc, 'Epic', false), false);
assert.equal(S.isWork(abc, 'Story', false), null);
assert.deepEqual([...abc.cycleStart], ['doing']);

// ── Données : 3 tickets, un sprint, une réouverture (les objets du modèle de source.js) ──
const ms = t => Date.parse(t.replace(' ', 'T'));
const row = (key, o) => ({ key, projet: 'ABC', type: 'Story', subtask: false, status: 'Done', statusCategory: 'done',
  created: ms('2026-03-01 09:00:00'), finished: null, resolved: null, cycleDays: null, resolutionDays: null,
  points: null, epic: null, parent: null, sprintIds: [], fixVersions: [], ...o });
const rows = [
  row('ABC-1', { resolved: ms('2026-03-10 12:00:00'), points: 3, sprintIds: ['1', '2'], fixVersions: ['1.0'] }),
  row('ABC-2', { resolved: ms('2026-03-10 15:00:00'), sprintIds: ['2'] }),
  row('ABC-3', { status: 'In Progress', statusCategory: 'indeterminate', created: ms('2026-02-20 09:00:00') }),
  row('ABC-4', { type: 'Epic', status: 'In Progress', statusCategory: 'indeterminate', created: ms('2026-01-01 09:00:00') }),
];
rows.process = true;
const tickets = M.tickets(rows, parsed);
assert.equal(tickets.process, true);
assert.equal(tickets.filter(t => t.work).length, 3);
const end = M.end(tickets);
const tr = M.transitions([
  { key: 'ABC-1', at: ms('2026-03-02 09:00:00'), from: 'Open', to: 'In Progress', category: 'indeterminate' },
  { key: 'ABC-1', at: ms('2026-03-05 09:00:00'), from: 'In Progress', to: 'Done', category: 'done' },
  { key: 'ABC-1', at: ms('2026-03-06 09:00:00'), from: 'Done', to: 'Reopened', category: 'new' },
  { key: 'ABC-1', at: ms('2026-03-10 12:00:00'), from: 'Reopened', to: 'Done', category: 'done' },
  { key: 'ABC-2', at: ms('2026-03-10 15:00:00'), from: 'Open', to: 'Done', category: 'done' },
]);
const sprints = M.sprints([
  { id: '1', name: 'S1', state: 'closed', start: ms('2026-02-23 09:00:00'), end: ms('2026-03-06 17:00:00'), complete: null },
  { id: '2', name: 'S2', state: 'closed', start: ms('2026-03-09 09:00:00'), end: ms('2026-03-10 17:00:00'), complete: null },
]);
const m = M.analyse({ tickets: M.subset(tickets, 'ABC'), win: { days: 30 }, end, structure: abc, transitions: tr, sprints,
  versions: [{ name: '1.0', released: true, date: ms('2026-03-10') }], board: 'scrum' });

assert.equal(m.flow.resolved, 2);
assert.equal(m.flow.wip, 1);
assert.equal(m.flow.ages.n, 1);
assert.equal(m.flow.bursts.busiest.n, 2);
assert.equal(m.flow.bursts.busiestShare, 1);
assert.equal(m.sprint.carryOver.n, 1);                   // ABC-1 est dans deux sprints
assert.equal(m.sprint.sprints.length, 2);
assert.equal(m.history.reopen.n, 1);                     // ABC-1 rouvert
assert.equal(m.history.noProgress.n, 1);                 // ABC-2 jamais « en cours »
assert.equal(Math.round(m.history.cycle.median), 8);     // 2 mars → 10 mars
assert.ok(!m.history.statuses.some(s => s.stage === 'done'));
assert.equal(m.delivery.versions.released.length, 1);
assert.equal(m.hygiene.points.unused, false);

// ── Signaux : un seuil franchi parle, un seuil réglé plus haut se tait ──
const fmt = { n: (x, d) => x.toFixed(d), pct: x => `${Math.round(x * 100)} %` };
const th = { ...G.defaults(), burst: 25, burstMin: 2 };
assert.ok(G.evaluate(m, th, fmt).some(s => s.id === 'bursts'));
assert.ok(!G.evaluate(m, { ...th, burstMin: 50 }, fmt).some(s => s.id === 'bursts'));

// ── Sans --process : pas de sprints ni d'hygiène, jamais zéro ──
const lightRows = rows.map(r => ({ ...r, points: null, sprintIds: [], fixVersions: [] }));
lightRows.process = false;
const light = M.tickets(lightRows, null);
assert.equal(light.process, false);
const ml = M.analyse({ tickets: M.subset(light, 'ABC'), win: { days: 30 }, end, structure: S.forProject(null, 'ABC'), transitions: null, sprints: null, versions: null });
assert.equal(ml.sprint, null);
assert.equal(ml.hygiene, null);
assert.equal(ml.history, null);
console.log('jira-metrics.check.js : OK');
