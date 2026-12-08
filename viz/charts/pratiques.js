// Les namespaces de moins de projets que ça sont regroupés sur une ligne « autres ».
const PRATIQUES_MIN = 3;

// Les pratiques en colonnes. Ajouter une colonne = ajouter une ligne ici.
const PRATIQUES = [
  ['branche protégée', r => r.branchProtected === true],
  ['push interdit (MR obligatoire)', r => r.pushLocked === true],
  ['MR fusionnées', r => (r.mergedMrs || 0) > 0],
  ['MR approuvées (≥ 50 %)', r => (r.approvedShare || 0) >= 0.5],
  ['pipeline ≥ 80 % vert', r => (r.successRate || 0) >= 0.8],
  ['Sonar dans la CI', r => r.ciSonar === true],
  ['clé Sonar lisible', r => !!(r.sonarKey || r.pomKey)],
  ['scan sécurité', r => r.ciSecurity === true],
  ['environnements déclarés', r => (r.environments || 0) > 0],
  ['plus d\'un auteur', r => (r.authorsWindow || 0) > 1],
  ['CODEOWNERS', r => (r.files || []).some(f => f.includes('CODEOWNERS'))],
  ['README', r => (r.files || []).some(f => f.includes('README'))],
];

Viz.add({
  id: 'pratiques',
  title: 'Pratiques par namespace',
  help: 'Part des projets analysés de chaque namespace qui suivent la pratique. Une vue d\'équipe, '
      + 'pas de projet. Le nombre entre parenthèses est l\'effectif ; les namespaces de moins de '
      + `${PRATIQUES_MIN} projets analysés sont regroupés dans « autres ». Les plus gros en haut.`,
  needs: ['pratiques'],
  spec(d, h) {
    const byNs = {};
    for (const r of d.pratiques) (byNs[h.ns(r.path)] ||= []).push(r);
    const groups = Object.entries(byNs).filter(([, rows]) => rows.length >= PRATIQUES_MIN)
      .sort((a, b) => b[1].length - a[1].length);
    const rest = Object.values(byNs).filter(rows => rows.length < PRATIQUES_MIN).flat();
    if (rest.length) groups.push(['autres', rest]);
    const values = [];
    for (const [ns, rows] of groups) {
      for (const [pratique, test] of PRATIQUES) {
        const n = rows.filter(test).length;
        values.push({ equipe: `${ns} (${rows.length})`, pratique, part: n / rows.length, n, total: rows.length });
      }
    }
    return {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container', height: { step: 36 }, data: { values },
      encoding: {
        x: { field: 'pratique', type: 'nominal', sort: PRATIQUES.map(p => p[0]), title: null,
             axis: { labelAngle: -35, labelLimit: 200, orient: 'top' } },
        y: { field: 'equipe', type: 'nominal', title: null, axis: { labelLimit: 300 },
             sort: groups.map(([ns, rows]) => `${ns} (${rows.length})`) },
      },
      layer: [
        { mark: { type: 'rect', cornerRadius: 6, stroke: Theme.color('card'), strokeWidth: 3 }, encoding: {
            color: { field: 'part', type: 'quantitative', title: 'part',
                     scale: { domain: [0, 1], range: [Theme.color('heat-low'), Theme.color('heat-high')] },
                     legend: { format: '.0%' } },
            tooltip: [{ field: 'equipe' }, { field: 'pratique' }, { field: 'n', title: 'projets' },
                      { field: 'total' }, { field: 'part', format: '.0%' }] } },
        { mark: 'text', encoding: {
            text: { field: 'part', format: '.0%' },
            color: { condition: { test: 'datum.part > 0.55', value: Theme.color('heat-high-fg') },
                     value: Theme.color('heat-low-fg') } } },
      ],
    };
  },
});
