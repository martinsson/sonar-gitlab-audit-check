package ch.ge.edg.sonar.gitlab.audit.cli.doralocate;

import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.gocd.GocdApi;
import ch.ge.edg.sonar.gitlab.audit.jira.JiraApi;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Env;
import ch.ge.edg.sonar.gitlab.audit.runtime.FromEnv;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.time.Clock;
import java.util.concurrent.Callable;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Command;
import picocli.CommandLine.Option;

/**
 * Aide exploratoire : pour un projet GitLab, quels projets Jira (clés citées dans les commits, les
 * MR et les branches) et quels pipelines GoCD (dépôt git, puis pipelines en aval) lui
 * correspondent. Propose ensuite les commandes d'extraction. GET seulement.
 */
@Command(
    name = "DoraLocate",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description = {
      "Pour un projet GitLab, propose le projet Jira et les pipelines GoCD qui vont avec.",
      "Chaque partie ne tourne que si son URL et son jeton sont fournis."
    })
public class DoraLocate implements Callable<Integer> {

  @Option(
      names = "--gitlab-project",
      required = true,
      description = "Chemin (groupe/projet), URL ou id du projet GitLab")
  String project = "";

  @Option(
      names = "--days",
      defaultValue = "365",
      description = "Commits et MR des N derniers jours")
  int days;

  @Option(names = "--max-commits", defaultValue = "3000", description = "Commits lus au plus")
  int maxCommits;

  @Option(
      names = "--gocd-index",
      defaultValue = "extraction/gocd-index.json",
      description =
          "Index des pipelines GoCD (dépôts et amont), réutilisé d'une recherche à l'autre")
  Path index = Path.of("extraction/gocd-index.json");

  @Option(
      names = "--refresh-index",
      description = "Reconstruit l'index GoCD même s'il a moins d'un jour")
  boolean refresh;

  @FromEnv(Env.GITLAB_URL)
  @Option(names = "--gitlab-url")
  @Nullable String gitlabUrl;

  @FromEnv(Env.GITLAB_APP_TOKEN)
  @Option(names = "--gitlab-token")
  @Nullable String gitlabToken;

  @FromEnv(Env.JIRA_URL)
  @Option(names = "--jira-url")
  @Nullable String jiraUrl;

  @FromEnv(Env.JIRA_TOKEN)
  @Option(names = "--jira-token")
  @Nullable String jiraToken;

  @FromEnv(Env.GOCD_URL)
  @Option(names = "--gocd-url")
  @Nullable String gocdUrl;

  @FromEnv(Env.GOCD_TOKEN)
  @Option(names = "--gocd-token")
  @Nullable String gocdToken;

  @Option(names = "--insecure", description = "Accepte un certificat auto-signé")
  boolean insecure;

  private final Host host;

  /**
   * L'âge de l'index et la période lue viennent de l'horloge de {@code host}, les dates de son
   * fuseau.
   */
  DoraLocate(Host host) {
    this.host = host;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new DoraLocate(host)).execute(args));
  }

  @Override
  public Integer call() throws IOException, GeneralSecurityException {
    Console console = host.console("auto");
    PrintStream out = console.out();
    PrintStream err = console.err();
    Clock clock = host.clock();
    try {
      Gitlab gitlab = Access.gitlab(gitlabUrl, gitlabToken, insecure, console, host.sleeper());
      GitlabProject p = GitlabProject.find(gitlab, project);
      out.println("Projet GitLab : " + p.pathWithNamespace() + " (id " + p.id() + ")");
      Context ctx = new Context(out, err, clock, new Suggestions());
      if (present(jiraUrl) && present(jiraToken)) {
        new JiraSection(gitlab, JiraApi.connect(jiraUrl, jiraToken, insecure, host.sleeper()), ctx)
            .run(p, days, maxCommits);
      } else {
        out.println(ignored("Jira", Env.JIRA_URL, Env.JIRA_TOKEN));
      }
      if (present(gocdUrl) && present(gocdToken)) {
        new GocdSection(GocdApi.connect(gocdUrl, gocdToken, insecure, host.sleeper()), ctx)
            .run(p, index, refresh);
      } else {
        out.println(ignored("GoCD", Env.GOCD_URL, Env.GOCD_TOKEN));
      }
      ctx.suggestions().print(out);
      return 0;
    } catch (Stop e) {
      err.println("Arrêt : " + e.getMessage());
      return 2;
    }
  }

  private static String ignored(String tool, Env url, Env token) {
    return "\n(" + tool + " ignoré : " + url.variable() + " / " + token.variable() + " absents)";
  }

  static boolean present(@Nullable String s) {
    return s != null && !s.isBlank();
  }
}
