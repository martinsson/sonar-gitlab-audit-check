package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.io.PrintStream;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.StreamSupport;

/**
 * jira-projets.csv : pour chaque projet actif, le type de son tableau Jira Software (scrum, kanban,
 * simple), lu dans l'API agile. Sans Jira Software, ou sans droit, le type est « inconnu » et la
 * raison est écrite à côté : on le rapporte, on ne s'arrête pas. Pour les tableaux scrum dont un
 * sprint n'a pas ses dates dans les tickets, les sprints viennent aussi de l'API agile.
 */
final class BoardsCsv {

  static final List<String> HEADER = List.of("projet", "type_tableau", "tableaux", "remarque");

  /** Garde-fou : cinquante sprints par page, mille au plus par tableau. */
  private static final int MAX_PAGES = 20;

  private BoardsCsv() {}

  static void write(
      JiraSource jira, List<String> projects, SprintCatalog sprints, Output output, PrintStream err)
      throws Stop, IOException {
    try (CountedCsv csv =
        new CountedCsv(output.dir().resolve("jira-projets.csv"), output.comma(), HEADER)) {
      for (String p : projects) {
        RestResponse r = jira.boards(p);
        if (!r.ok()) {
          err.println("tableaux de " + p + " : " + r.why());
          csv.row(List.of(p, "inconnu", "", r.why()));
          continue;
        }
        List<JsonNode> boards =
            StreamSupport.stream(r.tree().path("values").spliterator(), false).toList();
        csv.row(row(p, boards));
        if (sprints.lacksDates(p)) {
          for (JsonNode b : boards) {
            if ("scrum".equals(b.path("type").asText()))
              fetchSprints(jira, b.path("id").asLong(), sprints, err);
          }
        }
      }
      err.println(csv.path() + " : " + csv.rows() + " projets");
    }
  }

  static List<String> row(String project, List<JsonNode> boards) {
    if (boards.isEmpty()) return List.of(project, "inconnu", "", "aucun tableau");
    TreeSet<String> types = new TreeSet<>();
    List<String> names = new ArrayList<>();
    for (JsonNode b : boards) {
      types.add(b.path("type").asText("inconnu"));
      names.add(b.path("name").asText(String.valueOf(b.path("id").asLong())));
    }
    String type = types.size() == 1 ? types.first() : "mixte";
    return List.of(project, type, names.stream().collect(Collectors.joining("|")), "");
  }

  private static void fetchSprints(
      JiraSource jira, long boardId, SprintCatalog sprints, PrintStream err) throws Stop {
    int startAt = 0;
    for (int page = 0; page < MAX_PAGES; page++) {
      RestResponse r = jira.boardSprints(boardId, startAt);
      if (!r.ok()) {
        err.println("sprints du tableau " + boardId + " : " + r.why());
        return;
      }
      JsonNode values = r.tree().path("values");
      for (JsonNode v : values) {
        SprintValue s = SprintValue.ofObject(v);
        if (s != null) sprints.fromAgile(s);
      }
      if (values.isEmpty() || r.tree().path("isLast").asBoolean(false)) return;
      startAt += values.size();
    }
  }
}
