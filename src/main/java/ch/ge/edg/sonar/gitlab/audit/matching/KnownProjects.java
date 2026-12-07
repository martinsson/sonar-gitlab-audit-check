package ch.ge.edg.sonar.gitlab.audit.matching;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.exchange.Mapping;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import com.opencsv.CSVWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Le fichier d'appariement Sonar × GitLab lu et complété un projet à la fois, par chemin GitLab.
 * Les autres lignes et les autres colonnes restent ce qu'elles étaient.
 */
public final class KnownProjects {

  private static final String LEFT = Mapping.left(GitlabPractices.PATH);
  private static final String RIGHT = Mapping.right(SonarInventory.KEY);

  private final Path file;

  public KnownProjects(Path file) {
    this.file = file;
  }

  /** Ce que le fichier sait de ce projet ; {@link Known#NOTHING} sans fichier ou sans ligne. */
  public Known find(String gitlabPath) throws IOException {
    for (Csv.Row row : table().rows()) {
      if (row.str(LEFT).equals(gitlabPath)) {
        return new Known(
            row.str(RIGHT),
            row.str(Mapping.METHOD),
            Confidence.parse(row.str(Mapping.CONFIDENCE)),
            row.str(Mapping.JIRA),
            row.str(Mapping.GOCD));
      }
    }
    return Known.NOTHING;
  }

  /** Écrit la ligne de ce projet, l'ancien fichier gardé en .bak. */
  public void keep(String gitlabPath, Known known) throws IOException {
    Csv.Table before = table();
    boolean existed = Files.exists(file);
    boolean comma = existed && Csv.commaSeparated(file);
    Set<String> header = new LinkedHashSet<>(before.header());
    header.addAll(
        List.of(LEFT, RIGHT, Mapping.METHOD, Mapping.CONFIDENCE, Mapping.JIRA, Mapping.GOCD));
    Map<String, String> mine =
        Map.of(
            LEFT,
            gitlabPath,
            RIGHT,
            known.sonarKey(),
            Mapping.METHOD,
            known.method(),
            Mapping.CONFIDENCE,
            known.confidence().code(),
            Mapping.JIRA,
            known.jira(),
            Mapping.GOCD,
            known.gocd());
    List<String[]> rows = new ArrayList<>();
    boolean found = false;
    for (Csv.Row row : before.rows()) {
      boolean current = row.str(LEFT).equals(gitlabPath);
      found |= current;
      rows.add(
          header.stream()
              .map(c -> current && mine.containsKey(c) ? mine.get(c) : row.str(c))
              .toArray(String[]::new));
    }
    if (!found) {
      rows.add(header.stream().map(c -> mine.getOrDefault(c, "")).toArray(String[]::new));
    }
    Path dir = file.toAbsolutePath().getParent();
    if (dir != null) Files.createDirectories(dir);
    if (existed) {
      Files.copy(
          file,
          file.resolveSibling(file.getFileName() + ".bak"),
          StandardCopyOption.REPLACE_EXISTING);
    }
    try (CSVWriter w = Csv.writer(file, comma)) {
      w.writeNext(header.toArray(String[]::new));
      rows.forEach(w::writeNext);
    }
  }

  private Csv.Table table() throws IOException {
    if (!Files.exists(file)) return new Csv.Table(Map.of(), List.of());
    Csv.Table table = Csv.read(file);
    if (!table.index().isEmpty()) {
      table.require(file, "un appariement Sonar × GitLab", LEFT, RIGHT, Mapping.CONFIDENCE);
    }
    return table;
  }
}
