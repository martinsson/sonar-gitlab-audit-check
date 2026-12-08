package ch.ge.edg.sonar.gitlab.audit.cli.projectgap;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.stream.Stream;

/** Les CSV que le rapport d'ensemble a publiés ; un fichier qui n'y est pas ne dit rien. */
record GlobalReport(Path data) {

  /** Vrai quand le rapport a mesuré les pratiques du projet. */
  boolean measured(String project) throws IOException {
    return rows("pratiques.csv").stream()
        .anyMatch(r -> r.str(GitlabPractices.PATH).equalsIgnoreCase(project));
  }

  /**
   * Les clés à lire dans Sonar : celles du mapping, sinon celles que la CI et le pom du projet
   * déclarent. Aucune quand l'inventaire Sonar du rapport les connaît déjà : toutes celles du
   * mapping, ou au moins une de celles du projet, qui en déclare souvent deux pour un seul.
   */
  List<String> keysToRead(List<String> mapped, Csv.Table measured, String project)
      throws IOException {
    List<String> known =
        rows("sonar-inventaire.csv").stream().map(r -> r.str(SonarInventory.KEY)).toList();
    if (!mapped.isEmpty()) return known.containsAll(mapped) ? List.of() : mapped;
    List<String> declared =
        measured.rows().stream()
            .filter(r -> r.str(GitlabPractices.PATH).equalsIgnoreCase(project))
            .flatMap(
                r -> Stream.of(r.str(GitlabPractices.SONAR_KEY), r.str(GitlabPractices.POM_KEY)))
            .filter(k -> !k.isEmpty())
            .distinct()
            .toList();
    return declared.stream().anyMatch(known::contains) ? List.of() : declared;
  }

  /** Les paires du mapping, saisies à la main ; sinon les décisions prises sur le rapport. */
  Decisions decisions(String project, List<String> mapped) throws IOException {
    return mapped.isEmpty()
        ? Decisions.kept(project, rows("appariement.csv"))
        : Decisions.mapped(project, mapped);
  }

  private List<Csv.Row> rows(String name) throws IOException {
    Path file = data.resolve(name);
    return Files.exists(file) ? Csv.read(file).rows() : List.of();
  }
}
