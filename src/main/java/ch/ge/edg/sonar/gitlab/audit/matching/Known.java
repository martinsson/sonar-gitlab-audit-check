package ch.ge.edg.sonar.gitlab.audit.matching;

/**
 * Ce que l'appariement sait d'un projet GitLab : sa clé Sonar, comment elle a été trouvée, et les
 * clés que seul un humain peut donner. Un champ inconnu est vide.
 *
 * @param jira les projets Jira, séparés par des virgules
 * @param gocd les pipelines GoCD de mise en production, séparés par des virgules
 */
public record Known(
    String sonarKey, String method, Confidence confidence, String jira, String gocd) {

  public static final Known NOTHING = new Known("", "", Confidence.NONE, "", "");

  /** Une paire à laquelle on peut se fier : ni une suggestion, ni un rejet. */
  public boolean sure() {
    return !sonarKey.isEmpty()
        && (confidence == Confidence.EXACT
            || confidence == Confidence.DERIVED
            || confidence == Confidence.MANUEL);
  }

  public Known withSonar(String key, String how, Confidence trust) {
    return new Known(key, how, trust, jira, gocd);
  }

  /** Ce qui est donné remplace ce qu'on savait ; rien de donné le garde. */
  public Known withHandKeys(String givenJira, String givenGocd) {
    return new Known(
        sonarKey,
        method,
        confidence,
        givenJira.isBlank() ? jira : givenJira.strip(),
        givenGocd.isBlank() ? gocd : givenGocd.strip());
  }
}
