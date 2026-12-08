package ch.ge.edg.sonar.gitlab.audit.cli.projectgap;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.exchange.Mapping;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import ch.ge.edg.sonar.gitlab.audit.matching.Confidence;
import com.opencsv.CSVWriter;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;

/** Les lignes d'appariement d'un projet que le croisement ne doit pas recalculer. */
record Decisions(List<Line> lines) {

  private static final String LEFT = Mapping.left(GitlabPractices.PATH);
  private static final String RIGHT = Mapping.right(SonarInventory.KEY);

  record Line(String path, String key, String method, String confidence) {}

  static Decisions mapped(String project, List<String> keys) {
    return new Decisions(
        keys.stream()
            .map(k -> new Line(project, k, "mapping des projets", Confidence.MANUEL.code()))
            .toList());
  }

  /** Les lignes du projet qu'un humain a saisies : manuel et rejete. */
  static Decisions kept(String project, List<Csv.Row> mapping) {
    return new Decisions(
        mapping.stream()
            .filter(r -> r.str(LEFT).equalsIgnoreCase(project))
            .filter(Decisions::byHand)
            .map(
                r ->
                    new Line(
                        project, r.str(RIGHT), r.str(Mapping.METHOD), r.str(Mapping.CONFIDENCE)))
            .toList());
  }

  private static boolean byHand(Csv.Row row) {
    Confidence c = Confidence.parse(row.str(Mapping.CONFIDENCE));
    return c == Confidence.MANUEL || c == Confidence.REJETE;
  }

  /** Rien à écrire sans décision : le croisement part alors d'une page blanche. */
  void write(Path file) throws IOException {
    if (lines.isEmpty()) return;
    try (CSVWriter w = Csv.writer(file, false)) {
      w.writeNext(new String[] {LEFT, RIGHT, Mapping.METHOD, Mapping.CONFIDENCE});
      for (Line l : lines) {
        w.writeNext(new String[] {l.path(), l.key(), l.method(), l.confidence()});
      }
    }
  }
}
