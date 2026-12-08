/*
 * Les chiffres en tête de la vue d'ensemble, et les comptes qu'ils partagent avec l'entonnoir.
 * Pur : sans DOM, vérifié par `node viz/figures.check.js`.
 */
const Figures = {
  /** Au-delà, une analyse Sonar n'est plus récente. */
  recentDays: 90,

  /** Le parc : ce que la liste d'exclusion retire, l'audit a décidé de ne pas le regarder. */
  park(gitlab) { return gitlab.filter(r => r.excluded !== 'liste d\'exclusion'); },

  /** Une ligne du croisement dont l'analyse Sonar est récente ; sans date, elle ne l'est pas. */
  recent(row) {
    const age = row.sonar ? row.sonar.daysSinceAnalysis : null;
    return age !== null && age <= this.recentDays;
  },

  /**
   * [{ label, value, unit, share, detail, needs }]. `value` est null quand on ne peut pas compter
   * (jamais 0 à la place) ; `needs` nomme alors le jeu de données qui manque. `paired` dit si une
   * ligne du croisement est un appariement sûr.
   */
  headline(d, paired) {
    const rows = d.croisement, sure = rows ? rows.filter(paired) : [];
    const gated = sure.filter(r => r.sonar && r.sonar.alertStatus);
    const dated = !sure.length || sure.some(r => r.sonar && r.sonar.daysSinceAnalysis !== null);
    const crossed = (label, count) => (rows ? { label, ...count() } : { label, value: null, needs: 'croisement' });
    return [
      this.active(d.gitlab),
      crossed('Suivis par Sonar', () => this.part(sure.length, rows.length, 'projets analysés')),
      crossed(`Analysés depuis ${this.recentDays} jours`, () => (dated
        ? this.part(sure.filter(r => this.recent(r)).length, rows.length, 'projets analysés')
        : { value: null, detail: 'aucune date d\'analyse Sonar' })),
      crossed('Quality gate réussie', () => this.part(
        gated.filter(r => r.sonar.alertStatus === 'OK').length, gated.length, 'projets suivis avec un quality gate')),
    ];
  },

  active(gitlab) {
    const label = 'Projets GitLab actifs';
    if (!gitlab) return { label, value: null, needs: 'gitlab' };
    const park = this.park(gitlab), n = park.filter(r => !r.excluded).length;
    return { label, value: n, share: park.length ? n / park.length : 0,
             detail: `sur ${park.length}, hors liste d'exclusion` };
  },

  /** n sur total, en pour cent ; null quand il n'y a rien à compter. */
  part(n, total, what) {
    if (!total) return { value: null, detail: `aucun projet à compter` };
    return { value: Math.round(n / total * 100), unit: '%', share: n / total, detail: `${n} sur ${total} ${what}` };
  },
};

if (typeof module !== 'undefined') module.exports = Figures;
