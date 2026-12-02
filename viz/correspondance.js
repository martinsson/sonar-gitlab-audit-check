/*
 * L'onglet « Correspondance » : deux listes complètes de ce que les graphiques ne peuvent pas montrer,
 * parce qu'ils partent de ce qui est trouvé des deux côtés.
 *
 *   - les dépôts GitLab actifs qu'aucun projet Sonar ne désigne sûrement ;
 *   - les projets Sonar qu'aucun dépôt GitLab ne porte.
 *
 * Des tableaux HTML, pas des graphiques : tout le texte se cherche avec Ctrl+F dans les lignes
 * affichées, et la zone de recherche filtre toutes les lignes, affichées ou non.
 */
const Correspondance = {
  PAGE: 100,

  gitlabColumns: [
    { key: 'gitlab_path', label: 'Dépôt GitLab', hint: 'Chemin du dépôt dans GitLab' },
    { key: 'commits_window', label: 'Commits', num: true, hint: 'Commits humains (hors robots) sur la fenêtre d\'analyse' },
    { key: 'last_activity_at', label: 'Dernière activité', hint: 'Dernière activité du dépôt, selon GitLab' },
    { key: 'dans_selection', label: 'CI et pom lus', hint: 'Dans la sélection de l\'analyse approfondie. « oui » : la CI et le pom du dépôt ont été lus pour y chercher une clé Sonar. « non » : seuls les noms et la liaison DevOps de Sonar ont pu le trouver, donc « introuvable » y est moins sûr' },
    { key: 'ci_sonar', label: 'CI mentionne Sonar', hint: 'Le fichier de CI du dépôt parle de Sonar (lu seulement si le dépôt est dans la sélection)' },
    { key: 'cle_lue', label: 'Clé lue', hint: 'Clé Sonar déclarée dans la CI ou le pom du dépôt. Si elle est renseignée et qu\'aucun projet Sonar ne la porte, c\'est un vrai manque' },
    { key: 'candidat_sonar', label: 'Candidat Sonar', hint: 'Projet Sonar probable mais non sûr, à confirmer ou rejeter dans appariement.csv' },
    { key: 'raison', label: 'Raison', hint: 'Pourquoi aucun projet Sonar n\'a été trouvé pour ce dépôt' },
  ],

  sonarColumns: [
    { key: 'sonar_key', label: 'Clé Sonar', hint: 'Clé du projet dans Sonar' },
    { key: 'sonar_name', label: 'Nom', hint: 'Nom du projet dans Sonar' },
    { key: 'etat', label: 'État', hint: 'introuvable : aucun dépôt candidat. suggestion à confirmer : un dépôt probable. dépôt exclu : le dépôt existe mais l\'audit l\'écarte' },
    { key: 'raison', label: 'Raison', hint: 'Pourquoi aucun dépôt sûr n\'a été trouvé, ou ce qu\'il reste à faire' },
    { key: 'gitlab_candidat', label: 'Dépôt candidat', hint: 'Dépôt GitLab le plus probable, quand il y en a un' },
    { key: 'sq_analysisDate', label: 'Dernière analyse', hint: 'Date de la dernière analyse Sonar du projet' },
    { key: 'sq_days_since_analysis', label: 'Jours depuis l\'analyse', num: true, hint: 'Jours depuis la dernière analyse, tels que relevés par SonarAuditCheck : ce n\'est pas forcément aujourd\'hui si l\'inventaire date' },
    { key: 'sq_ncloc', label: 'Lignes', num: true, hint: 'Lignes de code (ncloc) selon Sonar' },
  ],

  sections: [
    {
      id: 'correspondance-gitlab', kind: 'actifsSansSonar', columns: 'gitlabColumns', facet: 'raison',
      title: 'Projets GitLab actifs, introuvables dans Sonar',
      help: 'Chaque dépôt de l\'inventaire GitLab qui a au moins 5 commits humains sur la fenêtre et qu\'aucun '
          + 'projet Sonar ne désigne sûrement, hors liste d\'exclusion. « Dans la sélection : non » veut dire que '
          + 'la CI et le pom n\'ont pas été lus : seuls les noms et la liaison DevOps de Sonar ont pu le trouver, '
          + 'donc « introuvable » y est moins sûr. Fichier : gitlab-actifs-sans-sonar.csv.',
    },
    {
      id: 'correspondance-sonar', kind: 'sonarSansGitlab', columns: 'sonarColumns', facet: 'etat',
      title: 'Projets Sonar, introuvables dans GitLab',
      help: 'Chaque projet Sonar qu\'aucun dépôt GitLab ne porte sûrement, les analyses les plus récentes d\'abord. '
          + '« Suggestion à confirmer » : un dépôt probable, à valider dans appariement.csv. « Dépôt exclu » : le dépôt existe, mais l\'audit ne l\'analyse pas. Fichier : sonar-sans-gitlab.csv.',
    },
  ],

  state: {},

  render(data) {
    const main = document.getElementById('correspondance');
    if (!main) return;
    main.innerHTML = '';
    for (const sec of this.sections) {
      const s = document.createElement('section');
      s.id = sec.id;
      main.append(s);
      const rows = data[sec.kind];
      const h2 = document.createElement('h2');
      h2.textContent = sec.title + (rows ? ` (${rows.length})` : '');
      const help = document.createElement('div');
      help.className = 'help';
      help.textContent = sec.help;
      s.append(h2, help);
      if (!rows) {
        const k = Viz.kinds.find(x => x.kind === sec.kind);
        const miss = document.createElement('div');
        miss.className = 'missing';
        miss.textContent = `Il manque : ${k.label}. Produit par ${k.cmd}.`;
        s.append(miss);
        continue;
      }
      this.table(s, sec, rows);
    }
  },

  table(section, sec, rows) {
    const st = this.state[sec.id] || (this.state[sec.id] = { limit: this.PAGE, sort: null, desc: false, q: '', facet: '' });
    const columns = this[sec.columns];
    const controls = document.createElement('div');
    controls.className = 'controls';
    const search = document.createElement('input');
    search.type = 'search';
    search.placeholder = 'Chercher dans toutes les lignes';
    search.value = st.q;
    const facet = document.createElement('select');
    const counts = {};
    for (const r of rows) counts[r[sec.facet]] = (counts[r[sec.facet]] || 0) + 1;
    facet.append(new Option(`Toutes les valeurs de « ${sec.facet} » (${rows.length})`, ''));
    Object.keys(counts).sort((a, b) => counts[b] - counts[a])
      .forEach(v => facet.append(new Option(`${v || '(vide)'} (${counts[v]})`, v)));
    facet.value = st.facet;
    controls.append(search, facet);
    const body = document.createElement('div');
    section.append(controls, body);
    const redraw = () => this.draw(body, columns, rows, st, sec, redraw);
    search.addEventListener('input', () => { st.q = search.value; st.limit = this.PAGE; redraw(); });
    facet.addEventListener('change', () => { st.facet = facet.value; st.limit = this.PAGE; redraw(); });
    redraw();
  },

  draw(body, columns, rows, st, sec, redraw) {
    const q = st.q.trim().toLowerCase();
    let shown = rows.filter(r => (!st.facet || r[sec.facet] === st.facet)
      && (!q || columns.some(c => String(r[c.key] || '').toLowerCase().includes(q))));
    if (st.sort) {
      const col = columns.find(c => c.key === st.sort);
      const val = r => col.num ? (H.num(r[col.key]) ?? -Infinity) : String(r[col.key] || '');
      shown = [...shown].sort((a, b) => {
        const x = val(a), y = val(b);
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
      th.textContent = c.label + (st.sort === c.key ? (st.desc ? ' ▼' : ' ▲') : '');
      th.addEventListener('click', () => {
        st.desc = st.sort === c.key ? !st.desc : !!c.num;
        st.sort = c.key;
        redraw();
      });
      head.append(th);
    }
    const tbody = table.createTBody();
    for (const r of shown.slice(0, st.limit)) {
      const tr = tbody.insertRow();
      for (const c of columns) tr.insertCell().textContent = r[c.key] || '';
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
    };
    buttons.forEach(b => b.addEventListener('click', () => show(b.dataset.tab)));
    show('graphiques');
  },
};
