package ch.ge.edg.sonar.gitlab.audit.cli.projectgap;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Command;
import picocli.CommandLine.Option;

/**
 * Ce que le rapport d'ensemble ne dit pas d'un projet, pour que ci/build-project.sh ne mesure que
 * cela. Il lit les CSV du rapport et n'en écrit aucun.
 *
 * <p>Sans {@code --pratiques} : le projet est-il dans pratiques.csv ? Avec {@code --pratiques}, la
 * ligne qu'on vient de mesurer : quelles clés Sonar faut-il aller lire, et quelles décisions
 * d'appariement le croisement doit-il respecter.
 */
@Command(
    name = "ProjectGap",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description = "Dit ce que le rapport d'ensemble n'a pas d'un projet GitLab.")
public class ProjectGap implements Callable<Integer> {

  @Option(
      names = "--data",
      required = true,
      description = "dossier des CSV du rapport d'ensemble (data/ du site), absent ou non")
  Path data = Path.of("public/data");

  @Option(names = "--gitlab-project", required = true, description = "chemin (groupe/projet)")
  String project = "";

  @Option(names = "--pratiques", description = "pratiques.csv mesuré pour ce projet seul")
  @Nullable Path measured;

  @Option(
      names = "--sonar",
      split = ",",
      description = "clés Sonar que le mapping des projets donne à ce projet")
  List<String> mapped = List.of();

  @Option(names = "--appariement", description = "appariement à écrire pour le croisement")
  @Nullable Path mapping;

  private final Host host;

  ProjectGap(Host host) {
    this.host = host;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new ProjectGap(host)).execute(args));
  }

  @Override
  public Integer call() {
    GlobalReport report = new GlobalReport(data);
    // Le mapping peut laisser la liste vide : --sonar= donne une clé vide.
    List<String> keys = mapped.stream().filter(k -> !k.isEmpty()).toList();
    try {
      Path pratiques = measured;
      if (pratiques == null) {
        host.out().println("pratiques=" + (report.measured(project) ? "presentes" : "absentes"));
        return 0;
      }
      Csv.Table row = Csv.read(pratiques);
      List<String> toRead = report.keysToRead(keys, row, project);
      Path out = mapping;
      // Le croisement compare les chemins à la lettre : celui de GitLab, pas celui qu'on a tapé.
      if (out != null) report.decisions(spelled(row), keys).write(out);
      host.out().println("sonar=" + String.join(",", toRead));
      return 0;
    } catch (IOException e) {
      host.err().println("CSV illisible : " + e.getMessage());
      return 2;
    }
  }

  private String spelled(Csv.Table row) {
    return row.rows().stream()
        .map(r -> r.str(GitlabPractices.PATH))
        .filter(project::equalsIgnoreCase)
        .findFirst()
        .orElse(project);
  }
}
