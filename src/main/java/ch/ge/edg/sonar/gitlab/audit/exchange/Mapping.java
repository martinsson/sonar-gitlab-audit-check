package ch.ge.edg.sonar.gitlab.audit.exchange;

import java.util.List;

/**
 * Le fichier d'appariement : ProjectMapper l'écrit, un humain y corrige des lignes, et le mapper
 * comme CrossAudit le relisent.
 */
public final class Mapping {

  public static final String METHOD = Columns.named("methode");
  public static final String CONFIDENCE = Columns.named("confiance");

  /** Les projets Jira d'un projet, donnés à la main : le calcul n'y touche pas. */
  public static final String JIRA = Columns.named("jira");

  /** Ses pipelines GoCD de mise en production, donnés à la main eux aussi. */
  public static final String GOCD = Columns.named("gocd");

  public static final List<String> GIVEN_BY_HAND = List.of(JIRA, GOCD);

  private static final String LEFT_PREFIX = Columns.named("gauche_");
  private static final String RIGHT_PREFIX = Columns.named("droite_");

  private Mapping() {}

  /** La colonne qui porte la clé du côté gauche. */
  public static String left(String leftKey) {
    return LEFT_PREFIX + leftKey;
  }

  public static String right(String rightKey) {
    return RIGHT_PREFIX + rightKey;
  }
}
