package ch.ge.edg.sonar.gitlab.audit.cli.projectmapping;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.stream.Collectors;
import picocli.CommandLine.Command;
import picocli.CommandLine.Option;

/**
 * Ce que le mapping des projets, tenu à la main, rattache à un projet GitLab : ses projets Sonar et
 * Jira, ses pipelines GoCD et sa stratégie de déploiement, pour ci/build-project.sh.
 *
 * <p>Colonnes {@code gitlab, sonar, jira, gocd}, une valeur par cellule ; un projet qui en a
 * plusieurs occupe plusieurs lignes. La colonne facultative {@code deploiement} est une valeur de
 * {@code DoraProject --deploy-mapping}, une seule par projet.
 */
@Command(
    name = "ProjectResources",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description =
        "Écrit les projets Sonar et Jira, les pipelines GoCD et la stratégie de déploiement d'un"
            + " projet GitLab.")
public class ProjectResources implements Callable<Integer> {

  @Option(
      names = "--mapping",
      required = true,
      description = "CSV tenu à la main : gitlab, sonar, jira, gocd, deploiement (facultative)")
  Path mapping = Path.of("mapping-projets.csv");

  @Option(names = "--gitlab-project", required = true, description = "chemin (groupe/projet)")
  String project = "";

  private final Host host;

  ProjectResources(Host host) {
    this.host = host;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new ProjectResources(host)).execute(args));
  }

  @Override
  public Integer call() {
    List<Csv.Row> rows;
    try {
      Csv.Table table = Csv.read(mapping);
      table.require(mapping, "votre mapping des projets", "gitlab", "jira", "gocd");
      rows = table.rows().stream().filter(r -> r.str("gitlab").equalsIgnoreCase(project)).toList();
    } catch (IOException e) {
      host.err().println("Mapping illisible : " + e.getMessage());
      return 2;
    }
    if (rows.isEmpty()) host.err().println(project + " n'est pas dans " + mapping + ".");
    String deploy = values(rows, "deploiement");
    if (deploy.contains(",")) {
      host.err().println(project + " : une seule stratégie de déploiement, pas " + deploy + ".");
      return 2;
    }
    host.out().println("sonar=" + values(rows, "sonar"));
    host.out().println("jira=" + values(rows, "jira"));
    host.out().println("gocd=" + values(rows, "gocd"));
    host.out().println("deploiement=" + deploy);
    return 0;
  }

  private static String values(List<Csv.Row> rows, String column) {
    return rows.stream()
        .map(r -> r.str(column))
        .filter(v -> !v.isEmpty())
        .distinct()
        .collect(Collectors.joining(","));
  }
}
