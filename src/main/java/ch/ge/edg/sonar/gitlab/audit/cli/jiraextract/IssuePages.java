package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.text.Text;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.io.PrintStream;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Tous les tickets d'une requête JQL, page après page, chacun avec son historique complet : la
 * recherche peut tronquer un historique, le ticket est alors relu seul.
 */
final class IssuePages {

  /** Ce qu'on fait de chaque ticket. */
  @FunctionalInterface
  interface Sink {
    void accept(JsonNode issue) throws IOException;
  }

  /** Une page de recherche : ce qu'on lit de chaque ticket est le choix de l'appelant. */
  @FunctionalInterface
  interface Search {
    JsonNode page(String jql, int startAt) throws Stop;
  }

  private final JiraSource jira;
  private final PrintStream err;
  private final Search search;

  public IssuePages(JiraSource jira, PrintStream err) {
    this(jira, err, false);
  }

  /**
   * @param light cinq champs et pas d'historique, par pages de mille
   */
  public IssuePages(JiraSource jira, PrintStream err, boolean light) {
    this(jira, err, light ? jira::searchLight : jira::search);
  }

  public IssuePages(JiraSource jira, PrintStream err, Search search) {
    this.jira = jira;
    this.err = err;
    this.search = search;
  }

  /**
   * La requête de l'extraction légère : les tickets créés ou résolus dans les N derniers jours, et
   * ceux qui sont en cours maintenant. Jamais « updated » : un commentaire tardif le déplacerait.
   * Sans projet, tous les projets.
   */
  public static String activityJql(List<String> projects, int days) {
    String scope = projects.isEmpty() ? "" : projectClause(projects) + " AND ";
    return scope
        + "(created >= -"
        + days
        + "d OR resolved >= -"
        + days
        + "d OR statusCategory = \"In Progress\") ORDER BY key ASC";
  }

  /**
   * La requête de l'historique : les tickets des projets donnés résolus dans les N derniers jours,
   * ou en cours maintenant. Jamais « updated ».
   */
  public static String historyJql(List<String> projects, int days) {
    return projectClause(projects)
        + " AND (resolved >= -"
        + days
        + "d OR statusCategory = \"In Progress\") ORDER BY key ASC";
  }

  private static String projectClause(List<String> projects) {
    String keys = projects.stream().map(p -> "\"" + p + "\"").collect(Collectors.joining(","));
    return "project in (" + keys + ")";
  }

  /** La requête par défaut : les tickets des projets mis à jour dans les N derniers jours. */
  public static String defaultJql(List<String> projects, int days) {
    return projectClause(projects) + " AND updated >= -" + days + "d ORDER BY key ASC";
  }

  public void each(String jql, Sink sink) throws Stop, IOException {
    int startAt = 0;
    int total = -1;
    while (total < 0 || startAt < total) {
      JsonNode page = search.page(jql, startAt);
      total = page.path("total").asInt();
      JsonNode issues = page.path("issues");
      if (issues.isEmpty()) break;
      for (JsonNode issue : issues) sink.accept(complete(issue));
      startAt += issues.size();
      err.print(Text.format("  %d / %d tickets%n", startAt, total));
    }
  }

  /** Le ticket tel quel si son historique est entier, relu seul sinon. */
  JsonNode complete(JsonNode issue) throws Stop {
    JsonNode changelog = issue.path("changelog");
    if (changelog.path("total").asInt(0) <= changelog.path("histories").size()) return issue;
    return jira.issue(issue.path("key").asText());
  }
}
