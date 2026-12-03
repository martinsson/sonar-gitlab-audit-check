/*
 * Les liens d'un projet vers le monde extérieur, construits ici et nulle part ailleurs :
 *   - sa page dans GitLab        <gitlab_url>/<chemin>
 *   - son tableau de bord Sonar  <sonar_url>/dashboard?id=<clé>
 *   - le pipeline qui l'analyse  <formulaire « nouveau pipeline »>&var[AUDIT_PROJECT]=<chemin>
 *     (ci/audit-pages.yml : le job pages lance ci/build-project.sh sur ce seul projet)
 *
 * Les adresses des instances et du formulaire viennent de la source (source.instances(), lues dans
 * data/manifest.json que ci/build-pages.sh écrit depuis les variables de la CI). Il manque une
 * adresse, un chemin ou une clé : pas de lien, jamais un lien cassé.
 *
 * Page et Node : sans DOM sauf anchors(), donc `require('./links.js')` marche (links.check.js).
 */
const Links = {
  /** Une adresse d'instance utilisable : http(s), sans / final ; null sinon. */
  base(url) {
    const u = String(url || '').trim().replace(/\/+$/, '');
    return /^https?:\/\/[^/]/i.test(u) ? u : null;
  },

  /** Un chemin GitLab, chaque segment encodé : « équipe x/projet » → « %C3%A9quipe%20x/projet ». */
  encodePath(path) {
    return String(path).split('/').filter(Boolean).map(encodeURIComponent).join('/');
  },

  gitlab(gitlabUrl, path) {
    const base = this.base(gitlabUrl), p = path ? this.encodePath(path) : '';
    return base && p ? `${base}/${p}` : null;
  },

  sonar(sonarUrl, key) {
    const base = this.base(sonarUrl), k = String(key || '').trim();
    return base && k ? `${base}/dashboard?id=${encodeURIComponent(k)}` : null;
  },

  /**
   * Le formulaire « nouveau pipeline » du projet de l'audit, prérempli avec ce projet :
   * `pipelineUrl` est <CI_PROJECT_URL>/-/pipelines/new?ref=<branche par défaut>.
   */
  pipeline(pipelineUrl, path) {
    const url = this.base(pipelineUrl), p = String(path || '').replace(/^\/+|\/+$/g, '');
    if (!url || !p) return null;
    return `${url}${url.includes('?') ? '&' : '?'}var[AUDIT_PROJECT]=${encodeURIComponent(p)}`;
  },

  /**
   * Les liens d'un projet, ceux qu'on sait construire, dans l'ordre GitLab, Sonar, pipeline :
   * [{ id, label, title, href }]. `inst` : { gitlabUrl, sonarUrl, pipelineUrl } (source.instances()).
   * `candidate` : le chemin ou la clé n'est qu'un candidat, pas un appariement sûr ; le titre le dit.
   */
  forProject(inst, path, key, candidate = {}) {
    const i = inst || {};
    const note = c => (c ? ' (candidat, non confirmé)' : '');
    return [
      { id: 'gitlab', label: 'GitLab', href: this.gitlab(i.gitlabUrl, path),
        title: `Le dépôt ${path} dans GitLab${note(candidate.path)}` },
      { id: 'sonar', label: 'Sonar', href: this.sonar(i.sonarUrl, key),
        title: `Le projet ${key} dans Sonar${note(candidate.key)}` },
      { id: 'pipeline', label: 'Analyser', href: this.pipeline(i.pipelineUrl, path),
        title: `Lancer le pipeline d'analyse de ${path} seul (formulaire GitLab prérempli)${note(candidate.path)}` },
    ].filter(l => l.href);
  },

  /**
   * Les champs qu'un graphique ajoute à une valeur : `href` (le clic sur la marque : GitLab, sinon Sonar),
   * `lien_gitlab`, `lien_sonar`, `lien_pipeline` (le panneau au-dessus du graphique) et `clic` (l'infobulle).
   */
  fields(inst, path, key) {
    const ls = this.forProject(inst, path, key);
    const by = id => (ls.find(l => l.id === id) || {}).href || null;
    const first = ls.find(l => l.id !== 'pipeline');
    return {
      href: first ? first.href : null,
      lien_gitlab: by('gitlab'), lien_sonar: by('sonar'), lien_pipeline: by('pipeline'),
      clic: first ? `ouvre ${first.label} ; tous les liens du projet au-dessus du graphique`
        : ls.length ? 'les liens du projet au-dessus du graphique' : null,
    };
  },

  /** Les liens d'une valeur de graphique (Links.fields), au format de forProject. */
  ofDatum(d) {
    if (!d) return [];
    const p = d.projet || '';
    return [
      { id: 'gitlab', label: 'GitLab', href: d.lien_gitlab, title: `Le dépôt ${p} dans GitLab` },
      { id: 'sonar', label: 'Sonar', href: d.lien_sonar, title: 'Le projet dans Sonar' },
      { id: 'pipeline', label: 'Analyser', href: d.lien_pipeline,
        title: `Lancer le pipeline d'analyse de ${p} seul (formulaire GitLab prérempli)` },
    ].filter(l => l.href);
  },

  /** Les liens en éléments <a>, dans un <span class="links">, nouvel onglet et rel="noopener". */
  anchors(links) {
    const span = document.createElement('span');
    span.className = 'links';
    links.forEach((l, n) => {
      if (n) span.append(' · ');
      const a = document.createElement('a');
      a.href = l.href;
      a.textContent = l.label;
      a.title = l.title;
      a.target = '_blank';
      a.rel = 'noopener';
      span.append(a);
    });
    return span;
  },
};

if (typeof module !== 'undefined') module.exports = Links;
