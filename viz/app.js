/*
 * Le socle : lire les CSV, les reconnaître à leur en-tête, et appeler chaque
 * graphique déclaré par Viz.add(). Un graphique ne touche jamais au DOM : il
 * rend une spec Vega ou Vega-Lite, vega-embed s'occupe du reste.
 */
const Viz = {
  charts: [],
  data: {},
  /** Les vues Vega rendues, par id : pour les inspecter depuis la console. */
  views: {},
  /** Les specs rendues, avec leurs données : ce que l'export emporte. */
  specs: {},
  opts: { depth: 2 },

  /**
   * { id, title, help, needs: ['croisement', …], spec: (data, h) => spec }
   * `needs` liste les fichiers sans lesquels le graphique n'a pas de sens,
   * `uses` ceux qu'il lit en plus s'ils sont là.
   */
  add(chart) { this.charts.push(chart); },

  // Chaque fichier est reconnu par des colonnes qui lui sont propres, pas par
  // son nom : les deux inventaires s'appellent inventaire.csv.
  kinds: [
    { kind: 'gitlab', label: 'inventaire.csv (GitLab)', has: ['path', 'selectionne'],
      cmd: 'GitlabActivityAudit --out-dir ./audit' },
    { kind: 'pratiques', label: 'pratiques.csv', has: ['path', 'ci_sonar'],
      cmd: 'GitlabActivityAudit --deep --out-dir ./audit' },
    { kind: 'croisement', label: 'croisement.csv', has: ['projet', 'confiance'],
      cmd: 'CrossAudit --out ./audit/croisement.csv' },
    { kind: 'historique', label: 'inventaire-historique.csv (Sonar)', has: ['key', 'date', 'violations'],
      cmd: 'SonarAuditCheck --csv inventaire.csv' },
    { kind: 'sonar', label: 'inventaire.csv (Sonar)', has: ['key', 'analysisDate'],
      cmd: 'SonarAuditCheck --csv inventaire.csv' },
    { kind: 'appariement', label: 'appariement.csv', has: ['gauche_path', 'droite_key'],
      cmd: 'CrossAudit' },
    { kind: 'etendu', label: 'sonar-gitlab.csv (Sonar × tout GitLab)', has: ['sonar_key', 'gitlab_path'],
      cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
    { kind: 'actifsSansSonar', label: 'gitlab-actifs-sans-sonar.csv', has: ['gitlab_path', 'candidat_sonar', 'cle_lue'],
      cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
    { kind: 'sonarSansGitlab', label: 'sonar-sans-gitlab.csv', has: ['sonar_key', 'etat', 'gitlab_candidat'],
      cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
  ],

  /** Les fichiers que l'onglet « Correspondance » lit, en plus de ceux des graphiques. */
  tabKinds: { actifsSansSonar: 'onglet Correspondance', sonarSansGitlab: 'onglet Correspondance' },

  start() {
    const input = document.getElementById('files');
    input.addEventListener('change', () => this.load(input.files));
    document.getElementById('depth').addEventListener('change', e => {
      this.opts.depth = +e.target.value;
      this.render();
    });
    const header = document.querySelector('header');
    addEventListener('dragover', e => { e.preventDefault(); header.classList.add('dragging'); });
    addEventListener('dragleave', () => header.classList.remove('dragging'));
    addEventListener('drop', e => {
      e.preventDefault();
      header.classList.remove('dragging');
      this.load(e.dataTransfer.files);
    });
    if (typeof Correspondance !== 'undefined') Correspondance.tabs();
    this.render();
    this.autoload();
  },

  /**
   * Sur GitLab Pages, les CSV sont à côté de la page et data/manifest.json les
   * liste (ci/build-pages.sh) : on les charge comme des fichiers déposés. Sans
   * manifeste, ou ouverte en file://, la page attend qu'on dépose les CSV.
   * Rend le manifeste, ou null.
   */
  async autoload() {
    if (location.protocol === 'file:') return null;
    let manifest;
    try {
      const r = await fetch('data/manifest.json', { cache: 'no-cache' });
      if (!r.ok) return null;
      manifest = await r.json();
    } catch { return null; }
    const files = await Promise.all((manifest.files || []).map(async name => {
      const r = await fetch('data/' + encodeURIComponent(name), { cache: 'no-cache' });
      if (r.ok) return new File([await r.blob()], name);
      console.warn('CSV du manifeste introuvable :', name, r.status);
      return null;
    }));
    this.showSource(manifest);
    await this.load(files.filter(Boolean));
    return manifest;
  },

  /** « Généré le … », et les CSV publiés en lien, dans #generated. */
  showSource(m) {
    const p = document.getElementById('generated');
    if (!p) return;
    const t = new Date(m.generated);
    const when = Number.isNaN(t.getTime()) ? String(m.generated || '?')
      : t.toLocaleString('fr-CH', { dateStyle: 'long', timeStyle: 'short' });
    p.textContent = `Généré le ${when}${m.group ? `, groupe ${m.group}` : ''}. `;
    if (m.pipeline) {
      const a = document.createElement('a');
      a.href = m.pipeline;
      a.textContent = 'ce pipeline';
      p.append('Produit par ', a, '. ');
    }
    p.append('Fichiers : ');
    [...(m.files || []), ...(m.extras || [])].forEach((name, i) => {
      const a = document.createElement('a');
      a.href = 'data/' + encodeURIComponent(name);
      a.textContent = name;
      if (i) p.append(', ');
      p.append(a);
    });
    p.hidden = false;
  },

  async load(files) {
    for (const f of files) {
      const text = (await f.text()).replace(/^﻿/, '');
      const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
      const cols = parsed.meta.fields || [];
      const k = this.kinds.find(k => k.has.every(c => cols.includes(c)));
      if (!k) { console.warn('CSV non reconnu :', f.name, cols); continue; }
      this.data[k.kind] = parsed.data;
      this.data[k.kind].file = f.name;
    }
    this.render();
  },

  /** Les fichiers que les graphiques déclarés lisent, chargés ou non. */
  renderFiles() {
    const used = new Set([
      ...this.charts.flatMap(c => [...(c.needs || []), ...(c.uses || [])]),
      ...Object.keys(this.tabKinds)]);
    const tbody = document.querySelector('#files-needed tbody');
    tbody.innerHTML = '';
    for (const k of this.kinds.filter(k => used.has(k.kind))) {
      const rows = this.data[k.kind];
      const charts = this.charts.filter(c => (c.needs || []).includes(k.kind)).map(c => c.title);
      const optional = this.charts.filter(c => (c.uses || []).includes(k.kind)).map(c => c.title);
      if (this.tabKinds[k.kind]) charts.push(this.tabKinds[k.kind]);
      const tr = document.createElement('tr');
      tr.className = rows ? 'ok' : 'absent';
      [rows ? `✓ ${rows.file} (${rows.length} lignes)` : '✗ manquant', k.label, k.cmd,
       [...charts, ...optional.map(t => t + ' (en plus)')].join(', ')]
        .forEach((text, i) => {
          const td = document.createElement('td');
          td.textContent = text;
          if (i === 2) td.className = 'cmd';
          tr.append(td);
        });
      tbody.append(tr);
    }
  },

  render() {
    this.renderFiles();
    const main = document.getElementById('charts');
    main.innerHTML = '';
    this.specs = {};
    if (typeof Correspondance !== 'undefined') Correspondance.render(this.data);
    for (const c of this.charts) {
      if (c.step) c.limit = c.step;
      const s = document.createElement('section');
      s.id = c.id;
      s.innerHTML = `<h2></h2><div class="help"></div><div class="plot"></div><div class="more" hidden></div>`;
      s.querySelector('h2').textContent = c.title;
      s.querySelector('.help').textContent = c.help || '';
      main.append(s);
      this.draw(c, s);
    }
  },

  /** Trace un graphique dans sa section ; rappelé seul quand « plus » en élargit la liste. */
  draw(c, s) {
    const plot = s.querySelector('.plot');
    plot.className = 'plot';
    plot.textContent = '';
    const missing = (c.needs || []).filter(n => !this.data[n]);
    if (missing.length) {
      plot.className = 'missing';
      plot.textContent = 'Il manque : '
        + missing.map(n => this.kinds.find(k => k.kind === n)?.label || n).join(', ');
      return;
    }
    try {
      const spec = c.spec(this.data, H);
      // Un graphique sans rien à tracer rend null, ou une phrase qui dit pourquoi.
      if (!spec || typeof spec === 'string') {
        plot.className = 'missing';
        plot.textContent = spec || 'Aucune donnée à tracer.';
        return;
      }
      this.specs[c.id] = spec;
      this.showMore(c, s);
      vegaEmbed(plot, spec, {
        theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : undefined,
        actions: { export: true, source: true, editor: true, compiled: false } })
        .then(res => { this.views[c.id] = res.view; })
        .catch(e => this.fail(plot, e));
    } catch (e) {
      this.fail(plot, e);
    }
  },

  /**
   * Un graphique qui ne montre que les `step` premiers (c.step) déclare c.limit et c.total en
   * traçant : ici, « n sur N » et le bouton qui en montre `step` de plus.
   */
  showMore(c, s) {
    const more = s.querySelector('.more');
    more.hidden = true;
    more.textContent = '';
    if (!c.step || !(c.total > c.limit)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${Math.min(c.step, c.total - c.limit)} de plus`;
    button.addEventListener('click', () => { c.limit += c.step; this.draw(c, s); });
    more.append(`${c.limit} projets affichés sur ${c.total}. `, button);
    more.hidden = false;
  },

  fail(plot, e) {
    console.error(e);
    plot.className = 'error';
    plot.textContent = String(e && e.stack || e);
  },
};

/** Petits outils partagés par les graphiques. */
const H = {
  /** Nombre, ou null pour une cellule vide : absent n'est pas zéro. */
  num(v) {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  },
  bool(v) { return ['true', 'oui', '1', 'O'].includes(String(v).trim()); },
  /** Le namespace d'un chemin GitLab, tronqué à la profondeur choisie. */
  ns(path) {
    const parts = String(path || '').split('/');
    parts.pop();
    return parts.slice(0, Viz.opts.depth).join('/') || '(racine)';
  },
  /** Appariement sûr : ce que les vues de Vues.java retiennent aussi. */
  paired(row) { return ['exact', 'derived', 'manuel'].includes(row.confiance); },
  /** Issues par millier de lignes, depuis les colonnes sq_ de croisement.csv. */
  density(row) {
    const ncloc = H.num(row.sq_ncloc);
    if (!ncloc) return null;
    let v = H.num(row.sq_violations);
    if (v === null) {
      const parts = [row.sq_bugs, row.sq_vulnerabilities, row.sq_code_smells].map(H.num);
      if (parts.every(p => p === null)) return null;
      v = parts.reduce((a, b) => a + (b || 0), 0);
    }
    return v / ncloc * 1000;
  },
  /** Le quantile q (0–1) des nombres donnés. */
  quantile(xs, q) {
    const s = xs.filter(x => x !== null && Number.isFinite(x)).sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null;
  },
  /**
   * Le haut d'échelle qui laisse voir le gros des points : quelques valeurs
   * extrêmes écrasent sinon tout le reste en bas. null si rien ne dépasse vraiment.
   */
  cap(xs) {
    const q = H.quantile(xs, 0.95), max = Math.max(...xs.filter(x => x !== null));
    return q !== null && max > 1.5 * q ? q * 1.2 : null;
  },
  /**
   * Les n valeurs les plus fréquentes de `field` ; les autres deviennent
   * « autres ». Au-delà d'une dizaine, les couleurs ne se distinguent plus.
   */
  top(values, field, n = 10) {
    const count = {};
    for (const v of values) count[v[field]] = (count[v[field]] || 0) + 1;
    const keep = Object.keys(count).sort((a, b) => count[b] - count[a]).slice(0, n);
    const set = new Set(keep);
    for (const v of values) if (!set.has(v[field])) v[field] = 'autres';
    return keep.length < Object.keys(count).length ? [...keep, 'autres'] : keep;
  },
  /** Couleurs pour H.top : tableau10, gris pour « autres ». */
  colors(domain) {
    const t10 = ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f', '#17becf'];
    return { domain, range: domain.map((d, i) => d === 'autres' ? '#bab0ac' : t10[i % t10.length]) };
  },
  /** Un axe log lisible : une graduation par puissance de 10, « 10k », « 1M ». */
  logAxis(title) {
    return { title, values: [1, 10, 1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8], format: '~s' };
  },
  /**
   * Un libellé court pour un chemin GitLab : le premier et les deux derniers
   * segments. `seen` garde les libellés déjà pris, pour qu'ils restent uniques.
   */
  short(path, seen) {
    const p = String(path).split('/');
    let s = p.length > 3 ? `${p[0]}/…/${p.slice(-2).join('/')}` : String(path);
    if (seen) { if (seen.has(s)) s = String(path); seen.add(s); }
    return s;
  },
  /** Dates Sonar (« 2026-08-30T10:00:00+0200 ») en millisecondes. */
  date(v) {
    const t = Date.parse(String(v).replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    return Number.isFinite(t) ? t : null;
  },
};
