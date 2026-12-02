package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.jira.JiraApi;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Sleeper;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.util.Locale;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * Les appels que fait l'extraction, et ce qu'un échec veut dire : un 401 arrête tout, où qu'il
 * arrive ; les champs, les statuts, la recherche et la relecture d'un ticket sont indispensables ;
 * les versions d'un projet ne le sont pas.
 */
final class JiraSource {

  /** Tickets par page de recherche. */
  static final int PAGE = 100;

  /** Ce que la recherche demande en plus : tous les champs, et l'historique. */
  static final String EVERYTHING = "fields=*all&expand=changelog";

  /** Tickets par page de l'extraction légère : le maximum que Jira accepte par défaut. */
  static final int LIGHT_PAGE = 1000;

  /** Ce que l'extraction légère demande : de quoi compter, sans historique. */
  static final String LIGHT = "fields=project,issuetype,status,created,resolutiondate";

  /** Ce que la relecture de l'historique demande : le statut, qui seul compte, et le changelog. */
  static final String HISTORY = "fields=status&expand=changelog";

  private static final int EXCERPT = 300;

  private final JiraApi api;

  public JiraSource(JiraApi api) {
    this.api = api;
  }

  /** Un PAT Jira Data Center, envoyé en Bearer. */
  public static JiraSource connect(
      @Nullable String url, @Nullable String token, boolean insecure, Sleeper sleeper)
      throws Stop, IOException {
    return new JiraSource(JiraApi.connect(url, token, insecure, sleeper));
  }

  public int calls() {
    return api.calls();
  }

  public JsonNode fields() throws Stop {
    return must(api.fields(), "/rest/api/2/field");
  }

  /** id de statut → catégorie (new, indeterminate, done). */
  public Map<String, String> statusCategories() throws Stop {
    return JiraApi.statusCategories(must(api.statuses(), "/rest/api/2/status"));
  }

  /** Une page de recherche ; l'erreur garde un extrait du corps, où Jira dit ce qui cloche. */
  public JsonNode search(String jql, int startAt) throws Stop {
    RestResponse r = guard(api.search(jql, startAt, PAGE, EVERYTHING));
    if (!r.ok()) {
      throw new Stop(("search : " + r.why() + " " + excerpt(r.body())).strip());
    }
    return r.tree();
  }

  /** Une page de l'extraction légère : cinq champs, sans historique, mille tickets. */
  public JsonNode searchLight(String jql, int startAt) throws Stop {
    RestResponse r = guard(api.search(jql, startAt, LIGHT_PAGE, LIGHT));
    if (!r.ok()) {
      throw new Stop(("search : " + r.why() + " " + excerpt(r.body())).strip());
    }
    return r.tree();
  }

  /** Une page de l'extraction de processus : les champs de {@code fields}, sans historique. */
  public JsonNode searchProcess(String jql, int startAt, String fields) throws Stop {
    return page(api.search(jql, startAt, LIGHT_PAGE, "fields=" + JiraApi.enc(fields)));
  }

  /** Une page de l'historique : le statut et le changelog seuls, cent tickets. */
  public JsonNode searchHistory(String jql, int startAt) throws Stop {
    return page(api.search(jql, startAt, PAGE, HISTORY));
  }

  private JsonNode page(RestResponse response) throws Stop {
    RestResponse r = guard(response);
    if (!r.ok()) {
      throw new Stop(("search : " + r.why() + " " + excerpt(r.body())).strip());
    }
    return r.tree();
  }

  /** Les tableaux d'un projet ; un échec se rapporte, il n'arrête pas. */
  public RestResponse boards(String project) throws Stop {
    return guard(api.boards(project));
  }

  /** Une page de sprints d'un tableau ; un échec se rapporte, il n'arrête pas. */
  public RestResponse boardSprints(long boardId, int startAt) throws Stop {
    return guard(api.boardSprints(boardId, startAt));
  }

  /** Un ticket seul, avec tous ses champs et son historique complet. */
  public JsonNode issue(String key) throws Stop {
    return must(api.issue(key, "expand=changelog&fields=*all"), "/rest/api/2/issue/" + key);
  }

  /** Les versions d'un projet ; un échec se rapporte, il n'arrête pas. */
  public RestResponse versions(String project) throws Stop {
    return guard(api.versions(project.toUpperCase(Locale.ROOT)));
  }

  static String excerpt(String body) {
    String flat = body.replaceAll("\\s+", " ");
    return flat.substring(0, Math.min(EXCERPT, flat.length()));
  }

  private JsonNode must(RestResponse r, String path) throws Stop {
    if (!guard(r).ok()) throw new Stop(path + " : " + r.why());
    return r.tree();
  }

  private RestResponse guard(RestResponse r) throws Stop {
    return api.unlessRefused(r);
  }
}
