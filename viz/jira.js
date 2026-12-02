/*
 * Jira dans la fiche : quel genre de travail un projet reçoit, et en combien de temps il passe de
 * « en cours » à « terminé ». Lit jira-tickets.csv (JiraExtract) : un ticket par ligne, avec son type
 * et ses dates. La fenêtre se réduit à la volée, sans nouvel appel à Jira : on extrait large
 * (JiraExtract --days 90), la page filtre.
 *
 * Les types de ticket sont ceux de chaque Jira (Story, Technical, Bug…) : `Jira.classify` les range
 * en quatre familles, ce qui rend les projets comparables. Les types sont toujours montrés tels quels
 * sous la famille.
 */
const Jira = {
  /** Fenêtre choisie, partagée par l'aperçu de tous les projets et la fiche d'un projet. */
  win: { days: 90, by: 'done' },

  /** Un projet est actif s'il a au moins autant de tickets créés ou terminés dans la fenêtre. */
  minTickets: 5,

  /** Les familles, dans l'ordre d'affichage, avec leur couleur. */
  families: [
    { name: 'Fonctionnel', color: '#4e79a7' },
    { name: 'Technique', color: '#f28e2b' },
    { name: 'Correction', color: '#e15759' },
    { name: 'Autre', color: '#bab0ac' },
  ],

  /**
   * La famille d'un type de ticket, ou null pour ce qui n'est pas du travail livré (sous-tâches,
   * épopées : un epic regroupe des tickets déjà comptés). Le technique passe avant le fonctionnel,
   * pour que « Technical story » soit technique.
   */
  classify(type, subtask) {
    if (H.bool(subtask)) return null;
    const t = String(type || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    if (/\bepic\b|epopee/.test(t)) return null;
    if (/bug|defect|defaut|anomalie|incident|probleme|hotfix|correction/.test(t)) return 'Correction';
    if (/tech|spike|chore|maintenance|refactor|dette|devops|infra|upgrade|task|tache|enabler/.test(t)) return 'Technique';
    if (/story|recit|feature|fonctionnalit|improvement|amelioration|evolution|demande|besoin/.test(t)) return 'Fonctionnel';
    return 'Autre';
  },

  /** « 2026-03-02 09:00:00 » (heure locale de l'extraction) en millisecondes, ou null. */
  time(v) {
    if (!v) return null;
    const t = Date.parse(String(v).trim().replace(' ', 'T'));
    return Number.isFinite(t) ? t : null;
  },

  /** Les tickets d'un projet (ou de tous), prêts à compter : famille, dates en ms, délais en jours. */
  tickets(rows) {
    return rows.map(r => ({
      projet: r.projet,
      type: r.type || '(sans type)',
      family: Jira.classify(r.type, r.sous_tache),
      created: Jira.time(r.cree_le),
      done: Jira.time(r.termine_le) ?? Jira.time(r.resolu_le),
      cycle: H.num(r.delai_cycle_j),
      resolution: H.num(r.delai_resolution_j),
      inProgress: Jira.time(r.en_cours_le),
      category: r.categorie_statut,
    }));
  },

  /**
   * La date de fin de la fenêtre : le dernier ticket créé ou terminé, non l'horloge, pour qu'un vieux
   * CSV reste lisible. Jamais la date de mise à jour : un commentaire tardif la déplace.
   */
  end(tickets) {
    const ts = tickets.flatMap(t => [t.created, t.done]).filter(t => t !== null);
    return ts.length ? Math.max(...ts) : null;
  },

  /** Les jours couverts par l'extraction, bornés à une année : le haut de la glissière. */
  span(tickets) {
    const end = Jira.end(tickets);
    const first = Math.min(...tickets.map(t => t.created).filter(t => t !== null));
    if (end === null || !Number.isFinite(first)) return 90;
    return Math.max(7, Math.min(365, Math.ceil((end - first) / 864e5)));
  },

  /** Les tickets de la fenêtre : terminés dans les N jours, ou créés dans les N jours. */
  within(tickets, win, end) {
    const from = end - win.days * 864e5;
    const key = win.by === 'created' ? 'created' : 'done';
    return tickets.filter(t => t.family && t[key] !== null && t[key] >= from && t[key] <= end);
  },

  /**
   * L'activité d'un projet : tickets créés, terminés dans la fenêtre, et en cours maintenant (un
   * instantané, hors fenêtre). Le cycle estimé est celui de la loi de Little, travail en cours divisé
   * par le débit : sans historique, il dit déjà si on commence plus qu'on ne finit.
   */
  activity(tickets, win, end) {
    const from = end - win.days * 864e5;
    const inWin = v => v !== null && v >= from && v <= end;
    const own = tickets.filter(t => t.family);
    const created = own.filter(t => inWin(t.created)).length;
    const resolved = own.filter(t => inWin(t.done)).length;
    const touched = own.filter(t => inWin(t.created) || inWin(t.done)).length;
    const wip = own.filter(t => t.category === 'indeterminate').length;
    return { touched, created, resolved, wip, cycle: resolved ? wip / (resolved / win.days) : null };
  },

  /** Le nombre de tickets par famille et par type, et les délais de chaque famille. */
  summarize(tickets) {
    const fam = new Map(Jira.families.map(f => [f.name, { name: f.name, n: 0, types: new Map(), cycle: [], resolution: [] }]));
    for (const t of tickets) {
      const f = fam.get(t.family);
      f.n++;
      f.types.set(t.type, (f.types.get(t.type) || 0) + 1);
      if (t.cycle !== null) f.cycle.push(t.cycle);
      if (t.resolution !== null) f.resolution.push(t.resolution);
    }
    return { total: tickets.length, families: [...fam.values()] };
  },
};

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
const dayCell = v => (v === null ? el('span', 'absent', 'absent') : document.createTextNode(`${nf(1).format(v)} j`));

/** Un projet : les familles, leur part, et le temps entre « en cours » et « terminé ». */
function jiraProjectSection(rows, key) {
  const all = Jira.tickets(rows.filter(r => r.projet === key));
  const body = [el('p', 'help',
    'Quel travail ce projet reçoit. Les sous-tâches et les épopées ne sont pas comptées : elles regroupent ou découpent des tickets déjà comptés.')];
  const out = el('div');
  const draw = () => {
    out.innerHTML = '';
    const end = Jira.end(all);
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
        dayCell(H.quantile(f.cycle, 0.5)), dayCell(H.quantile(f.cycle, 0.85)), dayCell(H.quantile(f.resolution, 0.5))])));
    out.append(el('h2', '', 'Types de ticket'),
      table(['Type', 'Famille', 'Tickets'],
        fams.flatMap(f => [...f.types].sort((a, b) => b[1] - a[1]).map(([t, n]) => [t, f.name, String(n)]))));
    const noCycle = sum.total - fams.reduce((a, f) => a + f.cycle.length, 0);
    out.append(el('p', 'note',
      `Cycle = du premier passage « en cours » à la dernière clôture. ${noCycle} ticket(s) n'en ont pas : jamais passés en cours, ou pas encore terminés. `
      + 'Un ticket qui saute « en cours » n\'a pas de cycle, mais garde son délai de création à résolution.'));
  };
  body.push(jiraControls(Jira.span(all), draw), out);
  draw();
  body.push(el('div', 'src', 'Source : jira-tickets.csv (JiraExtract).'));
  return section(`Jira ${key}`, ...body);
}

/** Choisir quel projet Jira va avec la fiche ; la page se souvient du choix. */
function jiraSection(rows, ref, path) {
  const keys = [...new Set(rows.map(r => r.projet).filter(Boolean))].sort();
  const memo = `jira.${ref}`;
  let key = store.get(memo);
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
  const show = () => { holder.innerHTML = ''; if (pick.value) holder.append(jiraProjectSection(rows, pick.value)); };
  pick.addEventListener('change', () => { store.set(memo, pick.value); show(); });
  const label = el('label'); label.append('Projet Jira de cette fiche : ', pick);
  show();
  const wrap = el('div');
  wrap.append(section('Jira', el('p', 'help',
    "Le lien entre un projet Jira et un projet GitLab ou Sonar n'est pas dans les CSV : à choisir ici, la page s'en souvient."), label), holder);
  return wrap;
}

/** Une phrase par projet : ce qui entre, ce qui sort, ce qui traîne. */
function activityLine(a) {
  const cycle = a.cycle === null ? 'cycle estimé : aucun terminé' : `cycle estimé ≈ ${nf(0).format(a.cycle)} j`;
  return `${a.created} créés · ${a.resolved} terminés · ${a.wip} en cours maintenant · ${cycle}`;
}

/** Les projets actifs du fichier : une ligne chacun, le détail par type au survol. */
function jiraOverviewSection(rows) {
  const keys = [...new Set(rows.map(r => r.projet).filter(Boolean))].sort();
  const all = Jira.tickets(rows);
  const list = el('ul', 'jiralist');
  const hidden = el('p', 'note');
  const draw = () => {
    list.innerHTML = '';
    const end = Jira.end(all);
    let idle = 0;
    const active = keys.map(k => {
      const mine = all.filter(t => t.projet === k);
      return { k, a: Jira.activity(mine, Jira.win, end), sum: Jira.summarize(Jira.within(mine, Jira.win, end)) };
    }).filter(p => p.a.touched >= Jira.minTickets || !++idle)
      .sort((x, y) => y.a.touched - x.a.touched);
    for (const { k, a, sum } of active) {
      const li = el('li');
      li.append(el('code', '', k), el('span', 'note', ` ${activityLine(a)}`), familyBar(sum, true));
      list.append(li);
    }
    hidden.textContent = `${active.length} projet(s) actif(s) ; ${idle} sous le seuil, masqués.`;
  };
  const legend = el('p', 'note');
  for (const f of Jira.families) {
    const sw = el('span', 'swatch'); sw.style.background = f.color;
    legend.append(sw, `${f.name}   `);
  }
  const min = Object.assign(el('input'), { type: 'number', min: 1, value: Jira.minTickets });
  min.style.width = '4em';
  min.addEventListener('input', () => { Jira.minTickets = Math.max(1, +min.value || 1); draw(); });
  const minLabel = el('label'); minLabel.append('Actif : au moins ', min, ' tickets créés ou terminés');
  const controls = jiraControls(Jira.span(all), draw);
  controls.append(minLabel);
  const s = section('Projets Jira actifs',
    el('p', 'help', 'Les projets du fichier jira-tickets.csv, sans lien avec GitLab. Survoler une barre donne le nombre de tickets de chaque type. '
      + 'Le travail en cours est l\'état au moment de l\'extraction ; beaucoup de travail en cours pour peu de tickets terminés, c\'est du travail commencé et pas fini.'),
    controls, legend, hidden, list,
    el('div', 'src', 'Source : jira-tickets.csv (JiraExtract --activity).'));
  draw();
  return s;
}
