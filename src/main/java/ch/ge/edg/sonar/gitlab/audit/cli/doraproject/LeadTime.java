package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import java.time.Duration;
import java.util.List;

/**
 * Le calcul du délai de mise en production : ce qui part, à partir de quand et jusqu'à quand, et
 * comment la page le dit. La commande le reçoit ; {@link LeadTimes#of} est le choix par défaut.
 */
interface LeadTime {

  /** Un délai par changement mis en production. */
  List<Duration> leads(Snapshot s, Links links);

  /** Ce que compte chaque délai : « médiane sur 12 … ». */
  String unit();

  /** La règle en clair. */
  String rule();
}
