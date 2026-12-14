/*
 * La fiche d'un projet : on choisit une clé Sonar ou un chemin GitLab, la page
 * suit les appariements sûrs (exact, derived, manuel) et montre chaque projet
 * relié dans sa propre colonne. Un Sonar pour plusieurs GitLab, ou l'inverse,
 * donne simplement plusieurs colonnes ; les suggestions sont listées à part et
 * jamais suivies. Lit le même modèle que index.html : celui de la source (source.js).
 */
const RANK = { manuel: 4, exact: 3, derived: 2, suggestion: 1 };
const SAFE = new Set(['manuel', 'exact', 'derived']);
/** Au-delà, le groupe relié n'est plus une fiche lisible : on coupe et on le dit. */
const MAX_NODES = 12;

const Page = {
  idx: null,
  selected: null,

  start() {
    source.changed = () => this.render();
    source.bindUi(document.getElementById('files'), document.querySelector('header'));
    for (const id of ['sonar-url', 'gitlab-url']) {
      const el = document.getElementById(id);
      el.value = store.get(id) || '';
      el.addEventListener('change', () => { store.set(id, el.value.trim()); this.renderProject(); });
    }
    document.getElementById('search').addEventListener('input', e => this.search(e.target.value));
    addEventListener('hashchange', () => this.fromHash());
    this.render();
    source.autoload({ fill: true }).then(m => {
      if (!m) return;
      Viz.showProvenance(m);
      // Les URL des instances viennent de la provenance, sauf si on en a saisi d'autres.
      for (const [id, url] of [['sonar-url', m.sonarUrl], ['gitlab-url', m.gitlabUrl]]) {
        const input = document.getElementById(id);
        if (url && !input.value) input.value = url;
      }
      this.renderProject();
    });
  },

  render() {
    this.renderFiles();
    this.idx = buildIndex(source.get(), analysedPaths());
    this.fromHash();
  },

  fromHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    this.selected = /^[sgj]:/.test(h) ? h : null;
    this.renderProject();
  },

  renderFiles() {
    const box = document.getElementById('files-loaded');
    box.innerHTML = '';
    for (const k of source.datasets()) {
      if (k.quiet && !k.loaded) continue;
      const span = el('span', k.loaded ? 'ok' : '', `${k.loaded ? '✓' : '✗'} ${k.label}${k.loaded ? ` (${k.count})` : ''}`);
      box.append(span, document.createTextNode('   '));
    }
    const structure = source.get().structure;
    if (structure) box.append(el('span', 'ok', `✓ ${structure.file} (structure Jira)`));
    const shown = source.datasets().filter(k => !k.quiet);
    Viz.foldData(shown.filter(k => k.loaded).length, shown.length);
  },

  search(q) {
    const ul = document.getElementById('results');
    ul.innerHTML = '';
    q = q.trim().toLowerCase();
    if (q.length < 2 || !this.idx) return;
    const hits = [];
    for (const n of this.idx.nodes.values()) {
      const pos = n.text.indexOf(q);
      if (pos >= 0) hits.push({ n, score: (pos === 0 ? 0 : 1) + n.text.length / 1000 });
    }
    hits.sort((a, b) => a.score - b.score);
    for (const { n } of hits.slice(0, 30)) {
      const li = el('li');
      li.tabIndex = 0;
      li.append(el('span', 'tag', n.kind === 's' ? 'Sonar' : 'GitLab'), el('span', '', n.id));
      if (n.name && n.name !== n.id) li.append(el('span', 'note', `  ${n.name}`));
      const linked = (this.idx.adj.get(n.ref) || []).some(p => SAFE.has(p.confiance));
      li.append(el('span', 'note', linked ? '  · apparié' : '  · sans appariement'));
      const go = () => { location.hash = encodeURIComponent(n.ref); ul.innerHTML = ''; };
      li.addEventListener('click', go);
      li.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
      ul.append(li);
    }
    if (!hits.length) ul.append(el('li', 'note', 'Aucun projet ne correspond.'));
  },

  renderProject() {
    const main = document.getElementById('project');
    main.innerHTML = '';
    const jira = source.get().jira;
    if (this.selected && this.selected.startsWith('j:') && jira) {
      main.append(jiraProjectPage(this.selected.slice(2)));
      return;
    }
    if (!this.selected && analyses().length) main.append(analysedSection(analyses()));
    if (!this.selected && jira) main.append(jiraOverviewSection(jira));
    if (!this.idx || !this.idx.nodes.size) {
      if (jira) return;
      main.append(section('Aucun fichier chargé',
        el('p', '', "Déposer au moins l'inventaire Sonar ou l'inventaire GitLab, puis chercher un projet.")));
      return;
    }
    if (!this.selected) return;
    const start = this.idx.nodes.get(this.selected);
    if (!start) {
      main.append(section('Projet introuvable', el('p', '', `${this.selected.slice(2)} n'est dans aucun fichier chargé.`)));
      const own = this.selected.startsWith('g:') ? targetedAnalyses([this.selected.slice(2)]) : [];
      const buttons = doraButtons(own);
      if (buttons) main.append(buttons);
      if (own.length) main.append(targetedSection(own));
      return;
    }
    const group = component(this.idx, this.selected);
    const sonar = group.nodes.filter(r => r.startsWith('s:')).map(r => r.slice(2));
    const gitlab = group.nodes.filter(r => r.startsWith('g:')).map(r => r.slice(2));

    const title = el('h1', '', start.id);
    main.append(title, el('p', '', relation(sonar, gitlab, group.truncated)));
    const targeted = targetedAnalyses(gitlab);
    const buttons = doraButtons(targeted);
    if (buttons) main.append(buttons);
    main.append(linksSection(this.idx, group, sonar, gitlab));
    if (targeted.length) main.append(targetedSection(targeted));
    // Deux colonnes : ces cartes sont étroites, les autres prennent la largeur.
    const half = s => { s.classList.add('half'); main.append(s); };
    if (sonar.length) {
      half(sonarSection(this.idx, sonar));
      half(trendSection(this.idx, sonar));
    }
    if (gitlab.length) {
      half(activitySection(this.idx, gitlab));
      half(practiceSection(this.idx, gitlab));
      main.append(crossSection(this.idx, gitlab));
    }
    const jiraKey = (targeted.find(a => a.jira) || {}).jira || null;
    if (jira) main.append(jiraSection(jira, this.selected, this.selected.slice(2), jiraKey));
    main.append(missingSection(sonar, gitlab));
  },
};

/** localStorage peut manquer (navigation privée) : la page marche sans. */
const store = {
  get(k) { try { return localStorage.getItem('fiche.' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('fiche.' + k, v); } catch { /* sans mémoire */ } },
};

// ── Index : nœuds, appariements, lignes de chaque fichier ──────────────────

function buildIndex(d, analysed) {
  const nodes = new Map();
  const node = (kind, id, name) => {
    if (!id) return;
    const ref = `${kind}:${id}`;
    const n = nodes.get(ref) || { ref, kind, id, name: '' };
    if (name && !n.name) n.name = name;
    n.text = `${id} ${n.name}`.toLowerCase();
    nodes.set(ref, n);
  };

  const sonar = new Map(), gitlab = new Map(), pratiques = new Map(), crois = new Map();
  const history = new Map(), byId = new Map();
  for (const r of d.sonar || []) { sonar.set(r.key, r); node('s', r.key, r.name); }
  for (const r of d.gitlab || []) { gitlab.set(r.path, r); byId.set(r.id, r.path); node('g', r.path, r.name); }
  for (const r of d.pratiques || []) { pratiques.set(r.path, r); if (r.id) byId.set(r.id, r.path); node('g', r.path); }
  for (const r of d.croisement || []) {
    crois.set(r.projet, r);
    node('g', r.projet);
    if (r.sonar) node('s', r.sonar.key, r.sonar.name);
  }
  for (const r of d.historique || []) {
    if (!history.has(r.key)) history.set(r.key, []);
    history.get(r.key).push(r);
    node('s', r.key);
  }
  for (const r of d.etendu || []) { node('s', r.sonarKey, r.sonarName); node('g', r.gitlabPath); }
  // Un projet analysé seul a sa fiche même quand aucun inventaire ne le connaît.
  for (const path of analysed) node('g', path);

  // Les appariements, d'où qu'ils viennent ; le plus sûr l'emporte, et un
  // « rejete » posé à la main dans les appariements corrigés les annule tous.
  const pairs = new Map(), rejected = new Set();
  const add = (key, path, confiance, methode, source) => {
    if (!key || !path || !RANK[confiance]) return;
    const id = `${key}\n${path}`;
    const p = pairs.get(id);
    if (!p) { pairs.set(id, { key, path, confiance, methode, sources: [source] }); return; }
    if (!p.sources.includes(source)) p.sources.push(source);
    if (RANK[confiance] > RANK[p.confiance]) Object.assign(p, { confiance, methode });
  };
  for (const r of d.appariement || []) {
    if (r.confiance === 'rejete') rejected.add(`${r.sonarKey}\n${r.gitlabPath}`);
    else add(r.sonarKey, r.gitlabPath, r.confiance, r.methode, source.short('appariement'));
  }
  for (const r of d.croisement || []) add(r.sonar && r.sonar.key, r.projet, r.confiance, r.methode, source.short('croisement'));
  for (const r of d.etendu || []) add(r.sonarKey, r.gitlabPath, r.confiance, r.methode, source.short('etendu'));
  for (const r of d.sonar || []) {
    const path = r.alm === 'gitlab' && byId.get(r.almRepository);
    if (path) add(r.key, path, 'exact', 'liaison DevOps Sonar → GitLab', 'inventaire Sonar');
  }
  for (const id of rejected) pairs.delete(id);

  const adj = new Map();
  const link = (ref, p) => { if (!adj.has(ref)) adj.set(ref, []); adj.get(ref).push(p); };
  for (const p of pairs.values()) {
    node('s', p.key); node('g', p.path);
    link(`s:${p.key}`, p); link(`g:${p.path}`, p);
  }
  for (const rows of history.values()) rows.sort((a, b) => a.date - b.date);
  return { nodes, adj, sonar, gitlab, pratiques, crois, history };
}

/** Le groupe relié au projet choisi par des appariements sûrs, plafonné. */
function component(idx, start) {
  const seen = new Set([start]), queue = [start];
  let truncated = false;
  while (queue.length) {
    const ref = queue.shift();
    for (const p of idx.adj.get(ref) || []) {
      if (!SAFE.has(p.confiance)) continue;
      for (const other of [`s:${p.key}`, `g:${p.path}`]) {
        if (seen.has(other)) continue;
        if (seen.size >= MAX_NODES) { truncated = true; continue; }
        seen.add(other); queue.push(other);
      }
    }
  }
  const nodes = [...seen];
  const pairs = [...new Set(nodes.flatMap(r => idx.adj.get(r) || []))];
  return { nodes, pairs, truncated };
}

function relation(sonar, gitlab, truncated) {
  const s = sonar.length, g = gitlab.length;
  let t;
  if (!s) t = "Projet GitLab sans projet Sonar apparié.";
  else if (!g) t = 'Projet Sonar sans projet GitLab apparié.';
  else if (s === 1 && g === 1) t = '1 projet Sonar ↔ 1 projet GitLab.';
  else t = `${s} projet(s) Sonar ↔ ${g} projet(s) GitLab : un projet par colonne dans chaque section.`;
  return truncated ? `${t} Groupe coupé à ${MAX_NODES} projets : les appariements vont plus loin.` : t;
}

// ── Sections ───────────────────────────────────────────────────────────────

/** Les analyses ciblées (ci/build-project.sh), si la source en a. */
function analyses() {
  return typeof source.projectAnalyses === 'function' ? source.projectAnalyses() : [];
}

function analysedPaths() {
  return analyses().map(a => a.path);
}

/** La page DORA d'une analyse ciblée (ci/build-project.sh), ou null. */
function doraUrl(analysis) {
  const f = analysis.files.find(x => x.name === 'dora/dora.html');
  return f ? f.url : null;
}

function whenOf(analysis) {
  const t = new Date(analysis.generated);
  return Number.isNaN(t.getTime()) ? String(analysis.generated || '?')
    : t.toLocaleString('fr-CH', { dateStyle: 'long', timeStyle: 'short' });
}

/**
 * Les boutons vers les pages DORA des analyses ciblées d'une fiche, en tête de fiche ; null s'il n'y
 * en a pas. Le chemin est dans le libellé quand la fiche réunit plusieurs projets GitLab.
 */
function doraButtons(analyses) {
  const withPage = analyses.filter(a => doraUrl(a));
  if (!withPage.length) return null;
  const bar = el('div', 'project-actions');
  for (const a of withPage) {
    const b = el('a', 'button', withPage.length > 1 ? `Mesures DORA de ${a.path} →` : 'Mesures DORA →');
    b.href = doraUrl(a);
    b.title = `Les quatre mesures DORA de ${a.path} : fréquence de déploiement, délai, échecs, rétablissement`;
    bar.append(b);
  }
  return bar;
}

function analysedSection(analyses) {
  const rows = analyses.map(a => {
    const dora = doraUrl(a);
    const doraCell = dora ? Object.assign(el('a', '', 'Mesures DORA'), { href: dora }) : el('span', 'absent', '—');
    const fiche = ficheLink(`g:${a.path}`, a.path);
    fiche.className = '';
    return [fiche, doraCell, whenOf(a), a.jira || '',
      a.failed.length ? el('span', 'note', a.failed.join(', ')) : ''];
  });
  const t = table(['Projet (fiche)', 'DORA', 'Analysé le', 'Jira', 'En échec'], rows);
  t.classList.add('analysed');
  return section('Projets analysés',
    el('p', 'help', "Les projets analysés un par un (ci/build-project.sh) : leur fiche, avec ce que l'audit sait d'eux, ou directement leurs mesures DORA."),
    t);
}

/** Les analyses ciblées des projets GitLab de la fiche. */
function targetedAnalyses(paths) {
  return analyses().filter(a => paths.includes(a.path));
}

function targetedSection(analyses) {
  const body = [el('p', 'help',
    "Ce projet a été analysé seul (ci/build-project.sh) : son dossier garde le rapport GitLab, l'extraction Jira et la page DORA, sans toucher au reste. Quand le rapport d'ensemble n'avait pas ses pratiques, le dossier les donne aussi, avec son côté Sonar et le croisement.")];
  for (const a of analyses) {
    const p = el('p', '', `${a.path} : analysé le ${whenOf(a)}${a.jira ? `, projet Jira ${a.jira}` : ''}. `);
    a.files.forEach((f, i) => {
      if (i) p.append(', ');
      p.append(Object.assign(el('a', '', f.name), { href: f.url }));
    });
    body.push(p);
    if (a.failed.length) body.push(el('p', 'note', `En échec lors de cette analyse : ${a.failed.join(', ')}.`));
  }
  return section('Analyse ciblée', ...body);
}

function linksSection(idx, group, sonar, gitlab) {
  const safe = group.pairs.filter(p => SAFE.has(p.confiance));
  const sugg = group.pairs.filter(p => !SAFE.has(p.confiance));
  const body = [];
  const head = ['Sonar', 'GitLab', 'confiance', 'méthode', 'source'];
  const rowOf = p => [sonarLink(p.key), gitlabLink(p.path),
    el('span', `conf-${p.confiance}`, p.confiance), p.methode || '', p.sources.join(', ')];
  if (safe.length) body.push(table(head, safe.map(rowOf)));
  else body.push(el('p', '', 'Aucun appariement sûr.'));
  // Un projet seul garde quand même ses liens.
  if (!safe.length) {
    const solo = el('p');
    for (const k of sonar) solo.append('Sonar : ', sonarLink(k), '  ');
    for (const g of gitlab) solo.append('GitLab : ', gitlabLink(g), '  ');
    body.push(solo);
  }
  if (sugg.length) {
    body.push(el('h2', '', 'Suggestions à vérifier'),
      el('p', 'note', `Noms ressemblants : jamais suivies. Pour en confirmer une, écrire « manuel » dans ${source.short('appariement')}.`),
      table(head, sugg.map(p => {
        const r = rowOf(p);
        // La suggestion mène ailleurs : un lien vers sa fiche.
        const other = sonar.includes(p.key) ? `g:${p.path}` : `s:${p.key}`;
        r.push(ficheLink(other, 'fiche'));
        return r;
      })));
  }
  if (!document.getElementById('sonar-url').value || !document.getElementById('gitlab-url').value)
    body.push(el('p', 'note', 'Renseigner les URL Sonar et GitLab, dans « Données » en haut, pour rendre les liens cliquables.'));
  return section('Liens et appariement', ...body);
}

const SONAR_ROWS = [
  ['Dernière analyse', 'analysisDate', 'date'],
  ['Jours depuis', 'daysSinceAnalysis', 'int'],
  ['Branche lue', 'branch'],
  ['Branche principale ?', 'isMainBranch', 'bool'],
  ['Quality gate', 'alertStatus', 'gate'],
  ['Lignes de code', 'ncloc', 'int'],
  ['Couverture', 'coverage', 'pct'],
  ['Couverture du nouveau code', 'newCoverage', 'pct'],
  ['Lignes à couvrir', 'linesToCover', 'int'],
  ['Tests', 'tests', 'int'],
  ['Tests en échec', 'testFailures', 'int'],
  ['Issues', 'violations', 'int'],
  ['Issues / kLOC', '_density', 'dec'],
  ['Bugs', 'bugs', 'int'],
  ['Vulnérabilités', 'vulnerabilities', 'int'],
  ['Code smells', 'codeSmells', 'int'],
  ['Ratio de dette', 'sqaleDebtRatio', 'pct'],
  ['Duplication', 'duplicatedLinesDensity', 'pct'],
  ['Nouvelles lignes', 'newLines', 'int'],
  ['Nouvelles issues', 'newViolations', 'int'],
];

function sonarSection(idx, keys) {
  const rows = keys.map(k => sonarRow(idx, k));
  const from = rows.some(r => r && r._from === 'croisement') ? ` (le côté Sonar de ${source.short('croisement')}, faute d'inventaire Sonar)` : '';
  return section('Sonar en bref',
    el('p', 'help', "Le détail est dans Sonar ; ici, de quoi lire le reste de la fiche."),
    grid(keys.map(k => sonarLink(k)), SONAR_ROWS, rows),
    el('div', 'src', `Source : inventaire Sonar${from}.`));
}

/** La ligne Sonar d'une clé : l'inventaire, sinon le côté Sonar du croisement. */
function sonarRow(idx, key) {
  let r = idx.sonar.get(key);
  if (!r) {
    const c = [...idx.crois.values()].find(c => c.sonar && c.sonar.key === key);
    if (c) r = { ...c.sonar, _from: 'croisement' };
  }
  if (!r) return null;
  return { ...r, _density: H.density(r) };
}

function trendSection(idx, keys) {
  const stats = keys.map(k => trend(idx.history.get(k) || []));
  const inv = keys.map(k => sonarRow(idx, k));
  const rows = [
    ['Analyses dans l\'historique', 'n', 'int'],
    ['Première / dernière', 'span'],
    ['Issues', 'violations', 'change'],
    ['Issues, pente', 'violationsSlope', 'slope', '/ mois'],
    ['Lignes de code', 'ncloc', 'change'],
    ['Issues / kLOC', 'density', 'change'],
    ['Issues / kLOC, pente', 'densitySlopePct', 'slopePct', '% / mois'],
    ['Ratio de dette', 'debt', 'change'],
    ['Ratio de dette, pente', 'debtSlopePct', 'slopePct', '% / mois'],
  ];
  const merged = stats.map((s, i) => ({ ...s,
    invKloc: inv[i]?.violationsPerKlocSlopePctPerMonth, invDebt: inv[i]?.debtRatioSlopePctPerMonth,
    invDays: inv[i]?.trendDays }));
  rows.push(['Issues / kLOC, pente (fenêtre de l\'inventaire)', 'invKloc', 'slopePct', '% / mois'],
    ['Ratio de dette, pente (fenêtre de l\'inventaire)', 'invDebt', 'slopePct', '% / mois'],
    ['Jours couverts par cette fenêtre', 'invDays', 'int']);
  return section('Tendances',
    el('p', 'help', 'Ce que Sonar ne montre pas pour un projet : le sens et la vitesse. '
      + 'Une pente positive, en rouge, veut dire que ça se dégrade ; les pentes en % sont rapportées à la moyenne. '
      + 'Sans historique, ou avec une seule analyse, il n\'y a pas de tendance : la case reste vide, ce n\'est pas zéro.'),
    grid(keys.map(k => sonarLink(k)), rows, merged),
    el('div', 'src', `Source : ${source.short('historique')} (série complète) et inventaire Sonar (pentes sur --activity-days).`));
}

/** Premier, dernier et pente (moindres carrés, par 30 jours) de chaque série. */
function trend(points) {
  const out = { n: points.length };
  if (!points.length) return out;
  out.span = `${H.day(points[0].date)} → ${H.day(points.at(-1).date)}`;
  const series = {
    violations: p => p.violations,
    ncloc: p => p.ncloc,
    density: p => (p.violations !== null && p.ncloc ? p.violations / p.ncloc * 1000 : null),
    debt: p => p.sqaleDebtRatio,
  };
  for (const [name, f] of Object.entries(series)) {
    const xy = points.map(p => [p.date / 864e5, f(p)]).filter(([x, y]) => x !== null && y !== null);
    if (!xy.length) continue;
    out[name] = { first: xy[0][1], last: xy.at(-1)[1] };
    const s = slope(xy);
    if (s === null) continue;
    const mean = xy.reduce((a, [, y]) => a + y, 0) / xy.length;
    if (name === 'violations') out.violationsSlope = s * 30;
    if (name === 'density' && mean) out.densitySlopePct = s * 30 / mean * 100;
    if (name === 'debt' && mean) out.debtSlopePct = s * 30 / mean * 100;
  }
  return out;
}

function slope(xy) {
  if (xy.length < 2) return null;
  const n = xy.length, mx = xy.reduce((a, [x]) => a + x, 0) / n, my = xy.reduce((a, [, y]) => a + y, 0) / n;
  let num = 0, den = 0;
  for (const [x, y] of xy) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  return den ? num / den : null;
}

const ACTIVITY_ROWS = [
  ['Dernier commit', 'lastCommit', 'date'],
  ['Dernière activité', 'lastActivityAt', 'date'],
  ['Commits sur la fenêtre', 'commitsWindow', 'int'],
  ['dont bots', 'commitsBots', 'int'],
  ['Auteurs sur la fenêtre', 'authorsWindow', 'int'],
  ['Jours actifs', 'activeDays', 'int'],
  ['Commits / semaine', 'commitsPerWeek', 'dec'],
  ['Commits de fusion', 'mergeCommits', 'int'],
  ['Reverts', 'reverts', 'int'],
  ['Commits au total', 'totalCommits', 'int'],
  ['Taille du dépôt', 'repoSize', 'bytes'],
  ['Créé le', 'createdAt', 'date'],
  ['Branche par défaut', 'defaultBranch'],
  ['Visibilité', 'visibility'],
  ['Archivé / fork / miroir', '_flags'],
  ['Tranche d\'activité', 'bucket'],
  ['Retenu pour l\'audit des pratiques', 'selected', 'bool'],
  ['Pourquoi', 'selectionReason'],
  ['Exclu', 'excluded'],
  ['Pourquoi exclu', '_excluNote'],
];

function activitySection(idx, paths) {
  const rows = paths.map(p => {
    const r = idx.gitlab.get(p);
    if (!r) return null;
    const flags = ['archived', 'fork', 'mirror'].filter(f => r[f] === true);
    // Une exclusion dure (miroir, dépôt vide…) écarte le projet du comptage :
    // les cases vides de la fenêtre sont « non mesuré », pas « aucune activité ».
    const note = r.excluded
      ? `non mesuré — exclu de l'inventaire (${r.excluded})`
      : 'mesuré';
    return { ...r, _flags: flags.length ? flags.join(', ') : 'non', _excluNote: note };
  });
  return section('Activité GitLab',
    el('p', 'help', 'Comment le code bouge : rien de cela n\'est dans Sonar. '
      + 'Un projet écarté à l\'inventaire (miroir, dépôt vide…) n\'est pas compté : ses cases de fenêtre sont vides, et « Pourquoi exclu » le dit.'),
    grid(paths.map(p => gitlabLink(p)), ACTIVITY_ROWS, rows),
    el('div', 'src', `Source : ${source.label('gitlab')}, sur la fenêtre --since de GitlabActivityAudit.`));
}

const PRACTICE_ROWS = [
  ['Branche protégée', 'branchProtected', 'bool'],
  ['Push direct verrouillé', 'pushLocked', 'bool'],
  ['MR fusionnées', 'mergedMrs', 'int'],
  ['Délai médian de fusion', 'medianMergeDays', 'dec', 'j'],
  ['MR fusionnées par leur auteur', 'selfMerged', 'int'],
  ['Commentaires par MR', 'notesPerMr', 'dec'],
  ['Part des MR approuvées', 'approvedShare', 'share'],
  ['Auto-approbations', 'selfApprovals', 'int'],
  ['Pipelines', 'pipelines', 'int'],
  ['Taux de succès', 'successRate', 'share'],
  ['Incidents rouges', 'redIncidents', 'int'],
  ['Retour au vert, médiane', 'greenRecoveryHours', 'dec', 'h'],
  ['Encore rouge en fin de fenêtre', 'unresolvedRed', 'bool'],
  ['Environnements', 'environments', 'int'],
  ['Déploiements', 'deployments', 'int'],
  ['CI mentionne Sonar', 'ciSonar', 'bool'],
  ['Analyse de sécurité dans la CI', 'ciSecurity', 'bool'],
  ['Clé Sonar envoyée par la CI', 'sonarKey', 'code'],
  ['Lue dans', 'sonarKeySource'],
  ['Clé du pom', 'pomKey', 'code'],
  ['Lignes modifiées', 'linesChanged', 'int'],
  ['Fichiers repérés', 'files', 'words'],
];

function practiceSection(idx, paths) {
  const rows = paths.map(p => idx.pratiques.get(p) || null);
  const body = [el('p', 'help', 'Comment on travaille sur ce code.')];
  if (rows.every(r => !r))
    body.push(el('p', 'absent', `Pas dans ${source.short('pratiques')} : seuls les ~200 projets retenus par GitlabActivityAudit --deep y sont.`));
  else body.push(grid(paths.map(p => gitlabLink(p)), PRACTICE_ROWS, rows));
  body.push(el('div', 'src', `Source : ${source.short('pratiques')}.`));
  return section('Pratiques', ...body);
}

const CROSS_ROWS = [
  ['Issues par kLOC modifié', 'issuesParKlocModifie', 'dec'],
  ['Issues par commit', 'issuesParCommit', 'dec'],
  ['Clé Sonar retenue', 'sonarKey', 'code'],
  ['Méthode', 'methode'],
];

function crossSection(idx, paths) {
  const rows = paths.map(p => {
    const c = idx.crois.get(p);
    return c ? { ...c, sonarKey: c.sonar ? c.sonar.key : null } : null;
  });
  const body = [el('p', 'help', 'La dette rapportée au travail fait : seul le croisement des deux côtés la donne.')];
  if (rows.every(r => !r)) body.push(el('p', 'absent', `Pas dans ${source.short('croisement')}.`));
  else body.push(grid(paths.map(p => gitlabLink(p)), CROSS_ROWS, rows));
  body.push(el('div', 'src', `Source : ${source.short('croisement')}.`));
  return section('Sonar × GitLab', ...body);
}

function missingSection(sonar, gitlab) {
  const items = [];
  const need = (kind, why) => { if (!source.dataset(kind).loaded) items.push(`${source.label(kind)} — ${why}`); };
  if (sonar.length) { need('sonar', 'état Sonar complet, pentes de l\'inventaire'); need('historique', 'tendances sur toute la série'); }
  if (gitlab.length) { need('gitlab', 'activité GitLab'); need('pratiques', 'pratiques'); need('croisement', 'indicateurs croisés'); }
  need('jira', 'type de travail et délai de cycle');
  if (source.get().jira) {
    need('jiraSprints', 'sprints : report, durée, fin de sprint (JiraExtract --process)');
    need('jiraTransitions', 'cycle, temps par statut, réouvertures (JiraExtract --process --history)');
  }
  need('etendu', 'appariements hors des projets retenus par l\'audit GitLab');
  items.push('Couverture dans le temps — l\'historique Sonar ne relève que violations, ncloc et sqale_debt_ratio.');
  const ul = el('ul');
  for (const t of items) ul.append(el('li', '', t));
  return section('Ce qui manque sur cette fiche', ul);
}

// ── Petits outils ──────────────────────────────────────────────────────────

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function section(title, ...children) {
  const s = el('section');
  s.append(el('h2', '', title), ...children);
  return s;
}

function table(head, rows) {
  const t = el('table'), tr = el('tr');
  for (const h of head) tr.append(el('th', '', h));
  t.append(tr);
  for (const r of rows) {
    const row = el('tr');
    for (const c of r) { const td = el('td'); td.append(c instanceof Node ? c : document.createTextNode(c ?? '')); row.append(td); }
    t.append(row);
  }
  return t;
}

/** Une ligne par mesure, une colonne par projet. Absent n'est jamais zéro. */
function grid(heads, spec, rows) {
  const t = el('table'), tr = el('tr');
  tr.append(el('th'));
  for (const h of heads) { const th = el('th'); th.append(h); tr.append(th); }
  t.append(tr);
  for (const [label, field, fmt, unit] of spec) {
    const row = el('tr');
    row.append(el('td', 'label', label));
    for (const r of rows) {
      const td = el('td', 'v');
      td.append(r ? cell(r[field], fmt, unit) : el('span', 'absent', 'absent'));
      row.append(td);
    }
    t.append(row);
  }
  return t;
}

const nf = (d) => new Intl.NumberFormat('fr-CH', { maximumFractionDigits: d });

function cell(v, fmt, unit) {
  const absent = () => el('span', 'absent', 'absent');
  if (v === undefined || v === null || v === '') return absent();
  const u = unit ? ` ${unit}` : '';
  switch (fmt) {
    case 'date': return document.createTextNode(H.day(v));
    case 'bool': return document.createTextNode(v === true ? 'oui' : v === false ? 'non' : String(v));
    case 'code': return el('code', '', v);
    case 'gate': return el('span', `gate gate-${v}`, v);
    case 'words': return document.createTextNode(Array.isArray(v) ? v.join(' ') : String(v));
    case 'int': case 'dec': case 'pct': case 'share': case 'bytes': {
      if (typeof v !== 'number') return document.createTextNode(String(v));
      if (fmt === 'pct') return document.createTextNode(`${nf(1).format(v)} %`);
      if (fmt === 'share') return document.createTextNode(`${nf(0).format(v * 100)} %`);
      if (fmt === 'bytes') return document.createTextNode(`${nf(1).format(v / 1048576)} Mo`);
      return document.createTextNode(nf(fmt === 'int' ? 0 : 2).format(v) + u);
    }
    case 'change': {
      if (typeof v !== 'object') return absent();
      const s = el('span');
      s.textContent = `${nf(2).format(v.first)} → ${nf(2).format(v.last)}`;
      return s;
    }
    case 'slope': case 'slopePct': {
      if (typeof v !== 'number') return absent();
      // Le signe et la couleur suivent ce qu'on affiche : -0,001 arrondi n'est pas une baisse.
      const digits = fmt === 'slope' ? 1 : 2, r = Number(v.toFixed(digits));
      return el('span', r > 0 ? 'up' : r < 0 ? 'down' : '', `${r > 0 ? '+' : ''}${nf(digits).format(r || 0)}${u}`);
    }
    default: return document.createTextNode(String(v) + u);
  }
}

/** Les adresses des liens (links.js) : celles saisies dans la page, sinon celles du manifeste. */
function instances() {
  return { ...source.instances(),
           sonarUrl: document.getElementById('sonar-url').value, gitlabUrl: document.getElementById('gitlab-url').value };
}

function sonarLink(key) {
  const href = Links.sonar(instances().sonarUrl, key);
  const span = el('span');
  span.append(href ? Object.assign(el('a', '', key), { href, target: '_blank', rel: 'noopener' }) : el('code', '', key));
  span.append(' ', ficheLink(`s:${key}`, '↗'));
  return span;
}

function gitlabLink(path) {
  const inst = instances(), href = Links.gitlab(inst.gitlabUrl, path);
  const span = el('span');
  span.append(href ? Object.assign(el('a', '', path), { href, target: '_blank', rel: 'noopener' }) : el('code', '', path));
  span.append(' ', ficheLink(`g:${path}`, '↗'));
  const run = Links.forProject(inst, path, null).filter(l => l.id === 'pipeline');
  if (run.length) span.append(' ', Links.anchors(run));
  return span;
}

/** Lien vers la fiche d'un autre projet, dans cette page. */
function ficheLink(ref, text) {
  const a = el('a', 'note', text);
  a.href = '#' + encodeURIComponent(ref);
  a.title = 'Ouvrir sa fiche';
  return a;
}
