package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.jira.JiraApi;
import ch.ge.edg.sonar.gitlab.audit.text.Times;
import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * Un sprint tel que le champ Sprint d'un ticket le donne. Jira Data Center rend un tableau de
 * textes «
 * com.atlassian.greenhopper.service.sprint.Sprint@1a2b[id=7,rapidViewId=3,state=CLOSED,name=Sprint
 * 7,startDate=2026-02-23T09:00:00.000+01:00,endDate=…,completeDate=…,sequence=7,goal=…] » ; Jira
 * Cloud, et peut-être les versions récentes, des objets {id, name, state, startDate…}. Les deux
 * sont lus. Le texte DC est lu d'après sa forme connue, jamais vue sur une vraie instance : un
 * sprint qu'on ne sait pas lire est ignoré, il ne fait pas échouer l'extraction.
 *
 * @param state ACTIVE, CLOSED ou FUTURE (casse de Jira), vide si inconnu
 */
record SprintValue(
    long id,
    String name,
    String state,
    @Nullable Instant start,
    @Nullable Instant end,
    @Nullable Instant complete,
    @Nullable Long boardId) {

  /** Les clés que le texte DC peut porter ; un nom ou un but peut contenir des virgules. */
  private static final Pattern KEY =
      Pattern.compile(
          "(?:^|,)(id|rapidViewId|state|name|startDate|endDate|completeDate|activatedDate"
              + "|sequence|goal|autoStartStop|synced)=");

  /** Tous les sprints d'un ticket, dans l'ordre du champ ; vide si le champ est absent. */
  static List<SprintValue> all(@Nullable JsonNode field) {
    List<SprintValue> out = new ArrayList<>();
    if (field == null || !field.isArray()) return out;
    for (JsonNode n : field) {
      SprintValue s = n.isObject() ? ofObject(n) : ofText(n.asText(""));
      if (s != null) out.add(s);
    }
    return out;
  }

  /** Un sprint de l'API agile : même forme que l'objet. */
  static @Nullable SprintValue ofObject(JsonNode n) {
    if (!n.path("id").canConvertToLong()) return null;
    JsonNode board = n.has("originBoardId") ? n.path("originBoardId") : n.path("boardId");
    return new SprintValue(
        n.path("id").asLong(),
        n.path("name").asText(""),
        n.path("state").asText(""),
        JiraApi.instant(n.path("startDate")),
        JiraApi.instant(n.path("endDate")),
        JiraApi.instant(n.path("completeDate")),
        board.canConvertToLong() ? board.asLong() : null);
  }

  /** Le texte DC ; null s'il n'a pas d'id lisible. */
  static @Nullable SprintValue ofText(String text) {
    int open = text.indexOf('[');
    int close = text.lastIndexOf(']');
    if (open < 0 || close < open) return null;
    String body = text.substring(open + 1, close);
    Matcher m = KEY.matcher(body);
    List<String[]> parts = new ArrayList<>();
    int valueStart = -1;
    String key = null;
    while (m.find()) {
      if (key != null) parts.add(new String[] {key, body.substring(valueStart, m.start())});
      key = m.group(1);
      valueStart = m.end();
    }
    if (key != null) parts.add(new String[] {key, body.substring(valueStart)});
    String id = value(parts, "id");
    if (id == null || !id.matches("\\d+")) return null;
    String board = value(parts, "rapidViewId");
    return new SprintValue(
        Long.parseLong(id),
        orEmpty(value(parts, "name")),
        orEmpty(value(parts, "state")),
        Times.parse(value(parts, "startDate")),
        Times.parse(value(parts, "endDate")),
        Times.parse(value(parts, "completeDate")),
        board != null && board.matches("\\d+") ? Long.valueOf(board) : null);
  }

  private static @Nullable String value(List<String[]> parts, String key) {
    for (String[] p : parts) {
      if (p[0].equals(key)) return "<null>".equals(p[1]) ? null : p[1];
    }
    return null;
  }

  private static String orEmpty(@Nullable String s) {
    return s == null ? "" : s;
  }
}
