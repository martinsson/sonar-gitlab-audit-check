Viz.add({
  id: 'fleches',
  title: 'Dérive de la densité d\'issues',
  help: 'Chaque flèche va de la densité estimée en début d\'historique Sonar à la densité actuelle. '
      + 'Rouge = le code se charge, vert = il s\'allège. Le point de départ est reconstitué depuis la pente '
      + '(pente de la densité × durée de l\'historique) : un ordre de grandeur, pas une mesure. '
      + 'Les quelques densités extrêmes sont posées sur le bord haut ; molette = zoom vertical, double-clic = revenir.',
  needs: ['croisement'],
  spec(d, h) {
    const values = d.croisement.filter(h.paired).map(r => {
      const now = h.density(r.sonar);
      const pct = r.sonar ? r.sonar.violationsPerKlocSlopePctPerMonth : null;
      const months = ((r.sonar && r.sonar.trendDays) || 0) / 30;
      if (now === null || pct === null || !months) return null;
      return {
        projet: r.projet, ns: h.ns(r.projet),
        churn: r.gitlab.linesChanged,
        avant: Math.max(0, now * (1 - pct / 100 * months)), maintenant: now,
        pente: pct, sens: pct > 0 ? 'se charge' : 's\'allège', ...h.links(r.projet, r.sonar.key),
      };
    }).filter(v => v && v.churn > 0);
    if (!values.length) return null;
    const tooltip = [
      { field: 'projet' }, { field: 'ns', title: 'namespace' },
      { field: 'avant', title: 'issues/kLOC avant (estimé)', format: '.1f' },
      { field: 'maintenant', title: 'issues/kLOC maintenant', format: '.1f' },
      { field: 'pente', title: '% par mois', format: '+.1f' }, { field: 'churn', title: 'lignes modifiées' },
      ...h.linkTooltip(),
    ];
    const href = { field: 'href' };
    const x = { field: 'churn', type: 'quantitative', scale: { type: 'log' },
                axis: h.logAxis('lignes modifiées sur la fenêtre GitLab') };
    const cap = h.cap(values.flatMap(v => [v.avant, v.maintenant]));
    const yScale = { clamp: true, ...(cap !== null ? { domain: [0, cap] } : {}) };
    const color = { field: 'sens', type: 'nominal', title: null,
                    scale: { domain: ['se charge', 's\'allège'], range: [Theme.color('chart-bad'), Theme.color('chart-good')] } };
    return {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container', height: 460, data: { values },
      layer: [
        { params: [{ name: 'zoom', select: { type: 'interval', encodings: ['y'] }, bind: 'scales' }],
          mark: { type: 'rule', strokeWidth: 2, clip: true },
          encoding: { x, y: { field: 'avant', type: 'quantitative', title: 'issues / kLOC', scale: yScale },
                      y2: { field: 'maintenant' }, color, tooltip, href } },
        { mark: { type: 'point', filled: true, size: 90, clip: true },
          encoding: { x, y: { field: 'maintenant', type: 'quantitative' }, color, tooltip, href,
                      shape: { field: 'sens', type: 'nominal', legend: null,
                               scale: { domain: ['se charge', 's\'allège'], range: ['triangle-up', 'triangle-down'] } } } },
      ],
    };
  },
});
