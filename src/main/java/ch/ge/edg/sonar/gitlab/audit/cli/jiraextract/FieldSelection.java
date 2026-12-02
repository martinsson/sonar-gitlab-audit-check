package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.PrintStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * Les champs propres à l'instance que le CSV des tickets reprend, lus dans /rest/api/2/field : les
 * champs personnalisés dont le nom évoque la plateforme ou la gravité, ceux demandés par --field,
 * et le champ « Epic Link » de Jira Software, dont l'id change d'une instance à l'autre.
 */
final class FieldSelection {

  /**
   * Champs personnalisés repris d'office : ceux qui pourraient dire la plateforme ou la gravité.
   */
  static final Pattern AUTO_FIELD =
      Pattern.compile(
          "(?i)env|plateforme|platform|s[ée]v[ée]rit|severity|gravit|impact|incident|cause|origine"
              + "|d[ée]tect");

  private static final String EPIC_LINK = ":gh-epic-link";
  private static final String SPRINT = ":gh-sprint";
  private static final String STORY_POINTS = ":jsw-story-points";

  /**
   * Le nom du champ d'estimation, faute de type reconnu : « Story Points », « Story point estimate
   * ».
   */
  private static final Pattern POINTS_NAME = Pattern.compile("(?i)story[ -]?points?");

  /** Les colonnes que l'extraction de processus ajoute aux tickets. */
  static final List<String> PROCESS_HEADER = List.of("points", "nb_sprints", "sprint_ids");

  /** Ce que l'extraction de processus lit d'un ticket, hors champs propres à l'instance. */
  private static final String PROCESS_BASE =
      "project,issuetype,status,created,resolutiondate,resolution,fixVersions,parent";

  private final Map<String, String> columns;
  private final @Nullable String epicField;
  private final @Nullable String sprintField;
  private final @Nullable String pointsField;
  private final boolean process;

  private FieldSelection(
      Map<String, String> columns,
      @Nullable String epicField,
      @Nullable String sprintField,
      @Nullable String pointsField,
      boolean process) {
    this.columns = columns;
    this.epicField = epicField;
    this.sprintField = sprintField;
    this.pointsField = pointsField;
    this.process = process;
  }

  /** Aucune colonne en plus, pas d'épopée : l'extraction légère ne lit pas les champs. */
  public static FieldSelection none() {
    return new FieldSelection(Map.of(), null, null, null, false);
  }

  /**
   * La sélection de l'extraction de processus : le champ Sprint, celui des points d'estimation et
   * l'Epic Link, trouvés par leur schéma dans /rest/api/2/field, jamais par un id écrit en dur.
   * Sans eux la colonne reste vide, et la page le dit au lieu de compter zéro.
   *
   * @param fields la réponse de /rest/api/2/field
   */
  public static FieldSelection forProcess(JsonNode fields) {
    String epic = null;
    String sprint = null;
    String points = null;
    String pointsByName = null;
    for (JsonNode f : fields) {
      String id = f.path("id").asText();
      String custom = f.path("schema").path("custom").asText("");
      if (custom.endsWith(EPIC_LINK)) epic = id;
      if (custom.endsWith(SPRINT)) sprint = id;
      if (custom.endsWith(STORY_POINTS)) points = id;
      if (pointsByName == null
          && f.path("custom").asBoolean(false)
          && "number".equals(f.path("schema").path("type").asText())
          && POINTS_NAME.matcher(f.path("name").asText()).find()) {
        pointsByName = id;
      }
    }
    return new FieldSelection(Map.of(), epic, sprint, points != null ? points : pointsByName, true);
  }

  /** Le paramètre « fields » de la recherche de processus. */
  public String searchFields() {
    StringBuilder out = new StringBuilder(PROCESS_BASE);
    for (String id : new String[] {epicField, sprintField, pointsField}) {
      if (id != null) out.append(',').append(id);
    }
    return out.toString();
  }

  /** Ce que l'extraction de processus a trouvé, ou pas : une ligne par champ. */
  public List<String> describe() {
    return List.of(
        "Champ Sprint : " + orMissing(sprintField),
        "Champ points d'estimation : " + orMissing(pointsField),
        "Champ Epic Link : " + orMissing(epicField));
  }

  private static String orMissing(@Nullable String id) {
    return id == null ? "introuvable (colonne vide)" : id;
  }

  /**
   * La sélection d'une instance.
   *
   * @param fields la réponse de /rest/api/2/field
   * @param wanted les --field, par id ou par nom (sans égard à la casse)
   * @param err où dire qu'un champ demandé n'existe pas : on l'ignore, on ne s'arrête pas
   */
  public static FieldSelection of(JsonNode fields, List<String> wanted, PrintStream err) {
    Map<String, String> names = new LinkedHashMap<>();
    Map<String, String> columns = new LinkedHashMap<>();
    String epic = null;
    for (JsonNode f : fields) {
      String id = f.path("id").asText();
      String name = f.path("name").asText();
      names.put(id, name);
      if (f.path("schema").path("custom").asText("").endsWith(EPIC_LINK)) epic = id;
      if (f.path("custom").asBoolean(false) && AUTO_FIELD.matcher(name).find()) {
        columns.put(id, name);
      }
    }
    for (String w : wanted) {
      Map.Entry<String, String> field = lookup(names, w);
      if (field == null) err.println("Champ inconnu, ignoré : " + w);
      else columns.put(field.getKey(), field.getValue());
    }
    return new FieldSelection(columns, epic, null, null, false);
  }

  /** Par id d'abord, puis par nom : le premier dans l'ordre de /rest/api/2/field. */
  private static Map.@Nullable Entry<String, String> lookup(Map<String, String> names, String w) {
    String byId = names.get(w);
    if (byId != null) return Map.entry(w, byId);
    for (Map.Entry<String, String> e : names.entrySet()) {
      if (e.getValue().equalsIgnoreCase(w)) return e;
    }
    return null;
  }

  /** « Champs en plus : … », s'il y en a. */
  public void announce(PrintStream err) {
    if (!columns.isEmpty()) err.println("Champs en plus : " + String.join(", ", columns.values()));
  }

  /** Les en-têtes des colonnes en plus : « nom [id] ». */
  public List<String> headers() {
    List<String> out = new ArrayList<>();
    columns.forEach((id, name) -> out.add(name + " [" + id + "]"));
    if (process) out.addAll(PROCESS_HEADER);
    return out;
  }

  /** Les cellules des colonnes en plus, pour les champs d'un ticket. */
  public List<String> cells(JsonNode issueFields) {
    List<String> out = new ArrayList<>();
    for (String id : columns.keySet()) out.add(FieldValue.render(issueFields.path(id)));
    if (process) {
      out.add(points(issueFields));
      List<SprintValue> sprints = sprints(issueFields);
      out.add(String.valueOf(sprints.size()));
      out.add(sprints.stream().map(s -> String.valueOf(s.id())).collect(Collectors.joining("|")));
    }
    return out;
  }

  /** Les sprints d'un ticket, vide sans champ Sprint. */
  public List<SprintValue> sprints(JsonNode issueFields) {
    return sprintField == null ? List.of() : SprintValue.all(issueFields.path(sprintField));
  }

  private String points(JsonNode issueFields) {
    if (pointsField == null) return "";
    JsonNode v = issueFields.path(pointsField);
    if (!v.isNumber()) return "";
    return BigDecimal.valueOf(v.asDouble()).stripTrailingZeros().toPlainString().replace('.', ',');
  }

  /** L'épopée d'un ticket ; vide si l'instance n'a pas de champ Epic Link. */
  public String epic(JsonNode issueFields) {
    return epicField == null ? "" : FieldValue.render(issueFields.path(epicField));
  }
}
