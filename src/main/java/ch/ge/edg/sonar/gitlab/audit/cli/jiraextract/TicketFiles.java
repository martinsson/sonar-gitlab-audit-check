package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.csv.Jsonl;
import ch.ge.edg.sonar.gitlab.audit.text.Times;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * Les trois fichiers qu'alimente chaque ticket : jira-tickets.csv, jira-transitions.csv et, sauf
 * --no-raw, jira-tickets.jsonl, le ticket tel que Jira l'a rendu.
 */
final class TicketFiles implements AutoCloseable {

  static final List<String> TRANSITIONS_HEADER =
      List.of("cle", "le", "de", "vers", "categorie_vers");

  private final Output output;
  private final FieldSelection fields;
  private final Map<String, String> categories;
  private final CountedCsv tickets;
  private final @Nullable CountedCsv transitions;
  private final @Nullable Jsonl raw;

  /**
   * Ouvre les fichiers dans {@code output.dir()}, en-têtes écrits.
   *
   * @param categories id de statut → catégorie
   * @param history faux pour l'extraction légère : pas d'historique, donc pas de
   *     jira-transitions.csv et des colonnes de changements laissées vides plutôt qu'à zéro
   */
  public TicketFiles(
      Output output, FieldSelection fields, Map<String, String> categories, boolean history)
      throws IOException {
    this.output = output;
    this.fields = fields;
    this.categories = categories;
    this.tickets =
        new CountedCsv(
            output.dir().resolve("jira-tickets.csv"), output.comma(), IssueRow.header(fields));
    this.transitions =
        history
            ? new CountedCsv(
                output.dir().resolve("jira-transitions.csv"), output.comma(), TRANSITIONS_HEADER)
            : null;
    this.raw = output.raw() ? new Jsonl(output.dir().resolve("jira-tickets.jsonl")) : null;
  }

  /** Un ticket, historique complet. */
  public void write(JsonNode issue) throws IOException {
    if (raw != null) raw.write(issue);
    String key = issue.path("key").asText();
    StatusTimeline timeline = StatusTimeline.of(issue.path("changelog"), categories);
    List<String> cells = IssueRow.cells(issue, timeline, fields, output.zone());
    if (transitions == null) {
      cells.set(IssueRow.HEADER.indexOf("nb_changements_statut"), "");
    } else {
      for (StatusTimeline.Transition t : timeline.transitions()) {
        transitions.row(
            List.of(key, Times.format(t.at(), output.zone()), t.from(), t.to(), t.category()));
      }
    }
    tickets.row(cells);
  }

  /** « …/jira-tickets.csv : 12 tickets, 40 changements de statut ». */
  public String summary() {
    String count = tickets.path() + " : " + tickets.rows() + " tickets";
    return transitions == null
        ? count + " (sans historique)"
        : count + ", " + transitions.rows() + " changements de statut";
  }

  @Override
  public void close() throws IOException {
    // Une erreur d'écriture arrête l'outil : inutile de fermer les autres à tout prix.
    tickets.close();
    if (transitions != null) transitions.close();
    if (raw != null) raw.close();
  }
}
