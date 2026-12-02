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

// ── Données : 3 tickets, un sprint, une réouverture ──
const row = (cle, o) => ({ cle, projet: 'ABC', type: 'Story', sous_tache: 'N', statut: 'Done', categorie_statut: 'done',
  cree_le: '2026-03-01 09:00:00', resolu_le: '', points: '', nb_sprints: '0', sprint_ids: '', epic: '', versions_corrigees: '', ...o });
const rows = [
  row('ABC-1', { resolu_le: '2026-03-10 12:00:00', points: '3', nb_sprints: '2', sprint_ids: '1|2', versions_corrigees: '1.0' }),
  row('ABC-2', { resolu_le: '2026-03-10 15:00:00', nb_sprints: '1', sprint_ids: '2' }),
  row('ABC-3', { statut: 'In Progress', categorie_statut: 'indeterminate', cree_le: '2026-02-20 09:00:00' }),
  row('ABC-4', { type: 'Epic', statut: 'In Progress', categorie_statut: 'indeterminate', cree_le: '2026-01-01 09:00:00' }),
];
const tickets = M.tickets(rows, parsed);
assert.equal(tickets.process, true);
assert.equal(tickets.filter(t => t.work).length, 3);
const end = M.end(tickets);
const tr = M.transitions([
  { cle: 'ABC-1', le: '2026-03-02 09:00:00', de: 'Open', vers: 'In Progress', categorie_vers: 'indeterminate' },
  { cle: 'ABC-1', le: '2026-03-05 09:00:00', de: 'In Progress', vers: 'Done', categorie_vers: 'done' },
  { cle: 'ABC-1', le: '2026-03-06 09:00:00', de: 'Done', vers: 'Reopened', categorie_vers: 'new' },
  { cle: 'ABC-1', le: '2026-03-10 12:00:00', de: 'Reopened', vers: 'Done', categorie_vers: 'done' },
  { cle: 'ABC-2', le: '2026-03-10 15:00:00', de: 'Open', vers: 'Done', categorie_vers: 'done' },
]);
const sprints = M.sprints([
  { sprint_id: '1', sprint: 'S1', etat: 'closed', debut_le: '2026-02-23 09:00:00', fin_le: '2026-03-06 17:00:00' },
  { sprint_id: '2', sprint: 'S2', etat: 'closed', debut_le: '2026-03-09 09:00:00', fin_le: '2026-03-10 17:00:00' },
]);
const m = M.analyse({ tickets: M.subset(tickets, 'ABC'), win: { days: 30 }, end, structure: abc, transitions: tr, sprints,
  versions: [{ name: '1.0', released: true, date: M.time('2026-03-10') }], board: 'scrum' });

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
const light = M.tickets(rows.map(({ points, nb_sprints, sprint_ids, ...r }) => r), null);
assert.equal(light.process, false);
const ml = M.analyse({ tickets: M.subset(light, 'ABC'), win: { days: 30 }, end, structure: S.forProject(null, 'ABC'), transitions: null, sprints: null, versions: null });
assert.equal(ml.sprint, null);
assert.equal(ml.hygiene, null);
assert.equal(ml.history, null);
console.log('jira-metrics.check.js : OK');
