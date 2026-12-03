/*
 * Vérifie à la main les liens d'un projet (links.js) : node viz/links.check.js
 * Sans cadre de test : un assert qui échoue arrête le script avec un code non nul.
 */
const assert = require('node:assert/strict');
const Links = require('./links.js');

const inst = { gitlabUrl: 'https://gitlab.exemple.test/', sonarUrl: 'https://sonar.exemple.test',
               pipelineUrl: 'https://gitlab.exemple.test/outils/audit/-/pipelines/new?ref=main' };

// GitLab : chaque segment encodé, la barre finale de l'instance retirée
assert.equal(Links.gitlab(inst.gitlabUrl, 'equipe-x/projet'), 'https://gitlab.exemple.test/equipe-x/projet');
assert.equal(Links.gitlab(inst.gitlabUrl, 'équipe x/pro#jet'), 'https://gitlab.exemple.test/%C3%A9quipe%20x/pro%23jet');
assert.equal(Links.gitlab(inst.gitlabUrl, '/equipe-x/projet/'), 'https://gitlab.exemple.test/equipe-x/projet');
assert.equal(Links.gitlab(null, 'equipe-x/projet'), null);       // pas d'instance : pas de lien
assert.equal(Links.gitlab('', 'equipe-x/projet'), null);
assert.equal(Links.gitlab(inst.gitlabUrl, ''), null);            // pas de chemin : pas de lien
assert.equal(Links.gitlab(inst.gitlabUrl, null), null);
assert.equal(Links.gitlab('javascript:alert(1)', 'a/b'), null);  // seulement http(s)

// Sonar : la clé entière encodée (les : et les espaces aussi)
assert.equal(Links.sonar(inst.sonarUrl, 'org.exemple:demo'), 'https://sonar.exemple.test/dashboard?id=org.exemple%3Ademo');
assert.equal(Links.sonar(inst.sonarUrl, 'a&b=c'), 'https://sonar.exemple.test/dashboard?id=a%26b%3Dc');
assert.equal(Links.sonar(inst.sonarUrl, ''), null);
assert.equal(Links.sonar(inst.sonarUrl, null), null);
assert.equal(Links.sonar(undefined, 'org.exemple:demo'), null);

// Le pipeline : le formulaire prérempli, le chemin encodé en une valeur
assert.equal(Links.pipeline(inst.pipelineUrl, 'equipe-x/sous/projet'),
  'https://gitlab.exemple.test/outils/audit/-/pipelines/new?ref=main&var[AUDIT_PROJECT]=equipe-x%2Fsous%2Fprojet');
assert.equal(Links.pipeline('https://gitlab.exemple.test/a/-/pipelines/new', 'g/p'),
  'https://gitlab.exemple.test/a/-/pipelines/new?var[AUDIT_PROJECT]=g%2Fp');
assert.equal(Links.pipeline(null, 'g/p'), null);
assert.equal(Links.pipeline(inst.pipelineUrl, ''), null);

// forProject : seulement les liens qu'on sait construire, dans l'ordre
assert.deepEqual(Links.forProject(inst, 'g/p', 'k').map(l => l.id), ['gitlab', 'sonar', 'pipeline']);
assert.deepEqual(Links.forProject(inst, 'g/p', null).map(l => l.id), ['gitlab', 'pipeline']);
assert.deepEqual(Links.forProject(inst, null, 'k').map(l => l.id), ['sonar']);
assert.deepEqual(Links.forProject({}, 'g/p', 'k'), []);
assert.deepEqual(Links.forProject(null, 'g/p', 'k'), []);
assert.match(Links.forProject(inst, 'g/p', 'k', { key: true })[1].title, /candidat/);

// fields : le clic va à GitLab, sinon à Sonar ; rien sans lien
const f = Links.fields(inst, 'g/p', 'k');
assert.equal(f.href, 'https://gitlab.exemple.test/g/p');
assert.equal(f.lien_sonar, 'https://sonar.exemple.test/dashboard?id=k');
assert.match(f.clic, /GitLab/);
assert.equal(Links.fields({ sonarUrl: inst.sonarUrl }, 'g/p', 'k').href, 'https://sonar.exemple.test/dashboard?id=k');
const none = Links.fields({}, 'g/p', 'k');
assert.equal(none.href, null);
assert.equal(none.clic, null);
assert.deepEqual(Links.ofDatum({ projet: 'g/p', ...f }).map(l => l.id), ['gitlab', 'sonar', 'pipeline']);
assert.deepEqual(Links.ofDatum({ projet: 'ns' }), []);
assert.deepEqual(Links.ofDatum(null), []);

console.log('links.js : OK');
