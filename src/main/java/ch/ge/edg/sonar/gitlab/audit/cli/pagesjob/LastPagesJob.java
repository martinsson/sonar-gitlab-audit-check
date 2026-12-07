package ch.ge.edg.sonar.gitlab.audit.cli.pagesjob;

import ch.ge.edg.sonar.gitlab.audit.cli.shared.GitlabConnectionOptions;
import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.gitlab.GitlabWarnings;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.Callable;
import picocli.CommandLine.Command;
import picocli.CommandLine.Mixin;
import picocli.CommandLine.Option;

/**
 * Le numéro du dernier job {@code pages} réussi d'une branche : son artefact est la copie du site
 * que Pages sert, et ci/restore-pages.sh la remet avant qu'une course y ajoute les siennes.
 *
 * <p>L'endpoint « artefact d'un job d'une branche » de GitLab ne regarde que le dernier pipeline
 * réussi : un pipeline de contrôle plus récent, sans job {@code pages}, le fait répondre 404. La
 * liste des jobs va du plus récent au plus ancien, tous pipelines confondus.
 */
@Command(
    name = "LastPagesJob",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description = "Écrit le numéro du dernier job réussi qui a publié le site.",
    footer = "Code de sortie 3 : aucun job réussi, il n'y a pas de site à reprendre.")
public class LastPagesJob implements Callable<Integer> {

  static final int NONE = 3;

  /** 50 000 jobs : au-delà, on ne conclut pas qu'il n'y en a aucun. */
  private static final int MAX_PAGES = 500;

  @Option(names = "--project", required = true, description = "chemin du dépôt qui publie le site")
  String project = "";

  @Option(names = "--branch", required = true, description = "branche dont le job a publié")
  String branch = "";

  @Option(names = "--job", defaultValue = "pages", description = "nom du job (défaut : pages)")
  String job = "pages";

  @Mixin GitlabConnectionOptions gitlab = new GitlabConnectionOptions();

  private final Host host;

  LastPagesJob(Host host) {
    this.host = host;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new LastPagesJob(host)).execute(args));
  }

  @Override
  public Integer call() throws IOException {
    Console console = host.console("auto");
    Optional<Gitlab.Connection> connection = gitlab.connection();
    if (connection.isEmpty()) {
      console.err().println("URL et jeton GitLab requis (--url, --token).");
      return 2;
    }
    Gitlab client = new Gitlab(connection.get(), GitlabWarnings.onError(console), host.sleeper());
    String jobs = "projects/" + URLEncoder.encode(project, StandardCharsets.UTF_8) + "/jobs";
    for (int page = 1; page <= MAX_PAGES; page++) {
      RestResponse r =
          client.get(
              jobs, Map.of("scope", "success", "per_page", "100", "page", String.valueOf(page)));
      JsonNode list = r.tree();
      if (!r.ok() || !list.isArray()) {
        console
            .err()
            .println(
                "Jobs de "
                    + project
                    + " illisibles ("
                    + r.statusLine()
                    + ") : le jeton doit voir ce dépôt (portée read_api).");
        return 1;
      }
      if (list.isEmpty()) return NONE;
      for (JsonNode j : list) {
        if (job.equals(j.path("name").asText()) && branch.equals(j.path("ref").asText())) {
          console.out().println(j.path("id").asLong());
          return 0;
        }
      }
    }
    console
        .err()
        .println("Aucun job " + job + " dans les jobs les plus récents : recherche arrêtée.");
    return 1;
  }
}
