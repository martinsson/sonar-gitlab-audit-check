package ch.ge.edg.sonar.gitlab.audit.cli.projectkeys;

import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.gitlab.GitlabWarnings;
import ch.ge.edg.sonar.gitlab.audit.gitlab.RepoPath;
import ch.ge.edg.sonar.gitlab.audit.matching.Confidence;
import ch.ge.edg.sonar.gitlab.audit.matching.Known;
import ch.ge.edg.sonar.gitlab.audit.matching.KnownProjects;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Env;
import ch.ge.edg.sonar.gitlab.audit.runtime.FromEnv;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.util.Optional;
import java.util.concurrent.Callable;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Command;
import picocli.CommandLine.Option;

/**
 * Les clés d'un projet à partir de son seul chemin GitLab : la clé Sonar (appariement, inventaire
 * global, sinon le dépôt), les projets Jira et les pipelines GoCD donnés une fois. Ce qui est sûr
 * est gardé dans l'appariement, pour ne plus le chercher ni le redonner.
 */
@Command(
    name = "ProjectKeys",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description = {
      "Les clés Sonar, Jira et GoCD d'un projet GitLab, gardées dans l'appariement.",
      "Sur la sortie standard : sonar=…, jira=…, gocd=… (vide : inconnu)."
    })
public class ProjectKeys implements Callable<Integer> {

  private static final int TIMEOUT_SECONDS = 60;

  @Option(
      names = "--gitlab-project",
      required = true,
      description = "Chemin (groupe/projet) du projet GitLab")
  String project = "";

  @Option(
      names = "--appariement",
      defaultValue = "appariement.csv",
      description =
          "appariement lu et complété ; les CSV de l'inventaire global sont cherchés à côté"
              + " (défaut : ${DEFAULT-VALUE})")
  Path mapping = Path.of("appariement.csv");

  @Option(names = "--jira", description = "Projet(s) Jira, à ne donner qu'une fois")
  String jira = "";

  @Option(
      names = "--gocd-pipeline",
      description = "Pipeline(s) GoCD de mise en production, à ne donner qu'une fois")
  String gocd = "";

  @FromEnv(Env.GITLAB_URL)
  @Option(names = "--gitlab-url")
  @Nullable String gitlabUrl;

  @FromEnv(Env.GITLAB_APP_TOKEN)
  @Option(names = "--gitlab-token")
  @Nullable String gitlabToken;

  @Option(names = "--insecure", description = "Accepte un certificat auto-signé")
  boolean insecure;

  private final Host host;

  ProjectKeys(Host host) {
    this.host = host;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new ProjectKeys(host)).execute(args));
  }

  @Override
  public Integer call() throws IOException, GeneralSecurityException {
    Console console = host.console("auto");
    PrintStream err = console.err();
    String path = RepoPath.of(project);
    Path file = host.workDir().resolve(mapping);
    KnownProjects projects = new KnownProjects(file);
    Known before = projects.find(path);
    Known after = before.withHandKeys(jira, gocd);
    int status = 0;
    try {
      after = withSonarKey(after, path, file, console);
    } catch (Stop e) {
      err.println("Clé Sonar non cherchée : " + e.getMessage());
      status = 1;
    }
    if (!after.equals(before)) {
      projects.keep(path, after);
      err.println("Appariement complété : " + file);
    }
    console.out().println("sonar=" + (after.sure() ? after.sonarKey() : ""));
    console.out().println("jira=" + after.jira());
    console.out().println("gocd=" + after.gocd());
    return status;
  }

  /** Une paire sûre déjà écrite ne se recherche pas ; un rejet saisi à la main se respecte. */
  private Known withSonarKey(Known known, String path, Path file, Console console)
      throws Stop, IOException, GeneralSecurityException {
    PrintStream err = console.err();
    if (known.sure()) {
      err.println("Clé Sonar : " + known.sonarKey() + " (déjà dans l'appariement)");
      return known;
    }
    if (known.confidence() == Confidence.REJETE) {
      err.println("Clé Sonar : aucune, la paire est rejetée dans l'appariement");
      return known;
    }
    Path dir = file.toAbsolutePath().getParent();
    SonarKeySearch search = new SonarKeySearch(dir != null ? dir : host.workDir());
    Optional<SonarKeySearch.Found> found = search.inInventory(path);
    if (found.isEmpty()) found = search.inGitlab(gitlab(console), path);
    if (found.isEmpty()) {
      err.println("Clé Sonar : introuvable de façon sûre, rien n'est gardé");
      return known;
    }
    SonarKeySearch.Found f = found.get();
    err.println("Clé Sonar : " + f.key() + " (" + f.method() + ", " + f.where() + ")");
    return known.withSonar(f.key(), f.method(), f.confidence());
  }

  private Gitlab gitlab(Console console) throws Stop, IOException, GeneralSecurityException {
    Gitlab.Connection c =
        new Gitlab.Connection(
            Stop.require(gitlabUrl, Env.GITLAB_URL),
            Stop.require(gitlabToken, Env.GITLAB_APP_TOKEN),
            TIMEOUT_SECONDS,
            insecure,
            null);
    return new Gitlab(c, GitlabWarnings.onError(console), host.sleeper());
  }
}
