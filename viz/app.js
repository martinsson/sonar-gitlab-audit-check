/*
 * Le socle : appeler chaque graphique déclaré par Viz.add() avec le modèle de la source
 * (source.js : d'où viennent les données, les graphiques n'en savent rien). Un graphique ne touche
 * jamais au DOM : il rend une spec Vega ou Vega-Lite, vega-embed s'occupe du reste.
 */
const Viz = {
  charts: [],
  /** Les vues Vega rendues, par id : pour les inspecter depuis la console. */
  views: {},
  /** Les specs rendues, avec leurs données : ce que l'export emporte. */
  specs: {},
  opts: { depth: 2 },

  /** Les jeux de données que l'onglet « Correspondance » lit, en plus de ceux des graphiques. */
  tabKinds: { gitlabSansSonar: 'onglet Correspondance', sonarSansGitlab: 'onglet Correspondance' },

  /**
   * { id, title, help, needs: ['croisement', …], spec: (model, h) => spec }
   * `model` est celui de source.get(). `needs` liste les jeux de données sans lesquels
   * le graphique n'a pas de sens, `uses` ceux qu'il lit en plus s'ils sont là.
   * `place`, facultatif : l'id d'une section de l'onglet Correspondance, au-dessus de laquelle le
   * graphique se trace au lieu de l'onglet Graphiques (correspondance.js le pose).
   */
  add(chart) { this.charts.push(chart); },

  start() {
    source.changed = () => this.render();
    source.bindUi(document.getElementById('files'), document.querySelector('header'));
    Correspondance.tabs();
    document.getElementById('depth').addEventListener('change', e => {
      this.opts.depth = +e.target.value;
      this.render();
    });
    this.render();
    source.autoload().then(p => { if (p) this.showProvenance(p); });
  },

  /** « Généré le … » sous le titre (#generated), les fichiers publiés en lien avec les données. */
  showProvenance(m) {
    const p = document.getElementById('generated');
    if (!p) return;
    const t = new Date(m.generated);
    const when = Number.isNaN(t.getTime()) ? String(m.generated || '?')
      : t.toLocaleString('fr-CH', { dateStyle: 'long', timeStyle: 'short' });
    p.textContent = `Généré le ${when}. `;
    if (m.exclusionEntries != null) {
      p.append(`Liste d'exclusion : ${m.exclusionEntries} entrée${m.exclusionEntries > 1 ? 's' : ''}. `);
    }
    if (m.pipeline) {
      const a = document.createElement('a');
      a.href = m.pipeline;
      a.textContent = 'ce pipeline';
      p.append('Produit par ', a, '. ');
    }
    p.hidden = false;
    const files = document.getElementById('generated-files');
    files.textContent = 'Fichiers : ';
    m.files.forEach((f, i) => {
      const a = document.createElement('a');
      a.href = f.url;
      a.textContent = f.name;
      if (i) files.append(', ');
      files.append(a);
    });
    files.hidden = false;
  },

  /** Les jeux de données que les graphiques déclarés lisent, chargés ou non. */
  renderFiles() {
    const used = new Set([
      ...this.charts.flatMap(c => [...(c.needs || []), ...(c.uses || [])]),
      ...Object.keys(this.tabKinds)]);
    const tbody = document.querySelector('#files-needed tbody');
    tbody.innerHTML = '';
    const datasets = source.datasets().filter(k => used.has(k.kind));
    this.foldData(datasets.filter(k => k.loaded).length, datasets.length);
    for (const k of datasets) {
      const name = c => c.place ? `${c.title} (onglet Correspondance)` : c.title;
      const charts = this.charts.filter(c => (c.needs || []).includes(k.kind)).map(name);
      const optional = this.charts.filter(c => (c.uses || []).includes(k.kind)).map(name);
      if (this.tabKinds[k.kind]) charts.push(this.tabKinds[k.kind]);
      const tr = document.createElement('tr');
      tr.className = k.loaded ? 'ok' : 'absent';
      [k.loaded ? `✓ ${k.name} (${k.count} lignes)` : '✗ manquant', k.label, k.cmd,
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

  /** Repliée dès que des fichiers sont là, la liste ne prend plus le haut de la page. */
  foldData(loaded, total) {
    const box = document.getElementById('data');
    box.querySelector('summary').textContent = `Données : ${loaded} fichier(s) chargé(s) sur ${total}`;
    // Seulement quand le nombre change : ce que le lecteur a ouvert le reste.
    if (loaded !== this.loadedFiles) box.open = !loaded;
    this.loadedFiles = loaded;
  },

  render() {
    this.renderFiles();
    const model = source.get();
    const main = document.getElementById('charts');
    main.innerHTML = '';
    this.specs = {};
    this.renderFigures(model);
    Correspondance.render(model);
    for (const c of this.charts.filter(c => !c.place)) main.append(this.section(c, model));
  },

  /** Les chiffres clés (figures.js) ; rien tant qu'aucun des fichiers qu'ils comptent n'est là. */
  renderFigures(model) {
    const box = document.getElementById('figures');
    box.textContent = '';
    if (!model.gitlab && !model.croisement) return;
    for (const f of Figures.headline(model, H.paired)) {
      const card = document.createElement('div');
      card.className = 'figure';
      card.innerHTML = '<h2></h2><strong></strong><div class="meter"><span></span></div><p></p>';
      card.querySelector('h2').textContent = f.label;
      const value = card.querySelector('strong');
      value.textContent = f.value === null ? '—' : f.value.toLocaleString('fr-CH');
      if (f.unit) value.append(Object.assign(document.createElement('small'), { textContent: f.unit }));
      card.querySelector('.meter span').style.width = `${Math.round((f.share || 0) * 100)}%`;
      card.querySelector('p').textContent = f.needs ? `Il manque : ${source.label(f.needs)}` : f.detail;
      box.append(card);
    }
  },

  /** La section d'un graphique, tracée : l'onglet Graphiques ou Correspondance (c.place) l'insère. */
  section(c, model) {
    if (c.step) c.limit = c.step;
    const s = document.createElement('section');
    s.id = c.id;
    // Les liens du projet cliqué au-dessus du tracé : sous un long graphique, on ne les verrait pas.
    s.innerHTML = '<h2></h2><div class="help"></div><p class="picked" hidden></p><div class="plot"></div>'
      + '<div class="more" hidden></div>';
    s.querySelector('h2').textContent = c.title;
    s.querySelector('.help').textContent = c.help || '';
    this.draw(c, s, model);
    return s;
  },

  /** Trace un graphique dans sa section ; rappelé seul quand « de plus » en élargit la liste. */
  draw(c, s, model) {
    const plot = s.querySelector('.plot');
    plot.className = 'plot';
    plot.textContent = '';
    const missing = (c.needs || []).filter(n => !model[n]);
    if (missing.length) {
      plot.className = 'missing';
      plot.textContent = 'Il manque : '
        + missing.map(n => source.label(n)).join(', ');
      return;
    }
    try {
      const spec = c.spec(model, H);
      // Un graphique sans rien à tracer rend null, ou une phrase qui dit pourquoi.
      if (!spec || typeof spec === 'string') {
        plot.className = 'missing';
        plot.textContent = spec || 'Aucune donnée à tracer.';
        return;
      }
      this.specs[c.id] = spec;
      this.showMore(c, s, model);
      this.showPicked(s, null, this.hasLinks(spec));
      vegaEmbed(plot, spec, {
        config: vegaConfig(),
        // Le clic sur une marque qui porte un `href` (H.links) ouvre un nouvel onglet, sans opener.
        loader: { target: '_blank', rel: 'noopener' },
        actions: { export: true, source: true, editor: true, compiled: false } })
        .then(res => {
          this.views[c.id] = res.view;
          res.view.addEventListener('click', (e, item) => this.showPicked(s, item && item.datum));
        })
        .catch(e => this.fail(plot, e));
    } catch (e) {
      this.fail(plot, e);
    }
  },

  /**
   * Un graphique qui ne montre que les `step` premiers (c.step) déclare c.limit et c.total en
   * traçant : ici, « n sur N » et le bouton qui en montre `step` de plus.
   */
  showMore(c, s, model) {
    const more = s.querySelector('.more');
    more.hidden = true;
    more.textContent = '';
    if (!c.step || !(c.total > c.limit)) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${Math.min(c.step, c.total - c.limit)} de plus`;
    button.addEventListener('click', () => { c.limit += c.step; this.draw(c, s, model); });
    more.append(`${c.limit} projets affichés sur ${c.total}. `, button);
    more.hidden = false;
  },

  /**
   * Au-dessus du graphique, les liens du projet cliqué (GitLab, Sonar, pipeline d'analyse) : une infobulle
   * ne se clique pas, et `href` n'ouvre qu'un lien. Rien quand la marque n'en porte pas.
   */
  showPicked(s, datum, hint) {
    const box = s.querySelector('.picked');
    if (!box) return;
    // Au premier dessin, une ligne d'invite tient la place : le graphique ne saute pas au premier clic.
    if (hint !== undefined) {
      box.textContent = hint ? 'Cliquer sur un projet : ses liens (GitLab, Sonar, analyse) s\'affichent ici.' : '';
      box.hidden = !hint;
      return;
    }
    const links = Links.ofDatum(datum);
    if (!links.length) return;
    box.textContent = `Projet ${datum.projet} : `;
    box.append(Links.anchors(links));
    box.hidden = false;
  },

  /** Une valeur au moins du graphique porte un lien (H.links) : Vega-Lite (data.values) ou Vega (data[].values). */
  hasLinks(spec) {
    const sets = Array.isArray(spec.data) ? spec.data : [spec.data];
    return sets.some(d => d && Array.isArray(d.values) && d.values.some(v => v && v.href));
  },

  fail(plot, e) {
    console.error(e);
    plot.className = 'error';
    plot.textContent = String(e && e.stack || e);
  },
};

/** Petits outils partagés par les graphiques. */
const H = {
  /** Le namespace d'un chemin GitLab, tronqué à la profondeur choisie. */
  ns(path) {
    const parts = String(path || '').split('/');
    parts.pop();
    return parts.slice(0, Viz.opts.depth).join('/') || '(racine)';
  },
  /** Appariement sûr : ce que les vues de Vues.java retiennent aussi. */
  paired(row) { return ['exact', 'derived', 'manuel'].includes(row.confiance); },
  /** Issues par millier de lignes d'un projet Sonar (null sans lignes, ou sans aucun compte d'issues). */
  density(sonar) {
    if (!sonar || !sonar.ncloc) return null;
    let v = sonar.violations;
    if (v === null) {
      const parts = [sonar.bugs, sonar.vulnerabilities, sonar.codeSmells];
      if (parts.every(p => p === null)) return null;
      v = parts.reduce((a, b) => a + (b || 0), 0);
    }
    return v / sonar.ncloc * 1000;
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
  /** Couleurs pour H.top : les 10 séries du thème, et celle d'« autres ». */
  colors(domain) {
    return { domain, range: domain.map((d, i) => Theme.color(d === 'autres' ? 'series-other' : `series-${i % 10 + 1}`)) };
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
  /**
   * Les champs de liens d'un projet à ajouter à une valeur de graphique (Links.fields) : `href` pour
   * l'encodage du même nom, `clic` pour l'infobulle, le reste pour le panneau au-dessus du graphique.
   */
  links(path, key) { return Links.fields(source.instances(), path, key); },
  /** La ligne d'infobulle qui dit où mène le clic ; [] quand aucun lien n'est connu. */
  linkTooltip() {
    const i = source.instances();
    return i.gitlabUrl || i.sonarUrl || i.pipelineUrl ? [{ field: 'clic' }] : [];
  },
  /** Un instant (millisecondes) en « 2026-08-30 », en UTC ; « » pour l'absent. */
  day(ms) { return ms === null || ms === undefined ? '' : new Date(ms).toISOString().slice(0, 10); },
};
