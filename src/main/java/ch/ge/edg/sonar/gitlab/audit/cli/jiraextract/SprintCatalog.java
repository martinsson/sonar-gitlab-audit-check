package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.text.Times;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Les sprints vus dans les tickets (champ Sprint) et, quand les dates y manquaient, ceux de l'API
 * agile. Pour un même sprint, l'API agile a le dernier mot : c'est elle qui tient les dates.
 */
final class SprintCatalog {

  static final List<String> HEADER =
      List.of(
          "sprint_id", "sprint", "etat", "debut_le", "fin_le", "termine_le", "tableau", "source");

  /** Un sprint, et d'où on le tient. */
  private record Known(SprintValue sprint, String source) {}

  private final Map<Long, Known> byId = new TreeMap<>();
  private final Map<String, Set<Long>> idsByProject = new HashMap<>();

  /** Un sprint lu dans le champ d'un ticket du projet. */
  void seen(String project, SprintValue s) {
    idsByProject.computeIfAbsent(project, k -> new HashSet<>()).add(s.id());
    byId.merge(s.id(), new Known(s, "champ"), (old, now) -> old.source.equals("agile") ? old : now);
  }

  /** Un sprint de l'API agile, qui remplace ce que le champ en disait. */
  void fromAgile(SprintValue s) {
    byId.put(s.id(), new Known(s, "agile"));
  }

  /** Vrai si un sprint des tickets du projet n'a pas ses deux dates. */
  boolean lacksDates(String project) {
    for (long id : idsByProject.getOrDefault(project, Set.of())) {
      Known k = byId.get(id);
      if (k != null && (k.sprint.start() == null || k.sprint.end() == null)) return true;
    }
    return false;
  }

  int size() {
    return byId.size();
  }

  /** Une ligne par sprint, dans l'ordre des id. */
  List<List<String>> rows(ZoneId zone) {
    List<List<String>> out = new ArrayList<>();
    for (Known k : byId.values()) {
      SprintValue s = k.sprint;
      out.add(
          List.of(
              String.valueOf(s.id()),
              s.name(),
              s.state(),
              Times.format(s.start(), zone),
              Times.format(s.end(), zone),
              Times.format(s.complete(), zone),
              s.boardId() == null ? "" : String.valueOf(s.boardId()),
              k.source));
    }
    return out;
  }
}
