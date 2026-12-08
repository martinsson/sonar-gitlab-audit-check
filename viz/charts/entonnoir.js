Viz.add({
  id: 'entonnoir',
  title: 'Entonnoir de couverture',
  help: 'Combien de projets GitLab arrivent jusqu\'à une mesure Sonar récente. Chaque marche perdue est un constat. '
      + 'Échelle en racine carrée, pour que les dernières marches restent visibles à côté du parc entier. '
      + 'Les étapes ne sont pas strictement emboîtées : un projet peut être apparié sans que sa CI mentionne Sonar.',
  needs: ['gitlab'],
  uses: ['pratiques', 'croisement'],
  spec(d, h) {
    // La liste d'exclusion n'est pas une perte de l'entonnoir (figures.js).
    const parc = Figures.park(d.gitlab);
    const stages = [
      ['Projets GitLab (hors liste d\'exclusion)', parc.length],
      ['Non exclus (actifs, ni archive, ni fork, ni miroir)', parc.filter(r => !r.excluded).length],
      ['Sélectionnés pour l\'analyse fine', parc.filter(r => r.selected).length],
    ];
    if (d.pratiques) stages.push(['Sonar mentionné dans la CI', d.pratiques.filter(r => r.ciSonar).length]);
    if (d.croisement) {
      const paired = d.croisement.filter(h.paired);
      stages.push(['Appariés à un projet Sonar', paired.length]);
      stages.push([`Analysés dans les ${Figures.recentDays} derniers jours`, paired.filter(r => Figures.recent(r)).length]);
    }
    const top = stages[0][1] || 1;
    const values = stages.map(([etape, n], i) => ({
      ordre: i, etape, n, part: n / top,
      label: `${n}  (${Math.round(n / top * 100)} %)`,
    }));
    return {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container', height: { step: 38 }, data: { values },
      encoding: {
        y: { field: 'etape', sort: { field: 'ordre' }, title: null, axis: { labelLimit: 360 } },
        // Pas d'axe : chaque barre porte son nombre. La marge à droite est pour ce texte.
        x: { field: 'n', type: 'quantitative', axis: null, scale: { type: 'sqrt', domain: [0, top * 1.35] } },
        tooltip: [{ field: 'etape' }, { field: 'n' }, { field: 'part', format: '.0%', title: 'du total' }],
      },
      layer: [
        { mark: { type: 'bar', color: Theme.color('chart-bar'), height: { band: 0.72 } } },
        { mark: { type: 'text', align: 'left', dx: 8, fontWeight: 600 }, encoding: { text: { field: 'label' } } },
      ],
    };
  },
});
