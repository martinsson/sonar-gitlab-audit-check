package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.jira.JiraApi;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.text.Text;
import ch.ge.edg.sonar.gitlab.audit.text.Times;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.io.PrintStream;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * L'extraction « processus » : comment les équipes travaillent. Comme l'extraction légère (une
 * recherche pour tous les projets, jamais « updated »), avec en plus les champs qui disent le
 * processus : sprints, points, versions corrigées, épopée. Puis, pour les seuls projets actifs, le
 * type de tableau et les sprints (API agile), les versions et, sur demande, l'historique des
 * statuts des tickets résolus ou en cours.
 *
 * <p>Coût : une page de recherche par millier de tickets ; par projet actif, un appel pour ses
 * tableaux, un pour ses versions, un ou deux par tableau scrum si des sprints n'ont pas de dates ;
 * avec l'historique, une page par centaine de tickets résolus ou en cours des projets actifs, plus
 * un appel par ticket dont l'historique dépasse ce que la recherche rend.
 */
final class ProcessExtract {

  private final JiraSource jira;
  private final PrintStream err;
  private final Output output;
  private final Instant now;

  ProcessExtract(JiraSource jira, PrintStream err, Output output, Instant now) {
    this.jira = jira;
    this.err = err;
    this.output = output;
    this.now = now;
  }

  /**
   * @param projects les projets demandés ; vide pour tous
   * @param days la fenêtre : tickets créés ou résolus dans les N derniers jours
   * @param minActive un projet est actif s'il a au moins autant de tickets créés ou résolus dans la
   *     fenêtre
   * @param history lire aussi l'historique des projets actifs
   */
  void run(
      List<String> projects, int days, int minActive, boolean history, @Nullable String jqlOverride)
      throws Stop, IOException {
    FieldSelection fields = FieldSelection.forProcess(jira.fields());
    fields.describe().forEach(err::println);
    String query = jqlOverride != null ? jqlOverride : IssuePages.activityJql(projects, days);
    err.println("JQL : " + query);
    Tally tally = new Tally(fields, now.minus(days, ChronoUnit.DAYS));
    try (TicketFiles files = new TicketFiles(output, fields, Map.of(), false)) {
      new IssuePages(jira, err, (jql, at) -> jira.searchProcess(jql, at, fields.searchFields()))
          .each(
              query,
              issue -> {
                files.write(issue);
                tally.accept(issue);
              });
      err.println(files.summary());
    }
    List<String> active = tally.active(minActive);
    err.println(
        Text.format(
            "%d projet(s) actif(s) sur %d (au moins %d tickets créés ou résolus en %d jours) : %s",
            active.size(), tally.projects(), minActive, days, String.join(", ", active)));
    BoardsCsv.write(jira, active, tally.sprints, output, err);
    VersionsCsv.write(jira, active, output, err);
    writeSprints(tally.sprints);
    if (history && !active.isEmpty()) writeHistory(active, days);
    err.println(jira.calls() + " requêtes GET.");
  }

  private void writeSprints(SprintCatalog sprints) throws IOException {
    try (CountedCsv csv =
        new CountedCsv(
            output.dir().resolve("jira-sprints.csv"), output.comma(), SprintCatalog.HEADER)) {
      sprints.rows(output.zone()).forEach(csv::row);
      err.println(csv.path() + " : " + csv.rows() + " sprints");
    }
  }

  /** Les changements de statut des tickets résolus dans la fenêtre ou en cours, projets actifs. */
  private void writeHistory(List<String> active, int days) throws Stop, IOException {
    Map<String, String> categories = jira.statusCategories();
    String query = IssuePages.historyJql(active, days);
    err.println("JQL (historique) : " + query);
    try (CountedCsv csv =
        new CountedCsv(
            output.dir().resolve("jira-transitions.csv"),
            output.comma(),
            TicketFiles.TRANSITIONS_HEADER)) {
      new IssuePages(jira, err, jira::searchHistory).each(query, transitions(csv, categories));
      err.println(csv.path() + " : " + csv.rows() + " changements de statut");
    }
  }

  private IssuePages.Sink transitions(CountedCsv csv, Map<String, String> categories) {
    return issue -> {
      String key = issue.path("key").asText();
      for (StatusTimeline.Transition x :
          StatusTimeline.of(issue.path("changelog"), categories).transitions()) {
        csv.row(List.of(key, Times.format(x.at(), output.zone()), x.from(), x.to(), x.category()));
      }
    };
  }

  /** Ce que chaque ticket de la recherche apprend : son projet compte-t-il, quels sprints. */
  private static final class Tally {
    private final FieldSelection fields;
    private final Instant since;
    private final Map<String, Integer> touched = new TreeMap<>();
    final SprintCatalog sprints = new SprintCatalog();

    Tally(FieldSelection fields, Instant since) {
      this.fields = fields;
      this.since = since;
    }

    void accept(JsonNode issue) {
      JsonNode f = issue.path("fields");
      String project = f.path("project").path("key").asText();
      Instant created = JiraApi.instant(f.path("created"));
      Instant resolved = JiraApi.instant(f.path("resolutiondate"));
      boolean recent =
          (created != null && !created.isBefore(since))
              || (resolved != null && !resolved.isBefore(since));
      touched.merge(project, recent ? 1 : 0, Integer::sum);
      for (SprintValue s : fields.sprints(f)) sprints.seen(project, s);
    }

    int projects() {
      return touched.size();
    }

    List<String> active(int minActive) {
      return touched.entrySet().stream()
          .filter(e -> e.getValue() >= minActive)
          .map(Map.Entry::getKey)
          .collect(Collectors.toList());
    }
  }
}
