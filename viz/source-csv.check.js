/*
 * Vérifie à la main la couche source CSV (source-csv.js) : la reconnaissance des fichiers par leurs
 * colonnes, et le typage de chaque jeu de données (virgule décimale, O/N, cellule vide = null, dates) :
 *   node viz/source-csv.check.js
 * Sans cadre de test : un assert qui échoue arrête le script avec un code non nul. Papa Parse n'est
 * pas installé ici : un lecteur CSV minimal le remplace pour le chemin loadTexts.
 */
const assert = require('node:assert/strict');
const CsvSource = require('./source-csv.js');
const { Cell } = CsvSource;

// ── Les cellules ──
assert.equal(Cell.num('12,5'), 12.5);
assert.equal(Cell.num('7'), 7);
assert.equal(Cell.num('0'), 0);              // un zéro mesuré reste zéro
assert.equal(Cell.num(''), null);            // une cellule vide n'est pas zéro
assert.equal(Cell.num('  '), null);
assert.equal(Cell.num(undefined), null);
assert.equal(Cell.num('n/a'), null);
assert.equal(Cell.bool('O'), true);
assert.equal(Cell.bool('true'), true);
assert.equal(Cell.bool('oui'), true);
assert.equal(Cell.bool('1'), true);
assert.equal(Cell.bool('N'), false);
assert.equal(Cell.bool('false'), false);
assert.equal(Cell.bool('0'), false);
assert.equal(Cell.bool(''), null);           // vide : ni oui ni non
assert.equal(Cell.str(''), null);
assert.equal(Cell.str('abc'), 'abc');
assert.deepEqual(Cell.list('1|2|'), ['1', '2']);
assert.equal(Cell.list(''), null);
// Les dates : heure locale de Jira, date seule, Sonar avec décalage, ISO de GitLab
assert.equal(Cell.time('2026-03-02 09:00:00'), new Date(2026, 2, 2, 9, 0, 0).getTime());
assert.equal(Cell.time('2026-03-10'), Date.UTC(2026, 2, 10));
assert.equal(Cell.time('2026-08-30T10:00:00+0200'), Date.UTC(2026, 7, 30, 8, 0, 0));
assert.equal(Cell.time('2026-08-30T10:00:00.000Z'), Date.UTC(2026, 7, 30, 10, 0, 0));
assert.equal(Cell.time(''), null);
assert.equal(Cell.time('pas une date'), null);

// ── La reconnaissance : par les colonnes, jamais par le nom du fichier ──
const kind = cols => CsvSource.recognize(cols);
assert.equal(kind(['id', 'path', 'name', 'selectionne', 'exclu']), 'gitlab');
assert.equal(kind(['path', 'ci_sonar', 'branche_protegee']), 'pratiques');
assert.equal(kind(['projet', 'methode_jointure', 'confiance', 'sq_key']), 'croisement');
assert.equal(kind(['key', 'date', 'violations', 'ncloc', 'sqale_debt_ratio']), 'historique');
assert.equal(kind(['key', 'name', 'analysisDate', 'ncloc']), 'sonar');
assert.equal(kind(['gauche_path', 'droite_key', 'confiance']), 'appariement');
assert.equal(kind(['sonar_key', 'gitlab_path', 'confiance']), 'etendu');
assert.equal(kind(['gitlab_path', 'commits_window', 'dans_selection', 'cle_lue', 'candidat_sonar']), 'gitlabSansSonar');
assert.equal(kind(['sonar_key', 'etat', 'raison', 'gitlab_candidat', 'confiance']), 'sonarSansGitlab');
assert.equal(kind(['cle', 'projet', 'type', 'cree_le', 'statut']), 'jira');
assert.equal(kind(['cle', 'le', 'de', 'vers', 'categorie_vers']), 'jiraTransitions');
assert.equal(kind(['sprint_id', 'sprint', 'etat', 'debut_le', 'fin_le']), 'jiraSprints');
assert.equal(kind(['projet', 'type_tableau', 'tableaux']), 'jiraBoards');
assert.equal(kind(['projet', 'version', 'livree', 'livree_le']), 'jiraVersions');
assert.equal(kind(['a', 'b']), null);

// ── Le typage de chaque jeu ──
const type = (k, rows, cols) => CsvSource.typeRows(k, rows, cols);

const [sonar, sonarEmpty] = type('sonar', [
  { key: 'a:b', name: 'B', analysisDate: '2026-08-30T10:00:00+0200', days_since_analysis: '3', ncloc: '12345', coverage: '82,5',
    new_coverage: '', is_main_branch: 'true', alert_status: 'OK', alm: 'gitlab', alm_repository: '42',
    violations_kloc_pente_pct_mois: '-2,5', tendance_jours: '30' },
  { key: 'never', name: 'Never', analysisDate: '', ncloc: '', coverage: '0,0' },
]);
assert.equal(sonar.analysisDate, Date.UTC(2026, 7, 30, 8, 0, 0));
assert.equal(sonar.daysSinceAnalysis, 3);
assert.equal(sonar.coverage, 82.5);
assert.equal(sonar.newCoverage, null);
assert.equal(sonar.isMainBranch, true);
assert.equal(sonar.almRepository, '42');          // un identifiant reste du texte
assert.equal(sonar.violationsPerKlocSlopePctPerMonth, -2.5);
assert.equal(sonar.trendDays, 30);
assert.equal(sonar.bugs, null);                   // colonne absente du fichier : null, pas undefined
assert.equal(sonarEmpty.analysisDate, null);
assert.equal(sonarEmpty.ncloc, null);
assert.equal(sonarEmpty.coverage, 0);             // 0,0 mesuré, pas absent

const [gl] = type('gitlab', [{ id: '7', path: 'g/p', archived: 'false', fork: 'true', mirror: '', commits_window: '', last_commit: '2026-06-15T10:00:00.000Z',
  selectionne: 'true', exclu: '', repo_size: '1048576', tronque: 'false' }]);
assert.equal(gl.id, '7');
assert.equal(gl.archived, false);
assert.equal(gl.fork, true);
assert.equal(gl.mirror, null);
assert.equal(gl.commitsWindow, null);             // « non mesuré » n'est pas « 0 commit »
assert.equal(gl.excluded, null);
assert.equal(gl.selected, true);
assert.equal(gl.lastCommit, Date.UTC(2026, 5, 15, 10, 0, 0));
assert.equal(gl.repoSize, 1048576);

const [pr] = type('pratiques', [{ path: 'g/p', branche_protegee: 'false', rouge_non_resolu: '1', taux_succes: '0,85', ttm_median_j: '2,5',
  fichiers: '.gitlab-ci.yml README.md', cle_sonar: '', cle_pom: 'a:b', lignes_modifiees: '' }]);
assert.equal(pr.branchProtected, false);
assert.equal(pr.unresolvedRed, true);
assert.equal(pr.successRate, 0.85);
assert.equal(pr.medianMergeDays, 2.5);
assert.deepEqual(pr.files, ['.gitlab-ci.yml', 'README.md']);
assert.equal(pr.sonarKey, null);
assert.equal(pr.pomKey, 'a:b');
assert.equal(pr.linesChanged, null);

const [paired, unpaired] = type('croisement', [
  { projet: 'g/p', methode_jointure: 'clé lue dans la CI', confiance: 'exact', gl_path: 'g/p', gl_commits_window: '23', gl_ci_sonar: 'true',
    gl_lignes_modifiees: '1500', gl_fichiers: '', sq_key: 'a:b', sq_name: 'B', sq_ncloc: '1000', sq_violations: '12', sq_alert_status: 'ERROR',
    issues_par_kloc_modifie: '-0,5', issues_par_commit: '' },
  { projet: 'g/q', methode_jointure: 'aucune', confiance: 'none', gl_commits_window: '4', sq_key: '', sq_ncloc: '' },
]);
assert.equal(paired.methode, 'clé lue dans la CI');
assert.equal(paired.sonar.key, 'a:b');
assert.equal(paired.sonar.ncloc, 1000);
assert.equal(paired.sonar.alertStatus, 'ERROR');
assert.equal(paired.gitlab.commitsWindow, 23);
assert.equal(paired.gitlab.ciSonar, true);
assert.equal(paired.gitlab.linesChanged, 1500);
assert.equal(paired.issuesParKlocModifie, -0.5);
assert.equal(paired.issuesParCommit, null);
assert.equal(unpaired.sonar, null);               // rien d'apparié : pas de côté Sonar
assert.equal(unpaired.gitlab.commitsWindow, 4);
assert.equal(unpaired.gitlab.linesChanged, null);

const [pair] = type('appariement', [{ gauche_path: 'g/p', droite_key: 'a:b', confiance: 'manuel', methode: 'à la main' }]);
assert.deepEqual(pair, { gitlabPath: 'g/p', sonarKey: 'a:b', confiance: 'manuel', methode: 'à la main' });
const [ext] = type('etendu', [{ sonar_key: 'a:b', sonar_name: 'B', gitlab_path: '', gitlab_id: '', confiance: 'none', score: '0,41', dans_selection: 'oui' }]);
assert.equal(ext.gitlabPath, null);
assert.equal(ext.score, 0.41);
assert.equal(ext.inSelection, true);
const [missingInSonar] = type('gitlabSansSonar', [{ gitlab_path: 'g/p', commits_window: '12',
  last_activity_at: '2026-08-30T10:00:00.000Z', dans_selection: 'false', ci_sonar: 'true', cle_lue: '',
  candidat_sonar: 'a:b', raison: 'x', lignes_modifiees: '' }]);
assert.equal(missingInSonar.commitsWindow, 12);
assert.equal(missingInSonar.lastActivityAt, Date.UTC(2026, 7, 30, 10, 0, 0));
assert.equal(missingInSonar.inSelection, false);
assert.equal(missingInSonar.ciSonar, true);
assert.equal(missingInSonar.keyRead, null);   // une clé non lue est absente, pas ''
assert.equal(missingInSonar.linesChanged, null);
const [missingInGitlab] = type('sonarSansGitlab', [{ sonar_key: 'a:b', etat: 'introuvable', raison: 'ambigu',
  gitlab_candidat: '', sq_analysisDate: '2026-08-30', sq_days_since_analysis: '', sq_ncloc: '900' }]);
assert.equal(missingInGitlab.state, 'introuvable');
assert.equal(missingInGitlab.gitlabCandidate, null);
assert.equal(missingInGitlab.analysisDate, Date.UTC(2026, 7, 30));
assert.equal(missingInGitlab.daysSinceAnalysis, null);
assert.equal(missingInGitlab.ncloc, 900);
const [pt] = type('historique', [{ key: 'a:b', date: '2026-08-30T10:00:00+0200', violations: '', ncloc: '900', sqale_debt_ratio: '7,19' }]);
assert.equal(pt.violations, null);
assert.equal(pt.ncloc, 900);
assert.equal(pt.sqaleDebtRatio, 7.19);
assert.equal(pt.date, Date.UTC(2026, 7, 30, 8, 0, 0));

// Jira : le fichier de --process porte les colonnes sprint_ids, points, versions
const ticket = { cle: 'ABC-1', projet: 'ABC', type: 'Story', sous_tache: 'N', statut: 'Done', categorie_statut: 'done',
  cree_le: '2026-03-01 09:00:00', termine_le: '', resolu_le: '2026-03-10 12:00:00', delai_cycle_j: '8,5', delai_resolution_j: '',
  points: '3', epic: '', parent: 'ABC-9', sprint_ids: '1|2', versions_corrigees: '1.0' };
const processCols = Object.keys(ticket);
const full = type('jira', [ticket, { ...ticket, cle: 'ABC-2', sous_tache: 'O', points: '', sprint_ids: '', versions_corrigees: '' }], processCols);
assert.equal(full.process, true);
assert.equal(full[0].subtask, false);
assert.equal(full[0].created, new Date(2026, 2, 1, 9).getTime());
assert.equal(full[0].finished, null);
assert.equal(full[0].resolved, new Date(2026, 2, 10, 12).getTime());
assert.equal(full[0].cycleDays, 8.5);
assert.equal(full[0].resolutionDays, null);
assert.equal(full[0].points, 3);
assert.equal(full[0].epic, null);
assert.equal(full[0].parent, 'ABC-9');
assert.deepEqual(full[0].sprintIds, ['1', '2']);
assert.deepEqual(full[0].fixVersions, ['1.0']);
assert.equal(full[1].subtask, true);
assert.equal(full[1].points, null);
assert.deepEqual(full[1].sprintIds, []);          // des listes, jamais null
assert.deepEqual(full[1].fixVersions, []);
const light = type('jira', [{ ...ticket, points: undefined, sprint_ids: undefined }], processCols.filter(c => !['points', 'sprint_ids', 'versions_corrigees'].includes(c)));
assert.equal(light.process, false);

const [tr] = type('jiraTransitions', [{ cle: 'ABC-1', le: '2026-03-02 09:00:00', de: 'Open', vers: 'Done', categorie_vers: 'done' }]);
assert.deepEqual(tr, { key: 'ABC-1', at: new Date(2026, 2, 2, 9).getTime(), from: 'Open', to: 'Done', category: 'done' });
const [sp] = type('jiraSprints', [{ sprint_id: '3', sprint: 'S3', etat: 'Active', debut_le: '2026-03-02 09:00:00', fin_le: '', termine_le: '' }]);
assert.equal(sp.id, '3');
assert.equal(sp.state, 'active');                 // en minuscules
assert.equal(sp.end, null);
const [ver] = type('jiraVersions', [{ projet: 'ABC', version: '1.0', livree: 'O', livree_le: '2026-03-10' }]);
assert.deepEqual(ver, { projet: 'ABC', name: '1.0', released: true, date: Date.UTC(2026, 2, 10) });
const [b1, b2] = type('jiraBoards', [{ projet: 'ABC', type_tableau: 'scrum' }, { projet: 'XYZ', type_tableau: 'inconnu' }]);
assert.equal(b1.board, 'scrum');
assert.equal(b2.board, null);

// ── Le chemin complet : du texte au modèle, avec un Papa minimal ──
globalThis.Papa = {
  parse(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim());
    const fields = lines[0].split(';');
    return { meta: { fields }, data: lines.slice(1).map(l => Object.fromEntries(l.split(';').map((v, i) => [fields[i], v]))) };
  },
};
const src = new CsvSource();
assert.equal(src.get().sonar, null);
assert.equal(src.get().jira, null);
assert.equal(src.dataset('croisement').loaded, false);
let changes = 0;
src.changed = () => { changes++; };
src.loadTexts([
  { name: 'inventaire-sonar.csv', text: '﻿key;name;analysisDate;ncloc\r\na:b;B;2026-08-30T10:00:00+0200;1000\r\n' },
  { name: 'inventaire-gitlab.csv', text: 'id;path;selectionne\n7;g/p;true\n' },
  { name: 'inconnu.csv', text: 'x;y\n1;2\n' },
  { name: 'jira-tickets.csv', text: 'cle;projet;type;cree_le\nABC-1;ABC;Story;2026-03-01 09:00:00\n' },
  { name: 'jira-sprints.csv', text: 'sprint_id;sprint;debut_le;fin_le\n1;S1;2026-03-01;2026-03-14\n' },
]);
assert.equal(changes, 1);                          // un seul « changed » par chargement
const m = src.get();
assert.equal(m.sonar[0].ncloc, 1000);              // le BOM n'a pas gâté la première colonne
assert.equal(m.gitlab[0].selected, true);
assert.equal(m.croisement, null);
assert.equal(m.jira.tickets.length, 1);
assert.equal(m.jira.tickets.process, false);
assert.equal(m.jira.sprints.length, 1);
assert.equal(m.jira.transitions, null);            // fichier absent : null, pas []
assert.equal(m.structure, null);
assert.deepEqual(
  { loaded: src.dataset('sonar').loaded, name: src.dataset('sonar').name, count: src.dataset('sonar').count },
  { loaded: true, name: 'inventaire-sonar.csv', count: 1 });
assert.equal(src.dataset('jiraTransitions').quiet, true);
assert.equal(src.short('croisement'), 'croisement.csv');
assert.ok(src.datasets().every(d => d.label && d.cmd));

// La structure Jira : un YAML, lu par jira-structure.js
src.loadTexts([{ name: 'jira-structure.yaml', text: 'projects:\n  ABC:\n    board: scrum\n' }]);
assert.equal(src.get().structure.file, 'jira-structure.yaml');
assert.equal(src.get().structure.parsed.projects.ABC.board, 'scrum');

// Deux projets analysés chacun dans son dossier : leurs fichiers Jira, chargés ensemble, s'additionnent
const two = new CsvSource();
two.loadTexts([
  { name: 'jira-tickets.csv', text: 'cle;projet;type;cree_le\nABC-1;ABC;Story;2026-03-01\nABC-2;ABC;Bug;2026-03-02\n' },
  { name: 'jira-transitions.csv', text: 'cle;le;de;vers;categorie_vers\nABC-1;2026-03-03;A faire;En cours;indeterminate\n' },
  { name: 'jira-tickets.csv', text: 'cle;projet;type;cree_le\nXYZ-1;XYZ;Story;2026-03-05\nABC-2;ABC;Story;2026-03-02\n' },
  { name: 'jira-transitions.csv', text: 'cle;le;de;vers;categorie_vers\nXYZ-1;2026-03-06;A faire;En cours;indeterminate\n' },
]);
const merged = two.get().jira;
assert.deepEqual(merged.tickets.map(t => t.key), ['ABC-1', 'ABC-2', 'XYZ-1']);  // pas de doublon
assert.equal(merged.tickets.find(t => t.key === 'ABC-2').type, 'Story');       // le dernier lu l'emporte
assert.equal(merged.tickets.process, false);
assert.equal(merged.transitions.length, 2);
assert.equal(two.dataset('jira').name, 'jira-tickets.csv, jira-tickets.csv');
// Un chargement suivant remplace, comme avant : redéposer un fichier ne double rien
two.loadTexts([{ name: 'jira-tickets.csv', text: 'cle;projet;type;cree_le\nABC-1;ABC;Story;2026-03-01\n' }]);
assert.equal(two.get().jira.tickets.length, 1);
// Les autres jeux : le dernier fichier du chargement l'emporte
two.loadTexts([
  { name: 'a.csv', text: 'id;path;selectionne\n1;g/a;true\n' },
  { name: 'b.csv', text: 'id;path;selectionne\n2;g/b;true\n' },
]);
assert.deepEqual(two.get().gitlab.map(g => g.path), ['g/b']);

// ── Les dossiers de projets ne font que combler le rapport d'ensemble, et seulement sur la fiche ──
const whole = [
  { name: 'pratiques.csv', text: 'path;ci_sonar;commits_window\ng/a;true;10\n' },
  { name: 'sonar-inventaire-historique.csv', text: 'key;date;violations\nk:a;2026-01-01;1\n' },
];
const folder = [
  { name: 'pratiques.csv', text: 'path;ci_sonar;commits_window\ng/a;false;99\ng/b;false;3\n' },
  { name: 'sonar-inventaire-historique.csv', text: 'key;date;violations\nk:a;2026-02-01;9\nk:b;2026-02-01;2\nk:b;2026-03-01;4\n' },
  { name: 'croisement.csv', text: 'projet;confiance\ng/b;none\n' },
];
const fiche = new CsvSource();
fiche.loadTexts(whole, folder, true);
assert.deepEqual(fiche.get().pratiques.map(r => [r.path, r.commitsWindow]), [['g/a', 10], ['g/b', 3]]);
assert.deepEqual(fiche.get().historique.map(r => [r.key, r.violations]), [['k:a', 1], ['k:b', 2], ['k:b', 4]]);
assert.deepEqual(fiche.get().croisement.map(r => r.projet), ['g/b']);   // le rapport n'en avait pas
// L'inventaire du rapport liste aussi les projets non mesurés : la ligne du dossier les remplace
const listed = new CsvSource();
listed.loadTexts(
  [...whole, { name: 'inventaire.csv', text: 'path;selectionne;commits_window\ng/a;true;10\ng/b;false;\n' }],
  [{ name: 'inventaire.csv', text: 'path;selectionne;commits_window\ng/a;true;99\ng/b;true;3\n' }], true);
assert.deepEqual(listed.get().gitlab.map(r => [r.path, r.commitsWindow]), [['g/a', 10], ['g/b', 3]]);
const overview = new CsvSource();
overview.loadTexts(whole, folder, false);
assert.deepEqual(overview.get().pratiques.map(r => r.path), ['g/a']);   // ses chiffres ne bougent pas
assert.equal(overview.get().croisement, null);

// ── Les adresses des instances : inconnues tant qu'aucun manifeste ne les donne ──
assert.deepEqual(new CsvSource().instances(), { gitlabUrl: null, sonarUrl: null, pipelineUrl: null });

// ── Un site sans rapport d'ensemble : les projets analysés sont connus au premier dessin ──
(async () => {
  const site = {
    'projets/index.json': { projects: ['g/a'] },
    'projets/g/a/manifest.json': { project: 'g/a', files: [], extras: ['rapport.txt'] },
  };
  globalThis.location = { protocol: 'https:' };
  globalThis.fetch = async url => ({ ok: url in site, json: async () => site[url] });
  const alone = new CsvSource();
  let atFirstDraw = null;
  alone.changed = () => { atFirstDraw = alone.projectAnalyses().map(a => a.path); };
  assert.equal(await alone.autoload(), null);  // pas de provenance sans rapport d'ensemble
  assert.deepEqual(atFirstDraw, ['g/a']);

  // ── La provenance dit combien d'entrées la liste d'exclusion du run avait ──
  site['data/manifest.json'] = { generated: '2026-01-05T06:00:00Z', exclusion_entries: 3, files: [] };
  assert.equal((await new CsvSource().autoload()).exclusionEntries, 3);
  delete site['data/manifest.json'].exclusion_entries;  // un manifeste d'avant : rien à dire
  assert.equal((await new CsvSource().autoload()).exclusionEntries, null);
  console.log('source-csv.check.js : OK');
})().catch(e => { console.error(e); process.exit(1); });
