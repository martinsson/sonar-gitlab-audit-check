// Combien de projets d'un coup ; le bouton « de plus » en ajoute autant.
const NON_APPARIES_MAX = 40;

Viz.add({
  id: 'non-apparies',
  title: 'Projets actifs sans projet Sonar',
  help: `Les projets les plus actifs que rien n'apparie à Sonar, ${NON_APPARIES_MAX} à la fois : du travail que Sonar ne voit pas, `
      + `ou une clé à retrouver à la main dans ${source.short('appariement')}. Couleur = la CI mentionne-t-elle Sonar. `
      + 'Seulement les projets de la sélection (croisement) ; la liste complète des dépôts actifs introuvables '
      + 'dans Sonar, avec recherche et filtres, est le tableau juste en dessous.',
  // Dans l'onglet Correspondance, au-dessus du tableau qui répond à la même question.
  place: 'correspondance-gitlab',
  needs: ['croisement'],
  step: NON_APPARIES_MAX,
  limit: NON_APPARIES_MAX,
  total: 0,
  spec(d, h) {
    const values = d.croisement
      .filter(r => !h.paired(r) && (r.gitlab.commitsWindow || 0) > 0)
      .map(r => ({
        projet: r.projet, commits: r.gitlab.commitsWindow, lignes: r.gitlab.linesChanged,
        confiance: r.confiance, sonar_ci: r.gitlab.ciSonar ? 'Sonar dans la CI' : 'pas de Sonar dans la CI',
        cle: r.gitlab.sonarKey || r.gitlab.pomKey || '', indice: r.candidatNom || r.nomsLibre || '',
        // Pas de lien Sonar : la clé lue n'est celle d'aucun projet Sonar sûr.
        ...h.links(r.projet, null),
      }))
      .sort((a, b) => b.commits - a.commits || (b.lignes || 0) - (a.lignes || 0));
    this.total = values.length;
    if (!values.length) return null;
    values.length = Math.min(values.length, this.limit);
    const seen = new Set();
    values.forEach(v => { v.libelle = h.short(v.projet, seen); });
    return {
      $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
      width: 'container', data: { values },
      mark: 'bar',
      encoding: {
        href: { field: 'href' },
        y: { field: 'libelle', type: 'nominal', sort: '-x', title: null, axis: { labelLimit: 360 } },
        x: { field: 'commits', type: 'quantitative', title: 'commits sur la fenêtre GitLab' },
        color: { field: 'sonar_ci', type: 'nominal', title: null,
                 scale: { domain: ['Sonar dans la CI', 'pas de Sonar dans la CI'], range: [Theme.color('series-2'), Theme.color('chart-bar')] } },
        tooltip: [{ field: 'projet' }, { field: 'commits' }, { field: 'lignes', title: 'lignes modifiées' },
                  { field: 'confiance' }, { field: 'cle', title: 'clé lue (CI ou pom)' },
                  { field: 'indice', title: 'candidat par le nom' }, ...h.linkTooltip()],
      },
    };
  },
});
