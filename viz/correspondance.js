/*
 * L'onglet « Correspondance » : deux listes complètes de ce que les graphiques ne peuvent pas montrer,
 * parce qu'ils partent de ce qui est trouvé des deux côtés. Un graphique peut s'y tracer au-dessus d'un
 * tableau (`place` dans Viz.add) : « Projets actifs sans projet Sonar » montre les plus actifs, le
 * tableau en dessous la liste complète.
 *
 *   - les dépôts GitLab actifs qu'aucun projet Sonar ne désigne sûrement ;
 *   - les projets Sonar qu'aucun dépôt GitLab ne porte.
 *
 * Des tableaux HTML, pas des graphiques : tout le texte se cherche avec Ctrl+F dans les lignes
 * affichées, et la zone de recherche filtre toutes les lignes, affichées ou non. Les lignes sont celles
 * du modèle de la source (source.js), pas des cellules de CSV : les dates et les booléens sont mis en
 * forme ici, pour l'œil.
 */
const Correspondance = {
  PAGE: 100,

  /** Un booléen du modèle, pour l'œil : oui, non, ou rien quand la cellule était vide. */
  yesNo(v) { return v === null || v === undefined ? '' : v ? 'oui' : 'non'; },

  /** Une valeur du modèle en texte : l'absent est vide. */
  text(v) { return v === null || v === undefined ? '' : String(v); },

  /**
   * Une colonne : `label` et `hint` (l'infobulle) disent ce qu'elle contient ; `get(ligne)` rend le texte
   * affiché, cherché et trié ; `num: true` trie par la valeur numérique, `sort(ligne)` par une autre clé ;
   * `render(ligne)`, facultatif, rend un nœud à afficher à la place du texte (les liens).
   */
  gitlabColumns() {
    const t = this.text, yn = this.yesNo;
    return [
      { id: 'path', label: 'Dépôt GitLab', hint: 'Chemin du dépôt dans GitLab', get: r => t(r.gitlabPath) },
      this.linksColumn(r => Links.forProject(source.instances(), r.gitlabPath, r.candidate, { key: true }),
        'Le dépôt dans GitLab, le projet Sonar candidat (s\'il y en a un) et le pipeline qui analyse ce dépôt seul'),
      { id: 'commits', label: 'Commits', num: true, get: r => t(r.commitsWindow), sort: r => r.commitsWindow,
        hint: 'Commits humains (hors robots) sur la fenêtre d\'analyse' },
      { id: 'activity', label: 'Dernière activité', get: r => H.day(r.lastActivityAt), sort: r => r.lastActivityAt,
        hint: 'Dernière activité du dépôt, selon GitLab' },
      { id: 'selection', label: 'CI et pom lus', get: r => yn(r.inSelection),
        hint: 'Dans la sélection de l\'analyse approfondie. « oui » : la CI et le pom du dépôt ont été lus pour y '
            + 'chercher une clé Sonar. « non » : seuls les noms et la liaison DevOps de Sonar ont pu le trouver, '
            + 'donc « introuvable » y est moins sûr' },
      { id: 'ci', label: 'CI mentionne Sonar', get: r => yn(r.ciSonar),
        hint: 'Le fichier de CI du dépôt parle de Sonar (lu seulement si le dépôt est dans la sélection)' },
      { id: 'key', label: 'Clé lue', get: r => t(r.keyRead),
        hint: 'Clé Sonar déclarée dans la CI ou le pom du dépôt. Si elle est renseignée et qu\'aucun projet '
            + 'Sonar ne la porte, c\'est un vrai manque' },
      { id: 'candidate', label: 'Candidat Sonar', get: r => t(r.candidate),
        hint: 'Projet Sonar probable mais non sûr, à confirmer ou rejeter dans appariement.csv' },
      { id: 'reason', label: 'Raison', get: r => t(r.reason),
        hint: 'Pourquoi aucun projet Sonar n\'a été trouvé pour ce dépôt' },
    ];
  },

  sonarColumns() {
    const t = this.text;
    return [
      { id: 'key', label: 'Clé Sonar', hint: 'Clé du projet dans Sonar', get: r => t(r.sonarKey) },
      { id: 'name', label: 'Nom', hint: 'Nom du projet dans Sonar', get: r => t(r.sonarName) },
      this.linksColumn(r => Links.forProject(source.instances(), r.gitlabCandidate, r.sonarKey, { path: true }),
        'Le projet dans Sonar, et le dépôt GitLab candidat (s\'il y en a un) avec son pipeline d\'analyse'),
      { id: 'state', label: 'État', get: r => t(r.state),
        hint: 'introuvable : aucun dépôt candidat. suggestion à confirmer : un dépôt probable. '
            + 'dépôt exclu : le dépôt existe mais l\'audit l\'écarte' },
      { id: 'reason', label: 'Raison', get: r => t(r.reason),
        hint: 'Pourquoi aucun dépôt sûr n\'a été trouvé, ou ce qu\'il reste à faire' },
      { id: 'candidate', label: 'Dépôt candidat', get: r => t(r.gitlabCandidate),
        hint: 'Dépôt GitLab le plus probable, quand il y en a un' },
      { id: 'date', label: 'Dernière analyse', get: r => H.day(r.analysisDate), sort: r => r.analysisDate,
        hint: 'Date de la dernière analyse Sonar du projet' },
      { id: 'days', label: 'Jours depuis l\'analyse', num: true, get: r => t(r.daysSinceAnalysis),
        sort: r => r.daysSinceAnalysis,
        hint: 'Jours depuis la dernière analyse, tels que relevés par SonarAuditCheck : ce n\'est pas '
            + 'forcément aujourd\'hui si l\'inventaire date' },
      { id: 'ncloc', label: 'Lignes', num: true, get: r => t(r.ncloc), sort: r => r.ncloc,
        hint: 'Lignes de code (ncloc) selon Sonar' },
    ];
  },

  /** La colonne des liens d'une ligne (links.js) : ni cherchée ni triée, rien quand aucun lien n'est connu. */
  linksColumn(links, hint) {
    return { id: 'links', label: 'Liens', hint, get: () => '', nosort: true,
             render: r => { const ls = links(r); return ls.length ? Links.anchors(ls) : document.createTextNode(''); } };
  },

  sections: [
    {
      id: 'correspondance-gitlab', kind: 'gitlabSansSonar', columns: 'gitlabColumns', facet: 'reason',
      title: 'Projets GitLab actifs, introuvables dans Sonar',
      help: 'Chaque dépôt de l\'inventaire GitLab qui a au moins 5 commits humains sur la fenêtre et qu\'aucun '
          + 'projet Sonar ne désigne sûrement, hors liste d\'exclusion. « CI et pom lus : non » veut dire que '
          + 'la CI et le pom n\'ont pas été lus : seuls les noms et la liaison DevOps de Sonar ont pu le trouver, '
          + 'donc « introuvable » y est moins sûr. Le graphique au-dessus en montre les plus actifs parmi '
          + 'les projets de la sélection, et si leur CI mentionne Sonar. Fichier : gitlab-actifs-sans-sonar.csv.',
    },
    {
      id: 'correspondance-sonar', kind: 'sonarSansGitlab', columns: 'sonarColumns', facet: 'state',
      title: 'Projets Sonar, introuvables dans GitLab',
      help: 'Chaque projet Sonar qu\'aucun dépôt GitLab ne porte sûrement, les analyses les plus récentes d\'abord. '
          + '« Suggestion à confirmer » : un dépôt probable, à valider dans appariement.csv. « Dépôt exclu » : le '
          + 'dépôt existe, mais l\'audit ne l\'analyse pas. Fichier : sonar-sans-gitlab.csv.',
    },
  ],

  /** L'état de chaque tableau (recherche, tri, lignes montrées), gardé quand le modèle se recharge. */
  state: {},

  render(model) {
    const main = document.getElementById('correspondance');
    if (!main) return;
    main.innerHTML = '';
    for (const sec of this.sections) {
      // Un graphique qui déclare `place: <id de section>` se trace juste au-dessus du tableau.
      for (const c of Viz.charts.filter(c => c.place === sec.id)) main.append(Viz.section(c, model));
      const s = document.createElement('section');
      s.id = sec.id;
      main.append(s);
      const rows = model[sec.kind];
      const h2 = document.createElement('h2');
      h2.textContent = sec.title + (rows ? ` (${rows.length})` : '');
      const help = document.createElement('div');
      help.className = 'help';
      help.textContent = sec.help;
      s.append(h2, help);
      if (!rows) {
        const miss = document.createElement('div');
        miss.className = 'missing';
        miss.textContent = `Il manque : ${source.label(sec.kind)}. Produit par ${source.dataset(sec.kind).cmd}.`;
        s.append(miss);
        continue;
      }
      this.table(s, sec, rows);
    }
  },

  table(section, sec, rows) {
    const st = this.state[sec.id] || (this.state[sec.id] = { limit: this.PAGE, sort: null, desc: false, q: '', facet: '' });
    const columns = this[sec.columns]();
    const facetCol = columns.find(c => c.id === sec.facet);
    const controls = document.createElement('div');
    controls.className = 'controls';
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Chercher dans toutes les lignes';
    search.value = st.q;
    const facet = document.createElement('select');
    const counts = {};
    for (const r of rows) counts[facetCol.get(r)] = (counts[facetCol.get(r)] || 0) + 1;
    facet.append(new Option(`Toutes les valeurs de « ${facetCol.label} » (${rows.length})`, ''));
    Object.keys(counts).sort((a, b) => counts[b] - counts[a])
      .forEach(v => facet.append(new Option(`${v || '(vide)'} (${counts[v]})`, v)));
    facet.value = st.facet;
    controls.append(search, facet);
    const body = document.createElement('div');
    section.append(controls, body);
    const redraw = () => this.draw(body, columns, facetCol, rows, st, redraw);
    search.addEventListener('input', () => { st.q = search.value; st.limit = this.PAGE; redraw(); });
    facet.addEventListener('change', () => { st.facet = facet.value; st.limit = this.PAGE; redraw(); });
    redraw();
  },

  draw(body, columns, facetCol, rows, st, redraw) {
    const q = st.q.trim().toLowerCase();
    let shown = rows.filter(r => (!st.facet || facetCol.get(r) === st.facet)
      && (!q || columns.some(c => c.get(r).toLowerCase().includes(q))));
    if (st.sort) {
      const col = columns.find(c => c.id === st.sort);
      // Le vide passe toujours en dernier : un nombre absent n'est pas un zéro.
      const val = r => {
        const v = col.sort ? col.sort(r) : col.get(r);
        return v === null || v === undefined ? null : v;
      };
      shown = [...shown].sort((a, b) => {
        const x = val(a), y = val(b);
        if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (st.desc ? -1 : 1);
      });
    }
    body.innerHTML = '';
    const table = document.createElement('table');
    table.className = 'list';
    const head = table.createTHead().insertRow();
    for (const c of columns) {
      const th = document.createElement('th');
      th.title = c.hint || '';
      th.textContent = c.label + (st.sort === c.id ? (st.desc ? ' ▼' : ' ▲') : '');
      if (c.nosort) { head.append(th); continue; }
      th.addEventListener('click', () => {
        st.desc = st.sort === c.id ? !st.desc : !!c.num;
        st.sort = c.id;
        redraw();
      });
      head.append(th);
    }
    const tbody = table.createTBody();
    for (const r of shown.slice(0, st.limit)) {
      const tr = tbody.insertRow();
      for (const c of columns) {
        const td = tr.insertCell();
        if (c.render) td.append(c.render(r));
        else td.textContent = c.get(r);
      }
    }
    const count = document.createElement('p');
    count.textContent = `${Math.min(st.limit, shown.length)} ligne(s) affichée(s) sur ${shown.length}`
      + (shown.length < rows.length ? ` (${rows.length} au total)` : '') + '. ';
    if (shown.length > st.limit) {
      const more = document.createElement('button');
      more.type = 'button';
      more.textContent = `${Math.min(this.PAGE, shown.length - st.limit)} de plus`;
      more.addEventListener('click', () => { st.limit += this.PAGE; redraw(); });
      count.append(more);
    }
    body.append(count, table);
  },

  /** Les onglets : un bouton par volet, un seul volet visible à la fois. */
  tabs() {
    const buttons = [...document.querySelectorAll('#tabs button')];
    const show = name => {
      buttons.forEach(b => b.classList.toggle('on', b.dataset.tab === name));
      document.getElementById('charts').hidden = name !== 'graphiques';
      document.getElementById('correspondance').hidden = name !== 'correspondance';
      // Un graphique tracé dans un onglet caché a une largeur nulle : qu'il se remesure.
      dispatchEvent(new Event('resize'));
    };
    buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
    show('graphiques');
  },
};
