/*
 * Les signaux : de courtes pistes de lecture tirées des mesures de jira-metrics.js, à discuter avec
 * l'équipe, jamais un verdict. Chaque signal est une phrase qui dit ce qu'on voit, avec le chiffre,
 * et le seuil qui l'a déclenché ; les seuils sont des réglages (JiraSignals.thresholds), que la page
 * laisse modifier. Un signal dont les données manquent ne dit rien : il n'est pas faux, il est muet.
 *
 * Quatre groupes de lecture : flux (kanban), sprint (scrum), livraison (versions), hygiène.
 * Pur : testable avec `node`.
 */
const JiraSignals = {
  groups: [
    { id: 'flux', label: 'Flux', help: 'Comment le travail avance, avec ou sans sprints.' },
    { id: 'sprint', label: 'Sprint', help: 'Le rythme des sprints : report, régularité, ruée de fin.' },
    { id: 'livraison', label: 'Livraison', help: 'Comment ce qui est fini arrive en production : versions, épopées.' },
    { id: 'hygiene', label: 'Hygiène', help: 'Ce que les tickets disent d\'eux-mêmes : estimation, rattachement, version.' },
  ],

  /** Les seuils, avec leur libellé et leur unité : de quoi construire les champs de réglage. */
  thresholds: [
    { key: 'wipWeeks', label: 'Travail en cours, en semaines de débit', value: 3, unit: 'sem.' },
    { key: 'backlogRatio', label: 'Créés / résolus (stock qui gonfle)', value: 1.3, unit: '×' },
    { key: 'zombieDays', label: 'Âge d\'un ticket en cours « qui traîne »', value: 60, unit: 'j' },
    { key: 'zombieShare', label: 'Part de tickets en cours qui traînent', value: 20, unit: '%' },
    { key: 'dispersion', label: 'p85 / médiane du cycle', value: 3, unit: '×' },
    { key: 'reopen', label: 'Part de tickets rouverts', value: 10, unit: '%' },
    { key: 'noProgress', label: 'Part terminée sans être passée « en cours »', value: 30, unit: '%' },
    { key: 'burst', label: 'Part des clôtures sur le jour le plus chargé', value: 25, unit: '%' },
    { key: 'burstMin', label: '… s\'il y a au moins N clôtures', value: 10, unit: 'tickets' },
    { key: 'bugShare', label: 'Part de corrections parmi les tickets créés', value: 50, unit: '%' },
    { key: 'carryOver', label: 'Part de tickets reportés d\'un sprint à l\'autre', value: 30, unit: '%' },
    { key: 'completion', label: 'Part des tickets d\'un sprint terminés dans le sprint, en dessous de', value: 60, unit: '%' },
    { key: 'endRush', label: 'Part des clôtures de sprint dans les 2 derniers jours', value: 50, unit: '%' },
    { key: 'irregular', label: 'Part de sprints de durée inhabituelle (± 3 j)', value: 30, unit: '%' },
    { key: 'sprintCoverage', label: 'Tableau scrum : part de tickets dans un sprint, en dessous de', value: 50, unit: '%' },
    { key: 'bigBang', label: 'Part des tickets livrés dans une seule version', value: 50, unit: '%' },
    { key: 'bigBangMin', label: '… s\'il y a au moins N tickets versionnés', value: 20, unit: 'tickets' },
    { key: 'epicSize', label: 'Épopée « géante » : tickets', value: 30, unit: 'tickets' },
    { key: 'epicAge', label: 'Épopée ouverte « ancienne »', value: 180, unit: 'j' },
    { key: 'noPoints', label: 'Tickets sans estimation', value: 50, unit: '%' },
    { key: 'noEpic', label: 'Tickets sans épopée ni parent', value: 60, unit: '%' },
    { key: 'noVersion', label: 'Tickets terminés sans version', value: 60, unit: '%' },
  ],

  /** Les valeurs d'origine, { clé: valeur }. */
  defaults() {
    return Object.fromEntries(JiraSignals.thresholds.map(t => [t.key, t.value]));
  },

  /**
   * Les signaux qui se déclenchent : [{ id, group, text, threshold }]. `m` vient de JiraMetrics.analyse,
   * `th` des seuils (JiraSignals.defaults() recouvert de ce que la page a changé). Les nombres sont
   * formatés par `f` : { n(x, décimales), pct(x) }, pour que le français de la page s'applique.
   */
  evaluate(m, th, f) {
    const out = [];
    const add = (id, group, text, threshold) => out.push({ id, group, text: `${text} À voir avec l'équipe.`, threshold });
    const pct = f.pct, n1 = x => f.n(x, 1), n0 = x => f.n(x, 0);
    const fl = m.flow;
    if (fl.wipWeeks !== null && fl.wipWeeks >= th.wipWeeks) {
      add('wip', 'flux', `${fl.wip} tickets en cours pour ${n1(fl.perWeek)} terminés par semaine : environ ${n1(fl.wipWeeks)} semaines de travail déjà commencé. Beaucoup est démarré par rapport à ce qui se termine.`,
        `≥ ${th.wipWeeks} semaines de débit`);
    }
    if (fl.resolved === 0 && fl.wip >= 3) {
      add('wipNoThroughput', 'flux', `${fl.wip} tickets en cours, aucun terminé sur la fenêtre.`, '≥ 3 en cours, 0 terminé');
    }
    if (fl.resolved > 0 && fl.created / fl.resolved >= th.backlogRatio && fl.created - fl.resolved >= 5) {
      add('backlog', 'flux', `${fl.created} tickets créés pour ${fl.resolved} terminés : le stock grossit de ${fl.backlogDelta}.`, `créés / résolus ≥ ${th.backlogRatio}`);
    }
    const ages = fl.ages;
    if (ages.n >= 3) {
      const old = ages.values.filter(a => a >= th.zombieDays).length;
      const all = ages.n;
      if (old / all >= th.zombieShare / 100 && old > 0) {
        add('zombies', 'flux', `${old} des ${all} tickets en cours ont plus de ${th.zombieDays} jours (depuis ${ages.basis}), le plus ancien ${n0(ages.oldest[0].age)} jours.`,
          `${th.zombieShare} % des tickets en cours au-delà de ${th.zombieDays} j`);
      }
    }
    if (fl.bugShare !== null && fl.created >= 10 && fl.bugShare * 100 >= th.bugShare) {
      add('maintenance', 'flux', `${pct(fl.bugShare)} des tickets créés sont des corrections : plutôt un mode maintenance que développement.`, `≥ ${th.bugShare} % de corrections`);
    }
    const b = fl.bursts;
    if (b.busiestShare !== null && b.n >= th.burstMin && b.busiestShare * 100 >= th.burst) {
      add('bursts', 'flux', `${pct(b.busiestShare)} des ${b.n} clôtures tombent le même jour (${b.busiest.day}) : des clôtures en lot plutôt qu'au fil de l'eau.`, `≥ ${th.burst} % sur un jour`);
    }
    const h = m.history;
    if (h) {
      if (h.cycle.dispersion !== null && h.cycle.n >= 10 && h.cycle.dispersion >= th.dispersion) {
        add('dispersion', 'flux', `Cycle p85 de ${n1(h.cycle.p85)} j pour une médiane de ${n1(h.cycle.median)} j (×${n1(h.cycle.dispersion)}) : quelques tickets très longs tirent le délai.`, `p85 / médiane ≥ ${th.dispersion}`);
      }
      if (h.reopen.share !== null && h.reopen.of >= 10 && h.reopen.share * 100 >= th.reopen) {
        add('reopen', 'flux', `${h.reopen.n} tickets sur ${h.reopen.of} terminés ont été rouverts (${pct(h.reopen.share)}).`, `≥ ${th.reopen} % rouverts`);
      }
      if (h.noProgress.share !== null && h.noProgress.of >= 10 && h.noProgress.share * 100 >= th.noProgress) {
        add('noProgress', 'flux', `${pct(h.noProgress.share)} des tickets terminés ne sont jamais passés « en cours » : le tableau est peut-être renseigné après coup.`, `≥ ${th.noProgress} % sans passage en cours`);
      }
    }
    const s = m.sprint;
    if (s) {
      if (s.carryOver.share !== null && s.carryOver.of >= 10 && s.carryOver.share * 100 >= th.carryOver) {
        add('carryOver', 'sprint', `${s.carryOver.n} tickets sur ${s.carryOver.of} sont passés par au moins deux sprints (${pct(s.carryOver.share)}) : du travail reporté de sprint en sprint.`, `≥ ${th.carryOver} % reportés`);
      }
      if (s.completion !== null && s.closed >= 2 && s.completion * 100 < th.completion) {
        add('completion', 'sprint', `Sur ${s.closed} sprints terminés, ${pct(s.completion)} des tickets engagés sont finis avant la fin du sprint.`, `< ${th.completion} % terminés dans le sprint`);
      }
      if (s.endRush !== null && s.closed >= 2 && s.endRush * 100 >= th.endRush) {
        add('endRush', 'sprint', `${pct(s.endRush)} des tickets des sprints terminés sont clos dans les 2 derniers jours : une ruée de fin de sprint.`, `≥ ${th.endRush} % dans les 2 derniers jours`);
      }
      if (s.length.irregular !== null && s.sprints.length >= 4 && s.length.irregular * 100 >= th.irregular) {
        add('irregular', 'sprint', `Les sprints durent de ${n0(s.length.min)} à ${n0(s.length.max)} jours (médiane ${n0(s.length.median)}) : un rythme peu régulier.`, `≥ ${th.irregular} % hors de la médiane ± 3 j`);
      }
    }
    if (m.board === 'scrum' && m.sprint && m.sprint.coverage !== null && m.sprint.coverage * 100 < th.sprintCoverage) {
      add('boardMismatch', 'sprint', `Tableau scrum, mais seulement ${pct(m.sprint.coverage)} des tickets actifs sont dans un sprint.`, `< ${th.sprintCoverage} % dans un sprint`);
    }
    if (m.board === 'kanban' && m.sprint && m.sprint.sprints.length >= 2) {
      add('kanbanSprints', 'sprint', `Tableau kanban, mais ${m.sprint.sprints.length} sprints utilisés dans les tickets : à confirmer ce qui est réellement pratiqué.`, '≥ 2 sprints sur un tableau kanban');
    }
    const d = m.delivery;
    if (d && d.versions && d.versions.biggest && d.versions.withVersion >= th.bigBangMin && d.versions.biggest.share * 100 >= th.bigBang) {
      add('bigBang', 'livraison', `La version ${d.versions.biggest.name} porte ${pct(d.versions.biggest.share)} des ${d.versions.withVersion} tickets terminés versionnés : plutôt une grosse livraison qu'une livraison continue.`, `≥ ${th.bigBang} % dans une version`);
    }
    if (d && d.versions && m.days >= 60 && d.versions.released.length <= 1 && d.versions.withVersion >= th.bigBangMin) {
      add('fewVersions', 'livraison', `${d.versions.released.length} version publiée en ${m.days} jours pour ${d.versions.withVersion} tickets terminés versionnés : peu de livraisons.`, `≤ 1 version sur ≥ 60 jours`);
    }
    if (d && d.epics) {
      const giants = d.epics.biggest.filter(e => e.n >= th.epicSize);
      if (giants.length) {
        add('epicSize', 'livraison', `${giants.length} épopée(s) de plus de ${th.epicSize} tickets (${giants.map(g => `${g.key} : ${g.n}`).join(', ')}) : de gros lots.`, `≥ ${th.epicSize} tickets par épopée`);
      }
      const old = d.epics.open.filter(e => e.age >= th.epicAge);
      if (old.length) {
        add('epicAge', 'livraison', `${old.length} épopée(s) ouverte(s) depuis plus de ${th.epicAge} jours (${old.slice(0, 3).map(e => e.key).join(', ')}).`, `≥ ${th.epicAge} jours ouvertes`);
      }
    }
    const y = m.hygiene;
    if (y) {
      const low = (x, limit) => !x.unused && x.share !== null && x.n >= 10 && x.share * 100 >= limit;
      if (low(y.points, th.noPoints)) add('noPoints', 'hygiene', `${pct(y.points.share)} des tickets créés n'ont pas d'estimation.`, `≥ ${th.noPoints} % sans estimation`);
      if (low(y.epic, th.noEpic)) add('noEpic', 'hygiene', `${pct(y.epic.share)} des tickets créés n'ont ni épopée ni parent.`, `≥ ${th.noEpic} % sans rattachement`);
      if (low(y.version, th.noVersion)) add('noVersion', 'hygiene', `${pct(y.version.share)} des tickets terminés n'ont pas de version corrigée.`, `≥ ${th.noVersion} % sans version`);
    }
    return out;
  },
};

if (typeof module !== 'undefined') module.exports = JiraSignals;
