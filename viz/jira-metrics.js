/*
 * Les mesures de processus Jira : comment une équipe travaille, lu dans les CSV de JiraExtract.
 * Pur : pas de DOM, rien d'autre que des fonctions des données vers des nombres, donc testable
 * avec `node` (voir jira-metrics.check.js). La page, jira.js, ne fait que les montrer.
 *
 * Trois niveaux de données, chacun en plus du précédent ; une mesure sans ses données vaut null, et
 * « absent » n'est jamais zéro :
 *   - jira-tickets.csv de --activity : type, statut, dates de création et de résolution ;
 *   - le même de --process (colonnes points, nb_sprints, sprint_ids), avec jira-sprints.csv,
 *     jira-projets.csv et jira-versions.csv ;
 *   - jira-transitions.csv de --process --history : l'historique des statuts.
 *
 * Le début et la fin du cycle, ce qu'est « en cours », « en revue » ou « en attente », viennent
 * de la structure (jira-structure.js) passée en entrée : aucun nom de statut ici.
 * Jamais « updated » / mis_a_jour_le : un commentaire tardif le déplace.
 */
const JS_STRUCTURE = typeof JiraStructure !== 'undefined' ? JiraStructure : require('./jira-structure.js');

const DAY = 864e5;

const JiraMetrics = {
  DAY,

  // ── Lecture des CSV ──────────────────────────────────────────────────────

  num(v) {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  },

  bool(v) { return ['true', 'oui', '1', 'O'].includes(String(v ?? '').trim()); },

  /** Le quantile q (0–1) des nombres donnés ; null s'il n'y en a pas. */
  quantile(xs, q) {
    const s = xs.filter(x => x !== null && x !== undefined && Number.isFinite(x)).sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : null;
  },

  /** « 2026-03-02 09:00:00 » (heure locale de l'extraction) ou « 2026-03-10 » en millisecondes, ou null. */
  time(v) {
    if (!v) return null;
    const t = Date.parse(String(v).trim().replace(' ', 'T'));
    return Number.isFinite(t) ? t : null;
  },

  /** Les familles, dans l'ordre d'affichage, avec leur couleur. */
  families: [
    { name: 'Fonctionnel', color: '#4e79a7' },
    { name: 'Technique', color: '#f28e2b' },
    { name: 'Correction', color: '#e15759' },
    { name: 'Autre', color: '#bab0ac' },
  ],

  isEpic(type) {
    return /\bepic\b|epopee/.test(JS_STRUCTURE.norm(type));
  },

  /**
   * La famille d'un type de ticket, ou null pour ce qui n'est pas du travail livré (sous-tâches,
   * épopées : un epic regroupe des tickets déjà comptés). Le technique passe avant le fonctionnel,
   * pour que « Technical story » soit technique.
   */
  classify(type, subtask) {
    if (JiraMetrics.bool(subtask)) return null;
    const t = JS_STRUCTURE.norm(type);
    if (JiraMetrics.isEpic(type)) return null;
    if (/bug|defect|defaut|anomalie|incident|probleme|hotfix|correction/.test(t)) return 'Correction';
    if (/tech|spike|chore|maintenance|refactor|dette|devops|infra|upgrade|task|tache|enabler/.test(t)) return 'Technique';
    if (/story|recit|feature|fonctionnalit|improvement|amelioration|evolution|demande|besoin/.test(t)) return 'Fonctionnel';
    return 'Autre';
  },

  /**
   * Les tickets, prêts à compter. `structure` est le fichier lu par JiraStructure.parse, ou null.
   * `process` dit si le CSV vient de --process : seules ses colonnes disent les sprints, les points,
   * les versions et l'épopée ; sans elles ces champs n'ont pas été lus, ce n'est pas « aucun ».
   */
  tickets(rows, structure) {
    const process = rows.length > 0 && 'sprint_ids' in rows[0];
    const cache = new Map();
    const list = rows.map(r => {
      if (!cache.has(r.projet)) cache.set(r.projet, JS_STRUCTURE.forProject(structure, r.projet));
      const res = cache.get(r.projet);
      const subtask = JiraMetrics.bool(r.sous_tache);
      const family = JiraMetrics.classify(r.type, r.sous_tache);
      const verdict = JS_STRUCTURE.isWork(res, r.type, subtask);
      const work = verdict === null ? family !== null : verdict;
      return {
        key: r.cle,
        projet: r.projet,
        type: r.type || '(sans type)',
        subtask,
        epicType: JiraMetrics.isEpic(r.type),
        family: work ? (family || 'Autre') : null,
        work,
        status: r.statut,
        category: r.categorie_statut,
        stage: JS_STRUCTURE.stageOf(res, r.statut, r.categorie_statut),
        created: JiraMetrics.time(r.cree_le),
        done: JiraMetrics.time(r.termine_le) ?? JiraMetrics.time(r.resolu_le),
        cycle: JiraMetrics.num(r.delai_cycle_j),
        resolution: JiraMetrics.num(r.delai_resolution_j),
        points: JiraMetrics.num(r.points),
        sprintIds: String(r.sprint_ids || '').split('|').filter(Boolean),
        epic: r.epic || '',
        parent: r.parent || '',
        versions: String(r.versions_corrigees || '').split('|').filter(Boolean),
      };
    });
    list.process = process;
    return list;
  },

  /** L'historique : clé du ticket → changements de statut dans l'ordre (de jira-transitions.csv). */
  transitions(rows) {
    const by = new Map();
    for (const r of rows || []) {
      if (!by.has(r.cle)) by.set(r.cle, []);
      by.get(r.cle).push({ at: JiraMetrics.time(r.le), from: r.de, to: r.vers, category: r.categorie_vers });
    }
    for (const xs of by.values()) xs.sort((a, b) => a.at - b.at);
    return by;
  },

  /** Les sprints : id → sprint (de jira-sprints.csv). */
  sprints(rows) {
    const by = new Map();
    for (const r of rows || []) {
      by.set(String(r.sprint_id), {
        id: String(r.sprint_id), name: r.sprint, state: String(r.etat || '').toLowerCase(),
        start: JiraMetrics.time(r.debut_le), end: JiraMetrics.time(r.fin_le), complete: JiraMetrics.time(r.termine_le),
      });
    }
    return by;
  },

  /** Les versions d'un projet (de jira-versions.csv). */
  versions(rows, project) {
    return (rows || []).filter(r => r.projet === project).map(r => ({
      name: r.version, released: JiraMetrics.bool(r.livree), date: JiraMetrics.time(r.livree_le),
    }));
  },

  /** Le type de tableau du projet : la structure d'abord, puis jira-projets.csv. */
  board(rows, project, res) {
    if (res && res.board) return String(res.board).toLowerCase();
    const r = (rows || []).find(x => x.projet === project);
    return r && r.type_tableau && r.type_tableau !== 'inconnu' ? r.type_tableau : null;
  },

  // ── La fenêtre ───────────────────────────────────────────────────────────

  /**
   * La date de fin de la fenêtre : le dernier ticket créé ou terminé, non l'horloge, pour qu'un vieux
   * CSV reste lisible. Jamais la date de mise à jour : un commentaire tardif la déplace.
   */
  end(tickets) {
    let max = null;
    for (const t of tickets) for (const v of [t.created, t.done]) if (v !== null && (max === null || v > max)) max = v;
    return max;
  },

  /** Les jours couverts par l'extraction, bornés à une année : le haut de la glissière. */
  span(tickets) {
    const end = JiraMetrics.end(tickets);
    let first = Infinity;
    for (const t of tickets) if (t.created !== null && t.created < first) first = t.created;
    if (end === null || !Number.isFinite(first)) return 90;
    return Math.max(7, Math.min(365, Math.ceil((end - first) / DAY)));
  },

  /** Les tickets d'un projet, avec l'indicateur `process` du jeu entier. */
  subset(tickets, project) {
    const own = tickets.filter(t => t.projet === project);
    own.process = tickets.process;
    return own;
  },

  /** Les tickets de la fenêtre : terminés dans les N jours, ou créés dans les N jours. */
  within(tickets, win, end) {
    const from = end - win.days * DAY;
    const key = win.by === 'created' ? 'created' : 'done';
    return tickets.filter(t => t.family && t[key] !== null && t[key] >= from && t[key] <= end);
  },

  /**
   * L'activité d'un projet : tickets créés, terminés dans la fenêtre, et en cours maintenant (un
   * instantané, hors fenêtre). Le cycle estimé est celui de la loi de Little, travail en cours divisé
   * par le débit : sans historique, il dit déjà si on commence plus qu'on ne finit.
   */
  activity(tickets, win, end) {
    const from = end - win.days * DAY;
    const inWin = v => v !== null && v >= from && v <= end;
    const own = tickets.filter(t => t.work);
    const created = own.filter(t => inWin(t.created)).length;
    const resolved = own.filter(t => inWin(t.done)).length;
    const touched = own.filter(t => inWin(t.created) || inWin(t.done)).length;
    const wip = own.filter(t => JS_STRUCTURE.STARTED.includes(t.stage)).length;
    return { touched, created, resolved, wip, cycle: resolved ? wip / (resolved / win.days) : null };
  },

  /** Le nombre de tickets par famille et par type, et les délais de chaque famille. */
  summarize(tickets) {
    const fam = new Map(JiraMetrics.families.map(f => [f.name, { name: f.name, n: 0, types: new Map(), cycle: [], resolution: [] }]));
    for (const t of tickets) {
      const f = fam.get(t.family);
      f.n++;
      f.types.set(t.type, (f.types.get(t.type) || 0) + 1);
      if (t.cycle !== null) f.cycle.push(t.cycle);
      if (t.resolution !== null) f.resolution.push(t.resolution);
    }
    return { total: tickets.length, families: [...fam.values()] };
  },

  // ── Les mesures d'un projet ──────────────────────────────────────────────

  /**
   * Toutes les mesures d'un projet sur la fenêtre.
   * @param ctx { tickets (du projet), win {days}, end, structure (JiraStructure.forProject),
   *              transitions (Map ou null), sprints (Map ou null), versions ([] ou null), board }
   * Chaque groupe vaut null quand ses données manquent.
   */
  analyse(ctx) {
    const { tickets, win, end } = ctx;
    const from = end - win.days * DAY;
    const inWin = v => v !== null && v >= from && v <= end;
    const work = tickets.filter(t => t.work);
    const m = { days: win.days, from, end, process: !!tickets.process || ctx.process === true };
    m.flow = JiraMetrics.flow(work, ctx, inWin);
    m.hygiene = m.process ? JiraMetrics.hygiene(work, inWin) : null;
    m.sprint = m.process ? JiraMetrics.sprintMetrics(work, ctx, inWin) : null;
    m.delivery = JiraMetrics.delivery(tickets, work, ctx, inWin);
    m.history = JiraMetrics.history(work, ctx, inWin);
    m.board = ctx.board || null;
    return m;
  },

  /** Début du travail d'un ticket : première entrée dans une étape de début de cycle, si on a l'historique. */
  started(t, ctx) {
    const xs = ctx.transitions && ctx.transitions.get(t.key);
    if (!xs) return null;
    const x = xs.find(y => ctx.structure.cycleStart.has(JS_STRUCTURE.stageOf(ctx.structure, y.to, y.category)));
    return x ? x.at : null;
  },

  flow(work, ctx, inWin) {
    const { win, end, structure } = ctx;
    const created = work.filter(t => inWin(t.created));
    const resolved = work.filter(t => inWin(t.done));
    const wipTickets = work.filter(t => JS_STRUCTURE.STARTED.includes(t.stage));
    const perWeek = resolved.length / (win.days / 7);
    const flow = {
      created: created.length, resolved: resolved.length, wip: wipTickets.length,
      perWeek, wipWeeks: perWeek > 0 ? wipTickets.length / perWeek : null,
      backlogDelta: created.length - resolved.length,
      bugShare: created.length ? created.filter(t => t.family === 'Correction').length / created.length : null,
      types: JiraMetrics.summarize(work.filter(t => inWin(t.created) || inWin(t.done))),
      weekly: JiraMetrics.weekly(work, end, win.days),
      ages: JiraMetrics.ages(wipTickets, ctx),
      bursts: JiraMetrics.bursts(resolved, end, win.days),
    };
    flow.structureUsed = structure.custom;
    return flow;
  },

  /** Créés et résolus par semaine, les semaines finissant à la date de fin. */
  weekly(work, end, days) {
    const n = Math.max(1, Math.floor(days / 7));
    const rows = [];
    for (let i = 0; i < n; i++) {
      const to = end - (n - 1 - i) * 7 * DAY, from = to - 7 * DAY;
      const hit = v => v !== null && v > from && v <= to;
      rows.push({ from, to, created: work.filter(t => hit(t.created)).length, resolved: work.filter(t => hit(t.done)).length });
    }
    return rows;
  },

  /**
   * L'âge des tickets en cours maintenant. Avec l'historique, depuis leur entrée en cours ; sans, depuis
   * leur création, ce qui surestime : la base est dite dans `basis`.
   */
  ages(wipTickets, ctx) {
    const list = wipTickets.map(t => {
      const s = JiraMetrics.started(t, ctx);
      const since = s ?? t.created;
      return { key: t.key, type: t.type, status: t.status, age: since === null ? null : (ctx.end - since) / DAY, fromHistory: s !== null };
    }).filter(a => a.age !== null && a.age >= 0);
    const ages = list.map(a => a.age);
    const history = list.length > 0 && list.every(a => a.fromHistory);
    return {
      n: list.length, values: ages, basis: history ? 'entrée en cours' : 'création',
      median: JiraMetrics.quantile(ages, 0.5), p85: JiraMetrics.quantile(ages, 0.85),
      oldest: list.sort((a, b) => b.age - a.age).slice(0, 10),
    };
  },

  /** Les clôtures par jour et par jour de semaine : un jour qui concentre tout est un lot, pas un flux. */
  bursts(resolved, end, days) {
    const perWeekday = [0, 0, 0, 0, 0, 0, 0];
    const perDay = new Map();
    for (const t of resolved) {
      const d = new Date(t.done);
      perWeekday[(d.getDay() + 6) % 7]++;
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      perDay.set(k, (perDay.get(k) || 0) + 1);
    }
    let busiest = null;
    for (const [day, n] of perDay) if (!busiest || n > busiest.n) busiest = { day, n };
    return {
      n: resolved.length, perWeekday, activeDays: perDay.size,
      busiest, busiestShare: busiest ? busiest.n / resolved.length : null,
    };
  },

  /**
   * Ce qui manque aux tickets : points chez les tickets créés dans la fenêtre, épopée ou parent de
   * même, version corrigée chez les tickets résolus. Un champ que personne n'a jamais rempli est
   * « inutilisé », pas « manquant » : il n'y a rien à reprocher à qui ne l'a pas.
   */
  hygiene(work, inWin) {
    const created = work.filter(t => inWin(t.created));
    const resolved = work.filter(t => inWin(t.done));
    const miss = (set, f, used) => ({ n: set.length, missing: set.filter(t => !f(t)).length, unused: !used });
    const share = x => (x.n ? { ...x, share: x.missing / x.n } : { ...x, share: null });
    return {
      points: share(miss(created, t => t.points !== null, work.some(t => t.points !== null))),
      epic: share(miss(created, t => t.epic || t.parent, work.some(t => t.epic || t.parent))),
      version: share(miss(resolved, t => t.versions.length > 0, work.some(t => t.versions.length > 0))),
    };
  },

  /**
   * Les sprints : le report d'un sprint à l'autre, la durée et la régularité, ce qui est terminé dans
   * chaque sprint, la ruée de la fin. null si aucun ticket du projet n'a de sprint.
   */
  sprintMetrics(work, ctx, inWin) {
    const withSprint = work.filter(t => t.sprintIds.length);
    if (!withSprint.length) return null;
    const known = ctx.sprints || new Map();
    const created = work.filter(t => inWin(t.created) || inWin(t.done));
    const coverage = created.length ? created.filter(t => t.sprintIds.length).length / created.length : null;
    const base = withSprint.filter(t => t.done === null || inWin(t.done));
    const carried = base.filter(t => t.sprintIds.length >= 2);
    const ids = [...new Set(withSprint.flatMap(t => t.sprintIds))];
    const rows = ids.map(id => JiraMetrics.sprintRow(id, known.get(id), withSprint)).filter(Boolean)
      .sort((a, b) => (a.end ?? Infinity) - (b.end ?? Infinity));
    const closed = rows.filter(r => r.state !== 'future' && r.end !== null && r.end <= ctx.end + DAY && inWin(r.end));
    const lengths = rows.filter(r => r.state !== 'future' && r.length !== null).map(r => r.length);
    const median = JiraMetrics.quantile(lengths, 0.5);
    const committed = closed.reduce((a, r) => a + r.committed, 0);
    const done = closed.reduce((a, r) => a + r.done, 0);
    const rush = closed.reduce((a, r) => a + r.rush, 0);
    const points = closed.reduce((a, r) => a + r.points, 0);
    const pointsDone = closed.reduce((a, r) => a + r.pointsDone, 0);
    return {
      withSprint: withSprint.length, coverage,
      carryOver: { n: carried.length, of: base.length, share: base.length ? carried.length / base.length : null },
      sprints: rows, closed: closed.length, length: { median, min: lengths.length ? Math.min(...lengths) : null, max: lengths.length ? Math.max(...lengths) : null,
        irregular: lengths.length ? lengths.filter(l => Math.abs(l - median) > 3).length / lengths.length : null },
      completion: committed ? done / committed : null,
      pointsCompletion: points ? pointsDone / points : null,
      endRush: done ? rush / done : null,
      datesMissing: ids.some(id => !known.get(id) || known.get(id).end === null),
    };
  },

  /** Un sprint : ses tickets, ceux finis pendant sa durée (à douze heures près), la ruée de la fin. */
  sprintRow(id, s, tickets) {
    const mine = tickets.filter(t => t.sprintIds.includes(id));
    const slack = DAY / 2;
    const finished = mine.filter(t => t.done !== null && s && s.end !== null && t.done <= s.end + slack && (s.start === null || t.done >= s.start));
    const pts = ts => ts.reduce((a, t) => a + (t.points || 0), 0);
    return {
      id, name: s ? s.name : `sprint ${id}`, state: s ? s.state : '', start: s ? s.start : null, end: s ? s.end : null,
      length: s && s.start !== null && s.end !== null ? (s.end - s.start) / DAY : null,
      committed: mine.length, done: finished.length, points: pts(mine), pointsDone: pts(finished),
      rush: finished.filter(t => t.done >= s.end - 2 * DAY).length,
    };
  },

  /**
   * Les livraisons : versions publiées dans la fenêtre et tickets par version (un grand soir ou
   * une livraison continue), les épopées (tickets par épopée, âge des épopées ouvertes).
   */
  delivery(tickets, work, ctx, inWin) {
    const resolved = work.filter(t => inWin(t.done) && t.versions.length);
    const released = (ctx.versions || []).filter(v => v.released && inWin(v.date)).sort((a, b) => a.date - b.date);
    const count = new Map();
    for (const t of resolved) for (const v of t.versions) count.set(v, (count.get(v) || 0) + 1);
    const gaps = released.slice(1).map((v, i) => (v.date - released[i].date) / DAY);
    const biggest = [...count].sort((a, b) => b[1] - a[1])[0];
    const out = {
      versions: ctx.versions === null || ctx.versions === undefined || !tickets.process ? null : {
        released: released.map(v => ({ name: v.name, date: v.date, tickets: count.get(v.name) || 0 })),
        medianGapDays: JiraMetrics.quantile(gaps, 0.5),
        withVersion: resolved.length,
        biggest: biggest ? { name: biggest[0], n: biggest[1], share: biggest[1] / resolved.length } : null,
      },
      epics: tickets.process ? JiraMetrics.epics(tickets, work, ctx, inWin) : null,
    };
    return out;
  },

  epics(tickets, work, ctx, inWin) {
    const epicKeys = new Set(tickets.filter(t => t.epicType).map(t => t.key));
    const size = new Map();
    for (const t of work.filter(x => x.done === null || inWin(x.done) || inWin(x.created))) {
      const e = t.epic || (epicKeys.has(t.parent) ? t.parent : '');
      if (e) size.set(e, (size.get(e) || 0) + 1);
    }
    const open = tickets.filter(t => t.epicType && t.category !== 'done' && t.created !== null)
      .map(t => ({ key: t.key, age: (ctx.end - t.created) / DAY }))
      .sort((a, b) => b.age - a.age);
    const sizes = [...size].sort((a, b) => b[1] - a[1]);
    return {
      n: size.size, median: JiraMetrics.quantile(sizes.map(s => s[1]), 0.5),
      biggest: sizes.slice(0, 5).map(([key, n]) => ({ key, n })), open: open.slice(0, 5), openCount: open.length,
    };
  },

  /**
   * Ce que l'historique des statuts dit, pour les tickets résolus dans la fenêtre : cycle (médiane,
   * p85 et dispersion), temps passé dans chaque statut, réouvertures, tickets passés de « à faire » à
   * « terminé » sans jamais être en cours. null sans jira-transitions.csv ou sans historique du projet.
   */
  history(work, ctx, inWin) {
    const tr = ctx.transitions;
    if (!tr || !work.some(t => tr.has(t.key))) return null;
    const S = ctx.structure;
    const stageOf = x => JS_STRUCTURE.stageOf(S, x.to, x.category);
    const resolved = work.filter(t => inWin(t.done));
    const cycles = [], noProgress = [], perStatus = new Map();
    let reopened = 0, reachedDone = 0;
    for (const t of work) {
      const xs = tr.get(t.key) || [];
      const doneIdx = xs.map(stageOf).map(s => S.cycleEnd.has(s));
      if (doneIdx.some(Boolean)) {
        reachedDone++;
        const firstDone = doneIdx.indexOf(true);
        if (xs.slice(firstDone).some((x, i) => !S.cycleEnd.has(stageOf(x)) && i > 0)) reopened++;
      }
    }
    for (const t of resolved) {
      const xs = tr.get(t.key) || [];
      const start = JiraMetrics.started(t, ctx);
      if (start === null) { noProgress.push(t.key); continue; }
      if (t.done !== null && t.done >= start) cycles.push((t.done - start) / DAY);
      JiraMetrics.statusTimes(t, xs, S).forEach((days, name) => {
        if (!perStatus.has(name)) perStatus.set(name, { name, stage: days.stage, times: [] });
        perStatus.get(name).times.push(days.days);
      });
    }
    const med = JiraMetrics.quantile(cycles, 0.5), p85 = JiraMetrics.quantile(cycles, 0.85);
    const statuses = [...perStatus.values()].map(s => ({ name: s.name, stage: s.stage, n: s.times.length,
      median: JiraMetrics.quantile(s.times, 0.5), p85: JiraMetrics.quantile(s.times, 0.85) }))
      .sort((a, b) => b.median - a.median);
    return {
      resolved: resolved.length,
      cycle: { n: cycles.length, median: med, p85, dispersion: med ? p85 / med : null },
      statuses,
      reopen: { n: reopened, of: reachedDone, share: reachedDone ? reopened / reachedDone : null },
      noProgress: { n: noProgress.length, of: resolved.length, share: resolved.length ? noProgress.length / resolved.length : null },
    };
  },

  /** Le temps d'un ticket dans chaque statut, de sa création à sa clôture : nom → { days, stage }. */
  statusTimes(t, xs, S) {
    const out = new Map();
    if (!xs.length || t.created === null) return out;
    const stop = t.done ?? xs[xs.length - 1].at;
    const add = (name, from, to, category) => {
      if (to <= from || to - from > 5 * 365 * DAY) return;
      const stage = JS_STRUCTURE.stageOf(S, name, category);
      // Le temps passé « terminé » avant une réouverture n'est pas du travail : on ne le compte pas.
      if (S.cycleEnd.has(stage)) return;
      const cur = out.get(name) || { days: 0, stage };
      cur.days += (to - from) / DAY;
      out.set(name, cur);
    };
    let name = xs[0].from, since = t.created, cat = 'new';
    for (const x of xs) {
      add(name, since, Math.min(x.at, stop), cat);
      name = x.to; since = x.at; cat = x.category;
    }
    add(name, since, stop, cat);
    return out;
  },
};

if (typeof module !== 'undefined') module.exports = JiraMetrics;
