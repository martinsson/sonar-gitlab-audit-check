package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.gitlab.GitlabWarnings;
import ch.ge.edg.sonar.gitlab.audit.gocd.GocdApi;
import ch.ge.edg.sonar.gitlab.audit.jira.JiraApi;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Env;
import ch.ge.edg.sonar.gitlab.audit.runtime.FromEnv;
import ch.ge.edg.sonar.gitlab.audit.runtime.Sleeper;
import java.io.IOException;
import java.security.GeneralSecurityException;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Option;

/**
 * Les trois instances et leurs jetons, tels que les options ou l'environnement les donnent. Chacune
 * ne s'ouvre que si l'extraction en a besoin : sans pipeline GoCD ni projet Jira, leurs URL peuvent
 * manquer.
 */
final class Connections {

  private static final int TIMEOUT_SECONDS = 60;

  @FromEnv(Env.GITLAB_URL)
  @Option(names = "--gitlab-url")
  @Nullable String gitlabUrl;

  @FromEnv(Env.GITLAB_APP_TOKEN)
  @Option(names = "--gitlab-token")
  @Nullable String gitlabToken;

  @FromEnv(Env.GOCD_URL)
  @Option(names = "--gocd-url")
  @Nullable String gocdUrl;

  @FromEnv(Env.GOCD_TOKEN)
  @Option(names = "--gocd-token")
  @Nullable String gocdToken;

  @FromEnv(Env.JIRA_URL)
  @Option(names = "--jira-url")
  @Nullable String jiraUrl;

  @FromEnv(Env.JIRA_TOKEN)
  @Option(names = "--jira-token")
  @Nullable String jiraToken;

  @Option(names = "--insecure", description = "Accepte un certificat auto-signé")
  boolean insecure;

  /** GitLab par PRIVATE-TOKEN ; ses avertissements vont sur la sortie d'erreur. */
  Gitlab gitlab(Console console, Sleeper sleeper)
      throws Stop, IOException, GeneralSecurityException {
    Gitlab.Connection c =
        new Gitlab.Connection(
            Stop.require(gitlabUrl, Env.GITLAB_URL),
            Stop.require(gitlabToken, Env.GITLAB_APP_TOKEN),
            TIMEOUT_SECONDS,
            insecure,
            null);
    return new Gitlab(c, GitlabWarnings.onError(console), sleeper);
  }

  GocdApi gocd(Sleeper sleeper) throws Stop, IOException {
    return GocdApi.connect(gocdUrl, gocdToken, insecure, sleeper);
  }

  JiraApi jira(Sleeper sleeper) throws Stop, IOException {
    return JiraApi.connect(jiraUrl, jiraToken, insecure, sleeper);
  }
}
