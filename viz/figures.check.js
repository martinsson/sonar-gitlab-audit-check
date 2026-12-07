/*
 * Vérifie à la main les chiffres clés (figures.js) : node viz/figures.check.js
 * Sans cadre de test : un assert qui échoue arrête le script avec un code non nul.
 */
const assert = require('node:assert/strict');
const Figures = require('./figures.js');

const paired = r => r.confiance === 'exact';
const row = (confiance, alertStatus, daysSinceAnalysis) =>
  ({ confiance, sonar: confiance === 'exact' ? { alertStatus, daysSinceAnalysis } : null });
const values = d => Figures.headline(d, paired).map(f => f.value);

const gitlab = [{ excluded: null }, { excluded: null }, { excluded: 'archivé' }, { excluded: 'liste d\'exclusion' }];
const croisement = [row('exact', 'OK', 3), row('exact', 'ERROR', 200), row('exact', null, null), row('none')];

// 2 actifs sur 3 ; 3 appariés sur 4 ; 1 récent sur 4 ; 1 gate réussie sur les 2 qui en ont une
assert.deepEqual(values({ gitlab, croisement }), [2, 75, 25, 50]);
assert.equal(Figures.headline({ gitlab, croisement }, paired)[0].detail, 'sur 3, hors liste d\'exclusion');

// Un fichier absent n'est pas un zéro
assert.deepEqual(values({ gitlab: null, croisement: null }), [null, null, null, null]);
assert.equal(Figures.headline({ croisement }, paired)[0].needs, 'gitlab');

// Rien à compter, ou aucune date : pas de pourcentage
assert.deepEqual(values({ gitlab, croisement: [] }), [2, null, null, null]);
assert.deepEqual(values({ gitlab, croisement: [row('exact', 'OK', null)] }), [2, 100, null, 100]);

console.log('figures.check.js : OK');
