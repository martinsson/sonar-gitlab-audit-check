/*
 * Jira dans la fiche : quel travail un projet reçoit, et surtout comment l'équipe travaille. Lit le
 * modèle Jira de la source (tickets, et en plus, s'ils sont fournis : sprints, tableaux, versions,
 * transitions) et la structure facultative des projets (source.js). Les mesures sont dans jira-metrics.js, les signaux dans jira-signals.js : ce fichier ne fait que les
 * montrer. La fenêtre se réduit à la volée, sans nouvel appel à Jira.
 *
 * Les types de ticket sont ceux de chaque Jira (Story, Technical, Bug…) : `Jira.classify` les range
 * en quatre familles, ce qui rend les projets comparables. Les types sont toujours montrés tels quels
 * sous la famille.
 */
const Jira = Object.assign({}, JiraMetrics, {
  /** Fenêtre choisie, partagée par l'aperçu de tous les projets et la fiche d'un projet. */
  win: { days: 90, by: 'done' },

  /** Un projet est actif s'il a au moins autant de tickets créés ou terminés dans la fenêtre. */
  minTickets: 5,

  /** Les seuils des signaux : ceux d'origine, recouverts de ce que la page a gardé. */
  th: (() => {
    const th = JiraSignals.defaults();
    try { Object.assign(th, JSON.parse(localStorage.getItem('fiche.jira.seuils') || '{}')); } catch { /* seuils d'origine */ }
    return th;
  })(),

  /** Les données prêtes à mesurer, recalculées seulement quand la source ou la structure change. */
  data() {
    const m = source.get(), jira = m.jira, st = m.structure ? m.structure.parsed : null;
    const c = Jira.memo;
    if (c && c.jira === jira && c.st === st) return c;
    const tickets = JiraMetrics.tickets(jira.tickets, st);
    Jira.memo = {
      jira, st, tickets, end: JiraMetrics.end(tickets),
      transitions: jira.transitions ? JiraMetrics.transitions(jira.transitions) : null,
      sprints: jira.sprints ? JiraMetrics.sprints(jira.sprints) : null,
    };
    return Jira.memo;
  },

  /** Les mesures d'un projet sur la fenêtre courante. */
  analyse(key) {
    const c = Jira.data(), jira = c.jira;
    const structure = JiraStructure.forProject(c.st, key);
    return JiraMetrics.analyse({
      tickets: JiraMetrics.subset(c.tickets, key), win: Jira.win, end: c.end, structure,
      transitions: c.transitions, sprints: c.sprints,
      versions: jira.versions ? JiraMetrics.versions(jira.versions, key) : null,
      board: JiraMetrics.board(jira.boards, key, structure),
    });
  },

  /** Les signaux d'une analyse, nombres en français. */
  signals(m) {
    return JiraSignals.evaluate(m, Jira.th, { n: (x, d) => nf(d).format(x), pct: x => `${nf(0).format(x * 100)} %` });
  },
});

// ── Affichage ──────────────────────────────────────────────────────────────

/** Le contrôle de fenêtre : glissière de jours, et ce qu'on compte (terminés ou créés). */
function jiraControls(max, onChange) {
  const box = el('div', 'row');
  const days = Object.assign(el('input'), { type: 'range', min: 7, max, step: 1 });
  days.value = Math.min(Jira.win.days, max);
  Jira.win.days = +days.value;
  const label = el('strong', '', `${days.value} jours`);
  days.addEventListener('input', () => { Jira.win.days = +days.value; label.textContent = `${days.value} jours`; onChange(); });
  const by = el('select');
  for (const [v, t] of [['done', 'terminés'], ['created', 'créés']]) by.append(Object.assign(el('option', '', t), { value: v }));
  by.value = Jira.win.by;
  by.addEventListener('change', () => { Jira.win.by = by.value; onChange(); });
  const l1 = el('label'); l1.append('Tickets ', by, ' sur ');
  const l2 = el('label'); l2.append(days, ' ', label);
  box.append(l1, l2);
  return box;
}

/** Une barre empilée : la part de chaque famille. `tip` ajoute au survol le détail par type. */
function familyBar(summary, tip) {
  const bar = el('div', 'fambar');
  if (!summary.total) { bar.classList.add('empty'); return bar; }
  for (const f of summary.families) {
    if (!f.n) continue;
    const seg = el('span', 'seg');
    seg.style.flex = String(f.n);
    seg.style.background = Jira.families.find(x => x.name === f.name).color;
    seg.title = `${f.name} : ${f.n}`;
    bar.append(seg);
  }
  if (tip) bar.append(familyTip(summary));
  return bar;
}

/** Le détail au survol : par famille, les types et leur nombre. */
function familyTip(summary) {
  const tip = el('div', 'tip');
  for (const f of summary.families) {
    if (!f.n) continue;
    const line = el('div');
    line.append(el('b', '', `${f.name} ${f.n}`));
    const types = [...f.types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(', ');
    line.append(el('span', 'note', ` : ${types}`));
    tip.append(line);
  }
  return tip;
}

const pctOf = (n, total) => (total ? `${nf(0).format(n / total * 100)} %` : '');
const pct = x => (x === null || x === undefined ? null : `${nf(0).format(x * 100)} %`);
const dayCell = v => (v === null ? el('span', 'absent', 'absent') : document.createTextNode(`${nf(1).format(v)} j`));
const day = ms => (ms === null || ms === undefined ? '' : new Date(ms).toLocaleDateString('fr-CH'));
/** Une valeur ou « absent » : absent n'est jamais zéro. */
const orAbsent = (v, fmt = x => String(x)) => (v === null || v === undefined ? el('span', 'absent', 'absent') : document.createTextNode(fmt(v)));

/** Un projet : les familles, leur part, puis le processus (signaux, flux, sprint, livraison, hygiène). */
function jiraProjectSection(key) {
  const body = [el('p', 'help',
    'Quel travail ce projet reçoit, et comment l\'équipe le fait avancer. Les sous-tâches et les épopées ne sont pas comptées comme travail : elles regroupent ou découpent des tickets déjà comptés.')];
  const out = el('div');
  const draw = () => {
    out.innerHTML = '';
    const c = Jira.data();
    const all = JiraMetrics.subset(c.tickets, key);
    const end = c.end;
    const m = Jira.analyse(key);
    const sum = Jira.summarize(Jira.within(all, Jira.win, end));
    out.append(el('p', 'note', activityLine(Jira.activity(all, Jira.win, end))));
    out.append(el('p', 'note', `Jusqu'au ${new Date(end).toLocaleDateString('fr-CH')} (dernier ticket créé ou terminé) : ${sum.total} ticket(s).`));
    if (!sum.total) { out.append(el('p', 'absent', 'Aucun ticket sur cette fenêtre.')); return; }
    out.append(familyBar(sum, false));
    const fams = sum.families.filter(f => f.n);
    out.append(table(['Famille', 'Tickets', 'Part', 'Cycle médian', 'Cycle p85', 'Création → résolution, médiane'],
      fams.map(f => [
        Object.assign(el('b', '', f.name), { style: `color:${Jira.families.find(x => x.name === f.name).color}` }),
        String(f.n), pctOf(f.n, sum.total),
        dayCell(Jira.quantile(f.cycle, 0.5)), dayCell(Jira.quantile(f.cycle, 0.85)), dayCell(Jira.quantile(f.resolution, 0.5))])));
    out.append(el('h2', '', 'Types de ticket'),
      table(['Type', 'Famille', 'Tickets'],
        fams.flatMap(f => [...f.types].sort((a, b) => b[1] - a[1]).map(([t, n]) => [t, f.name, String(n)]))));
    const noCycle = sum.total - fams.reduce((a, f) => a + f.cycle.length, 0);
    out.append(el('p', 'note',
      `Cycle = du premier passage « en cours » à la dernière clôture, dans l'extraction complète. ${noCycle} ticket(s) n'en ont pas : extraction légère, jamais passés en cours, ou pas encore terminés. `
      + `Avec l'historique (${source.short('jiraTransitions')}), le cycle est mesuré plus bas.`));
    out.append(signalsBlock(m, draw), flowBlock(m, c), sprintBlock(m), deliveryBlock(m), hygieneBlock(m));
  };
  body.push(jiraControls(Jira.span(JiraMetrics.subset(Jira.data().tickets, key)), draw), out);
  draw();
  body.push(el('div', 'src', `Source : ${source.short('jira')} (JiraExtract), et ses fichiers voisins s'ils sont fournis.`));
  return section(`Jira ${key}`, ...body);
}

// ── Les blocs du processus ─────────────────────────────────────────────────

/** Un bloc : un titre, une aide, puis son contenu. */
function block(title, help, ...children) {
  const b = el('div', 'jblock');
  b.append(el('h2', '', title));
  if (help) b.append(el('p', 'note', help));
  b.append(...children);
  return b;
}

/** Deux colonnes, libellé et valeur : les chiffres d'un bloc. */
function facts(pairs) {
  const t = el('table', 'facts');
  for (const [label, value] of pairs) {
    const tr = el('tr');
    tr.append(el('td', 'label', label));
    const td = el('td', 'v');
    td.append(value instanceof Node ? value : document.createTextNode(String(value)));
    tr.append(td);
    t.append(tr);
  }
  return t;
}

/** Les données qu'il faudrait pour que la mesure existe, dites en une phrase. */
function missingNote(text) { return el('p', 'absent', text); }

/** Les signaux : des pistes à discuter, groupées, et les seuils à régler. */
function signalsBlock(m, redraw) {
  const list = Jira.signals(m);
  const box = block('Signaux',
    'Des pistes de lecture, pas des verdicts : chacune dit ce qu\'on voit et le seuil qui l\'a déclenchée, à discuter avec l\'équipe. '
    + 'Un groupe sans signal veut dire aucun seuil franchi, ou des données absentes (voir les blocs plus bas).');
  const grid = el('div', 'sigroups');
  for (const g of JiraSignals.groups) {
    const col = el('div', 'sigroup');
    col.append(el('h3', '', g.label), el('p', 'note', g.help));
    const mine = list.filter(s => s.group === g.id);
    if (!mine.length) col.append(el('p', 'absent', 'Aucun signal.'));
    for (const s of mine) {
      const p = el('p', 'signal');
      p.append(el('span', '', s.text), el('span', 'note', ` (seuil : ${s.threshold})`));
      col.append(p);
    }
    grid.append(col);
  }
  box.append(grid, thresholdsEditor(redraw));
  return box;
}

/** Les seuils en champs de saisie ; ils se gardent dans le navigateur. */
function thresholdsEditor(redraw) {
  const d = el('details', 'thresholds');
  d.append(el('summary', '', 'Régler les seuils'));
  const t = el('table');
  for (const th of JiraSignals.thresholds) {
    const tr = el('tr');
    const input = Object.assign(el('input'), { type: 'number', step: 'any', value: Jira.th[th.key] });
      input.addEventListener('change', () => {
      const v = Number(input.value);
      Jira.th[th.key] = Number.isFinite(v) ? v : th.value;
      try { localStorage.setItem('fiche.jira.seuils', JSON.stringify(Jira.th)); } catch { /* sans mémoire */ }
      redraw();
    });
    const cell = el('td'); cell.append(input, ` ${th.unit}`);
    tr.append(el('td', 'label', th.label), cell);
    t.append(tr);
  }
  const reset = el('button', '', 'Seuils d\'origine');
  reset.addEventListener('click', () => {
    Object.assign(Jira.th, JiraSignals.defaults());
    try { localStorage.removeItem('fiche.jira.seuils'); } catch { /* sans mémoire */ }
    redraw();
  });
  d.append(t, reset);
  return d;
}

/** Des barres en SVG : une série ou deux (`series` : [{ label, color, values }]). */
function barChart(labels, series, opts = {}) {
  const NS = 'http://www.w3.org/2000/svg';
  const w = opts.width || Math.max(320, labels.length * (series.length * 10 + 8) + 40), h = opts.height || 140;
  const pad = { l: 28, r: 6, t: 8, b: 22 };
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('width', w); svg.setAttribute('height', h);
  svg.setAttribute('class', 'chart');
  const add = (tag, attrs, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    svg.append(e);
    return e;
  };
  const slot = (w - pad.l - pad.r) / labels.length, bw = Math.max(3, Math.min(14, (slot - 4) / series.length));
  const y = v => h - pad.b - (v / max) * (h - pad.t - pad.b);
  add('line', { x1: pad.l, x2: w - pad.r, y1: h - pad.b, y2: h - pad.b, class: 'axis' });
  add('text', { x: pad.l - 4, y: pad.t + 4, 'text-anchor': 'end', class: 'tick' }, String(max));
  add('text', { x: pad.l - 4, y: h - pad.b, 'text-anchor': 'end', class: 'tick' }, '0');
  labels.forEach((lab, i) => {
    const x0 = pad.l + i * slot + (slot - bw * series.length) / 2;
    series.forEach((s, j) => {
      const v = s.values[i];
      const r = add('rect', { x: x0 + j * bw, y: y(v), width: bw - 1, height: h - pad.b - y(v), style: `fill: ${s.color}` });
      r.append(Object.assign(document.createElementNS(NS, 'title'), { textContent: `${lab} · ${s.label} : ${v}` }));
    });
    if (labels.length <= 16 || i % Math.ceil(labels.length / 12) === 0) {
      add('text', { x: pad.l + i * slot + slot / 2, y: h - 6, 'text-anchor': 'middle', class: 'tick' }, lab);
    }
  });
  const wrap = el('div', 'chartbox');
  wrap.append(svg);
  if (series.length > 1) {
    const legend = el('p', 'note');
    for (const s of series) { const sw = el('span', 'swatch'); sw.style.background = s.color; legend.append(sw, `${s.label}   `); }
    wrap.append(legend);
  }
  return wrap;
}

const CREATED = 'var(--series-1)', RESOLVED = 'var(--series-5)';

function flowBlock(m, c) {
  const f = m.flow;
  const wk = d => new Date(d).toLocaleDateString('fr-CH', { day: '2-digit', month: '2-digit' });
  const out = block('Flux',
    `Comment le travail avance, sur ${m.days} jours jusqu'au ${day(m.end)}. En cours = tickets dont le statut est « en cours », en revue, en test ou en attente (par catégorie Jira, ou selon jira-structure.yaml).`);
  out.append(facts([
    ['Créés / terminés', `${f.created} / ${f.resolved}`],
    ['Débit', `${nf(1).format(f.perWeek)} tickets terminés par semaine`],
    ['En cours maintenant', String(f.wip)],
    ['Travail en cours en semaines de débit', orAbsent(f.wipWeeks, x => `${nf(1).format(x)} sem.`)],
    ['Stock (créés − terminés)', `${f.backlogDelta > 0 ? '+' : ''}${f.backlogDelta}`],
    ['Corrections parmi les tickets créés', orAbsent(f.bugShare, pct)],
  ]));
  out.append(el('h3', '', 'Créés et terminés par semaine'),
    barChart(f.weekly.map(w => wk(w.to)),
      [{ label: 'créés', color: CREATED, values: f.weekly.map(w => w.created) },
       { label: 'terminés', color: RESOLVED, values: f.weekly.map(w => w.resolved) }]),
    el('p', 'note', 'Semaines finissant à la date indiquée. Des barres bleues durablement plus hautes que les vertes : le stock grossit.'));

  const a = f.ages;
  out.append(el('h3', '', 'Âge des tickets en cours'));
  if (!a.n) out.append(el('p', 'absent', 'Aucun ticket en cours.'));
  else {
    out.append(el('p', 'note',
      `${a.n} tickets en cours ; âge médian ${nf(0).format(a.median)} j, p85 ${nf(0).format(a.p85)} j, mesuré depuis leur ${a.basis}. `
      + (a.basis === 'création' ? 'Sans historique, c\'est un maximum : un ticket créé tôt a pu être commencé tard. ' : '')
      + 'Les plus vieux sont à regarder en premier : ce sont les tickets « zombies ».'),
      table(['Ticket', 'Type', 'Statut', 'Âge'], a.oldest.map(t => [t.key, t.type, t.status, `${nf(0).format(t.age)} j`])));
  }

  const b = f.bursts;
  out.append(el('h3', '', 'Clôtures par jour de la semaine'));
  if (!b.n) out.append(el('p', 'absent', 'Aucune clôture sur la fenêtre.'));
  else {
    out.append(barChart(['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'], [{ label: 'terminés', color: RESOLVED, values: b.perWeekday }], { width: 300, height: 110 }),
      el('p', 'note', `${b.n} clôtures sur ${b.activeDays} jour(s) distinct(s) ; le jour le plus chargé, le ${b.busiest.day}, en compte ${b.busiest.n} (${pct(b.busiestShare)}).`));
  }
  out.append(historyBlock(m, c));
  return out;
}

function historyBlock(m, c) {
  const h = m.history;
  const out = el('div');
  out.append(el('h3', '', 'Historique des statuts'));
  if (!h) {
    out.append(missingNote(c.transitions
      ? `${source.short('jiraTransitions')} est chargé, mais ne contient rien pour ce projet (projet inactif à l'extraction ?).`
      : `Pas d'historique : fournir ${source.short('jiraTransitions')} (JiraExtract --process --history) pour le cycle, le temps par statut et les réouvertures.`));
    return out;
  }
  out.append(facts([
    ['Cycle médian', orAbsent(h.cycle.median, x => `${nf(1).format(x)} j`)],
    ['Cycle p85', orAbsent(h.cycle.p85, x => `${nf(1).format(x)} j`)],
    ['p85 / médiane', orAbsent(h.cycle.dispersion, x => `×${nf(1).format(x)}`)],
    ['Tickets mesurés', `${h.cycle.n} sur ${h.resolved} terminés`],
    ['Terminés sans être passés « en cours »', `${h.noProgress.n} sur ${h.noProgress.of}${h.noProgress.share === null ? '' : ` (${pct(h.noProgress.share)})`}`],
    ['Rouverts après une clôture', `${h.reopen.n} sur ${h.reopen.of}${h.reopen.share === null ? '' : ` (${pct(h.reopen.share)})`}`],
  ]));
  out.append(el('h3', '', 'Temps passé par statut (tickets terminés)'),
    table(['Statut', 'Étape', 'Tickets', 'Médiane', 'p85'],
      h.statuses.map(s => [s.name, (JiraStructure.STAGES.find(x => x[0] === s.stage) || [0, 'autre'])[1], String(s.n), dayCell(s.median), dayCell(s.p85)])),
    el('p', 'note', 'Le temps de chaque ticket dans ce statut, de sa création à sa clôture ; la médiane porte sur les tickets qui y sont passés. '
      + 'Les statuts « à faire » mesurent l\'attente avant le démarrage. Les noms de statut propres au projet se rangent par étape dans jira-structure.yaml. '
      + 'Limite : un ticket rouvert et pas encore refermé n\'est pas dans l\'extraction, la part de rouverts est un minimum.'));
  return out;
}

function sprintBlock(m) {
  const s = m.sprint;
  const out = block('Sprint',
    `Pour les équipes scrum : ce qui est reporté d'un sprint à l'autre, la durée des sprints, ce qui est fini à temps. Lu dans le champ Sprint des tickets (--process), les dates dans ${source.short('jiraSprints')}.`);
  out.append(el('p', 'note', `Tableau Jira : ${m.board || `inconnu (${source.short('jiraBoards')} absent, ou sans Jira Software)`}.`));
  if (!m.process) { out.append(missingNote('Extraction --activity : pas de sprints. Relancer avec --process.')); return out; }
  if (!s) { out.append(missingNote('Aucun ticket de ce projet n\'a de sprint (champ Sprint introuvable, vide, ou équipe kanban).')); return out; }
  out.append(facts([
    ['Tickets dans un sprint', `${s.withSprint}${s.coverage === null ? '' : ` ; ${pct(s.coverage)} des tickets actifs de la fenêtre`}`],
    ['Passés par au moins 2 sprints (terminés dans la fenêtre ou ouverts)', `${s.carryOver.n} sur ${s.carryOver.of}${s.carryOver.share === null ? '' : ` (${pct(s.carryOver.share)})`}`],
    ['Durée des sprints', s.length.median === null ? el('span', 'absent', 'absent') : `médiane ${nf(0).format(s.length.median)} j (de ${nf(0).format(s.length.min)} à ${nf(0).format(s.length.max)})`],
    [`Terminés dans le sprint (${s.closed} sprints finis dans la fenêtre)`, orAbsent(s.completion, pct)],
    ['… en points', orAbsent(s.pointsCompletion, pct)],
    ['Terminés dans les 2 derniers jours du sprint', orAbsent(s.endRush, pct)],
  ]));
  out.append(el('h3', '', 'Sprints'),
    table(['Sprint', 'État', 'Début', 'Fin', 'Durée', 'Tickets', 'Finis', 'Fin de sprint', 'Points finis / engagés'],
      s.sprints.slice(-12).map(r => [r.name, r.state, day(r.start), day(r.end),
        r.length === null ? '' : `${nf(0).format(r.length)} j`, String(r.committed), String(r.done), String(r.rush),
        r.points ? `${nf(1).format(r.pointsDone)} / ${nf(1).format(r.points)}` : ''])),
    el('p', 'note', `Les 12 derniers sur ${s.sprints.length}. « Finis » : résolus entre le début et la fin du sprint (à 12 h près) ; un ticket reporté compte dans chaque sprint où il figure, fini dans le dernier. `
      + '« Fin de sprint » : parmi les finis, ceux de moins de 2 jours avant la fin.'
      + (s.datesMissing ? ' Des sprints n\'ont pas de dates (API agile absente ou sans droit) : leurs lignes sont incomplètes.' : '')));
  return out;
}

function deliveryBlock(m) {
  const d = m.delivery;
  const out = block('Livraison',
    'Comment ce qui est fini arrive en production : une version par lot ou au fil de l\'eau, des épopées de quelle taille. Versions corrigées et épopées lues avec --process.');
  if (!m.process) { out.append(missingNote('Extraction --activity : ni versions corrigées ni épopées. Relancer avec --process.')); return out; }
  if (!d.versions) out.append(missingNote(`Pas de ${source.short('jiraVersions')} : fournir le fichier de --process pour les versions publiées.`));
  else {
    const v = d.versions;
    out.append(facts([
      ['Versions publiées sur la fenêtre', String(v.released.length)],
      ['Écart médian entre deux versions', orAbsent(v.medianGapDays, x => `${nf(0).format(x)} j`)],
      ['Tickets terminés avec une version', String(v.withVersion)],
      ['La plus grosse version', v.biggest ? `${v.biggest.name} : ${v.biggest.n} tickets (${pct(v.biggest.share)})` : el('span', 'absent', 'absent')],
    ]));
    if (v.released.length) {
      out.append(table(['Version', 'Publiée le', 'Tickets terminés'], v.released.map(r => [r.name, day(r.date), String(r.tickets)])));
    }
  }
  const e = d.epics;
  out.append(el('h3', '', 'Épopées'));
  if (!e || !e.n) out.append(missingNote('Aucun ticket rattaché à une épopée sur la fenêtre (champ Epic Link introuvable ou non utilisé).'));
  else {
    out.append(facts([
      ['Épopées avec des tickets (créés ou terminés dans la fenêtre, ou ouverts)', String(e.n)],
      ['Tickets par épopée, médiane', orAbsent(e.median, x => nf(0).format(x))],
    ]),
      table(['Les plus grosses', 'Tickets'], e.biggest.map(x => [x.key, String(x.n)])));
  }
  if (e && e.openCount) {
    out.append(table(['Épopée ouverte', 'Âge'], e.open.map(x => [x.key, `${nf(0).format(x.age)} j`])),
      el('p', 'note', `${e.openCount} épopées ouvertes dans l'extraction, les 5 plus anciennes ci-dessus. Une épopée sans activité récente n'y est pas : l'extraction ne lit que les tickets créés, résolus ou en cours dans la fenêtre.`));
  }
  return out;
}

function hygieneBlock(m) {
  const y = m.hygiene;
  const out = block('Hygiène',
    'Ce que les tickets disent d\'eux-mêmes : estimation et rattachement des tickets créés dans la fenêtre, version des tickets terminés.');
  if (!y) { out.append(missingNote('Extraction --activity : champs non lus. Relancer avec --process.')); return out; }
  const row = (label, x) => [label, x.unused ? el('span', 'absent', 'champ jamais rempli dans ce projet')
    : x.share === null ? el('span', 'absent', 'aucun ticket') : `${x.missing} sur ${x.n} (${pct(x.share)})`];
  out.append(facts([
    row('Sans estimation (points)', y.points),
    row('Sans épopée ni parent', y.epic),
    row('Terminés sans version corrigée', y.version),
  ]));
  return out;
}

/** Choisir quel projet Jira va avec la fiche ; la page se souvient du choix. */
function jiraSection(jira, ref, path, analysed = null) {
  const keys = [...new Set(jira.tickets.map(t => t.projet).filter(Boolean))].sort();
  const memo = `jira.${ref}`;
  let key = store.get(memo);
  // Un choix fait sur la page l'emporte ; sinon le projet Jira de l'analyse ciblée de cette fiche.
  // L'analyse ciblée peut porter plusieurs projets Jira, séparés par des virgules.
  const own = (analysed || '').split(',').find(k => keys.includes(k));
  if (!keys.includes(key) && own) key = own;
  if (!keys.includes(key)) {
    // À défaut de choix : le projet dont la clé est un mot du chemin ou de la clé Sonar.
    const words = String(path).toLowerCase().split(/[^a-z0-9]+/);
    key = keys.find(k => words.includes(k.toLowerCase())) || '';
  }
  const holder = el('div');
  const pick = el('select');
  pick.append(Object.assign(el('option', '', '(aucun)'), { value: '' }));
  for (const k of keys) pick.append(Object.assign(el('option', '', k), { value: k }));
  pick.value = key;
  const show = () => { holder.innerHTML = ''; if (pick.value) holder.append(jiraProjectSection(pick.value)); };
  pick.addEventListener('change', () => { store.set(memo, pick.value); show(); });
  const label = el('label'); label.append('Projet Jira de cette fiche : ', pick);
  show();
  const wrap = el('div');
  wrap.append(section('Jira', el('p', 'help',
    "Le lien entre un projet Jira et un projet GitLab ou Sonar n'est pas dans les données : à choisir ici, la page s'en souvient."), label), holder);
  return wrap;
}

/** Une phrase par projet : ce qui entre, ce qui sort, ce qui traîne. */
function activityLine(a) {
  const cycle = a.cycle === null ? 'cycle estimé : aucun terminé' : `cycle estimé ≈ ${nf(0).format(a.cycle)} j`;
  return `${a.created} créés · ${a.resolved} terminés · ${a.wip} en cours maintenant · ${cycle}`;
}

/** Le titre de l'aperçu d'un projet : ce que les mesures disent en une ligne. */
function headline(m) {
  const bits = [];
  if (m.board) bits.push(m.board);
  const f = m.flow;
  bits.push(`${nf(1).format(f.perWeek)} terminés / sem.`);
  if (f.wipWeeks !== null) bits.push(`en cours ≈ ${nf(1).format(f.wipWeeks)} sem. de débit`);
  if (m.sprint && m.sprint.carryOver.share !== null) bits.push(`reportés ${pct(m.sprint.carryOver.share)}`);
  if (m.history && m.history.cycle.dispersion !== null) bits.push(`p85/médiane ×${nf(1).format(m.history.cycle.dispersion)}`);
  if (f.bugShare !== null) bits.push(`corrections ${pct(f.bugShare)}`);
  return bits.join(' · ');
}

/** Les projets actifs du fichier : une ligne chacun, le détail par type au survol. */
function jiraOverviewSection(jira) {
  const keys = [...new Set(jira.tickets.map(t => t.projet).filter(Boolean))].sort();
  const list = el('ul', 'jiralist');
  const hidden = el('p', 'note');
  const sortBy = el('select');
  for (const [v, t] of [['activity', 'activité'], ['signals', 'nombre de signaux']]) sortBy.append(Object.assign(el('option', '', t), { value: v }));
  const draw = () => {
    list.innerHTML = '';
    const c = Jira.data(), end = c.end;
    let idle = 0;
    const active = keys.map(k => {
      const mine = JiraMetrics.subset(c.tickets, k);
      return { k, a: Jira.activity(mine, Jira.win, end), sum: Jira.summarize(Jira.within(mine, Jira.win, end)) };
    }).filter(p => p.a.touched >= Jira.minTickets || !++idle);
    for (const p of active) { p.m = Jira.analyse(p.k); p.sig = Jira.signals(p.m); }
    active.sort(sortBy.value === 'signals' ? (x, y) => y.sig.length - x.sig.length || y.a.touched - x.a.touched : (x, y) => y.a.touched - x.a.touched);
    for (const { k, a, sum, m, sig } of active) {
      const li = el('li');
      const link = Object.assign(el('a', '', k), { href: '#j:' + encodeURIComponent(k), title: 'Ouvrir le détail du projet' });
      li.append(link, el('span', 'note', ` ${activityLine(a)}`), el('br'), el('span', 'note', headline(m)), signalBadges(sig), familyBar(sum, true));
      list.append(li);
    }
    hidden.textContent = `${active.length} projet(s) actif(s) ; ${idle} sous le seuil, masqués.`;
  };
  sortBy.addEventListener('change', draw);
  const legend = el('p', 'note');
  for (const f of Jira.families) {
    const sw = el('span', 'swatch'); sw.style.background = f.color;
    legend.append(sw, `${f.name}   `);
  }
  const min = Object.assign(el('input'), { type: 'number', min: 1, value: Jira.minTickets });
  min.className = 'narrow';
  min.addEventListener('input', () => { Jira.minTickets = Math.max(1, +min.value || 1); draw(); });
  const minLabel = el('label'); minLabel.append('Actif : au moins ', min, ' tickets créés ou terminés');
  const sortLabel = el('label'); sortLabel.append('Trier par ', sortBy);
  const controls = jiraControls(Jira.span(Jira.data().tickets), draw);
  controls.append(minLabel, sortLabel);
  const s = section('Projets Jira actifs',
    el('p', 'help', `Les projets de ${source.short('jira')}, sans lien avec GitLab. Cliquer un projet ouvre son détail ; survoler une barre donne le nombre de tickets de chaque type. `
      + 'Le travail en cours est l\'état au moment de l\'extraction ; beaucoup de travail en cours pour peu de tickets terminés, c\'est du travail commencé et pas fini.'),
    controls, legend, hidden, list,
    el('div', 'src', `Source : ${source.short('jira')} (JiraExtract --activity ou --process).`));
  draw();
  return s;
}

/** Un badge par groupe de signaux, avec leur nombre ; les textes au survol. */
function signalBadges(sig) {
  const box = el('span', 'badges');
  for (const g of JiraSignals.groups) {
    const mine = sig.filter(s => s.group === g.id);
    if (!mine.length) continue;
    const b = el('span', 'badge', `${g.label} ${mine.length}`);
    b.title = mine.map(s => s.text).join('\n');
    box.append(' ', b);
  }
  return box;
}

/** La page d'un projet Jira seul (#j:CLE) : son détail, sans lien à Sonar ni à GitLab. */
function jiraProjectPage(key) {
  const back = el('p');
  back.append(Object.assign(el('a', '', '← Tous les projets Jira'), { href: '#' }));
  const wrap = el('div');
  wrap.append(el('h1', '', `Jira ${key}`), back, jiraProjectSection(key));
  return wrap;
}
