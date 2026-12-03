package ch.ge.edg.sonar.gitlab.audit.runtime;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * Le catalogue des variables d'environnement que lisent les commandes : une par instance et par
 * usage, sous le nom que la documentation et la CI connaissent. Le nom de la constante est celui de
 * la variable. Seul {@link Host} les lit, dans son {@code env} ; une option les prend pour défaut
 * par {@link FromEnv}, et un message qui en réclame une la nomme d'ici.
 *
 * <p>Les variables que {@link Terminal} consulte pour décider des couleurs (NO_COLOR, TERM…) n'en
 * font pas partie : elles décrivent le terminal, personne ne les règle pour cet outil.
 */
public enum Env {
  GITLAB_URL("URL de l'instance GitLab", false),
  GITLAB_APP_TOKEN("jeton personnel GitLab, portée read_api", true),
  SONAR_URL("URL de l'instance SonarQube", false),
  SONAR_TOKEN("jeton utilisateur SonarQube", true),
  SONAR_ORG("organisation SonarQube Cloud", false),
  JIRA_URL("URL de l'instance Jira", false),
  JIRA_TOKEN("jeton personnel Jira", true),
  GOCD_URL("URL du serveur GoCD", false),
  GOCD_TOKEN("jeton d'accès GoCD", true);

  private final String role;
  private final boolean secret;

  Env(String role, boolean secret) {
    this.role = role;
    this.secret = secret;
  }

  /** Le nom de la variable, tel qu'on l'exporte. */
  public String variable() {
    return name();
  }

  /** Ce que la variable donne à l'outil. */
  public String role() {
    return role;
  }

  /** Vrai pour un jeton : sa valeur ne s'affiche ni ne se consigne. */
  public boolean secret() {
    return secret;
  }

  /** Sa valeur dans {@code env}, ou null quand elle n'y est pas. */
  public @Nullable String in(Map<String, String> env) {
    return env.get(variable());
  }
}
