Viz.add({
  id: 'treemap',
  title: 'Carte du parc',
  help: 'Surface = commits sur la fenêtre GitLab, regroupés par namespace. Couleur = quality gate Sonar ; '
      + 'gris foncé = aucun projet Sonar apparié, c\'est-à-dire de l\'activité que Sonar ne voit pas.',
  needs: ['croisement'],
  spec(d, h) {
    const nodes = [{ id: '/', parent: null, name: '' }];
    const seen = new Set(['/']);
    for (const r of d.croisement) {
      const parts = r.projet.split('/');
      let parent = '/';
      for (let i = 1; i < parts.length; i++) {
        const id = parts.slice(0, i).join('/');
        if (!seen.has(id)) { seen.add(id); nodes.push({ id, parent, name: parts[i - 1] }); }
        parent = id;
      }
      nodes.push({
        id: r.projet + '#', parent, name: parts[parts.length - 1], projet: r.projet,
        size: Math.max(1, r.gitlab.commitsWindow || 0),
        statut: !h.paired(r) ? 'non apparié' : ({ OK: 'gate OK', ERROR: 'gate en échec', WARN: 'gate en alerte' }[r.sonar && r.sonar.alertStatus] || 'sans gate'),
        cle: r.sonar && r.sonar.key || '', ncloc: r.sonar && r.sonar.ncloc || '', commits: r.gitlab.commitsWindow || '',
        ...h.links(r.projet, h.paired(r) && r.sonar ? r.sonar.key : null),
      });
    }
    return {
      $schema: 'https://vega.github.io/schema/vega/v5.json',
      width: 1000, height: 600, padding: 2, autosize: { type: 'fit-x', contains: 'padding' },
      // La largeur de la carte, et de nouveau quand elle change.
      signals: [{ name: 'width', init: 'containerSize()[0] || 1000',
                  on: [{ events: 'window:resize', update: 'containerSize()[0] || width' }] }],
      data: [
        { name: 'tree', values: nodes, transform: [
          { type: 'stratify', key: 'id', parentKey: 'parent' },
          { type: 'treemap', field: 'size', sort: { field: 'value', order: 'descending' },
            method: 'squarify', paddingInner: 1, paddingTop: 16, paddingOuter: 2, size: [{ signal: 'width' }, { signal: 'height' }] },
        ] },
        { name: 'groups', source: 'tree', transform: [{ type: 'filter', expr: 'datum.children && datum.depth > 0' }] },
        { name: 'leaves', source: 'tree', transform: [{ type: 'filter', expr: '!datum.children' }] },
      ],
      scales: [{ name: 'color', type: 'ordinal',
        domain: ['gate OK', 'gate en alerte', 'gate en échec', 'sans gate', 'non apparié'],
        range: ['gate-ok', 'gate-warn', 'gate-error', 'gate-none', 'gate-unmatched'].map(n => Theme.color(n)) }],
      legends: [{ fill: 'color', title: 'statut', orient: 'right' }],
      marks: [
        // Les positions sont dans `update` : elles suivent la largeur.
        { type: 'rect', from: { data: 'groups' }, encode: {
            enter: { fill: { value: Theme.color('treemap-fill') }, stroke: { value: Theme.color('treemap-stroke') },
                     cornerRadius: { value: 4 },
                     tooltip: { signal: "{'namespace': datum.id, 'commits': datum.value}" } },
            update: { x: { field: 'x0' }, y: { field: 'y0' }, x2: { field: 'x1' }, y2: { field: 'y1' } } } },
        { type: 'text', from: { data: 'groups' }, encode: {
            enter: { text: { field: 'name' }, fontSize: { value: 11 }, fontWeight: { value: 'bold' },
                     fill: { value: Theme.color('treemap-label') } },
            update: { x: { signal: 'datum.x0 + 4' }, y: { signal: 'datum.y0 + 12' },
                      limit: { signal: 'datum.x1 - datum.x0 - 8' } } } },
        { type: 'rect', from: { data: 'leaves' }, encode: {
            enter: { fill: { scale: 'color', field: 'statut' }, stroke: { value: Theme.color('card') },
                     cornerRadius: { value: 3 },
                     href: { field: 'href' }, cursor: { signal: "datum.href ? 'pointer' : 'default'" },
                     tooltip: { signal: "{'projet': datum.projet, 'statut': datum.statut, 'commits': datum.commits, 'clé Sonar': datum.cle, 'lignes de code': datum.ncloc"
                       + (h.linkTooltip().length ? ", 'clic': datum.clic" : '') + '}' } },
            hover: { fillOpacity: { value: 0.7 } },
            update: { x: { field: 'x0' }, y: { field: 'y0' }, x2: { field: 'x1' }, y2: { field: 'y1' },
                      fillOpacity: { value: 1 } } } },
        { type: 'text', from: { data: 'leaves' }, interactive: false, encode: {
            enter: { text: { field: 'name' }, fontSize: { value: 11 }, fill: { value: Theme.color('on-fill') } },
            update: { x: { signal: 'datum.x0 + 5' }, y: { signal: 'datum.y0 + 14' },
                      limit: { signal: 'datum.x1 - datum.x0 - 8' },
                      opacity: { signal: 'datum.y1 - datum.y0 > 16 ? 1 : 0' } } } },
      ],
    };
  },
});
