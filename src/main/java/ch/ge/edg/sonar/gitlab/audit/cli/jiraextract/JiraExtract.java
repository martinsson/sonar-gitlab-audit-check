package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import ch.ge.edg.sonar.gitlab.audit.cli.shared.CommaOption;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Env;
import ch.ge.edg.sonar.gitlab.audit.runtime.FromEnv;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Command;
import picocli.CommandLine.Mixin;
import picocli.CommandLine.Option;

/**
 * Extraction d'un ou plusieurs projets Jira (Server / Data Center, PAT) : tous les tickets touchés
 * sur la période, leur historique de statuts, et les versions du projet. GET seulement. La démarche
 * est décrite dans dora/README.md.
 */
@Command(
    name = "JiraExtract",
    mixinStandardHelpOptions = true,
    description = {
      "Extrait les tickets d'un projet Jira, leurs changements de statut et les versions du projet.",
      "Écrit jira-tickets.csv, jira-transitions.csv, jira-versions.csv et, sauf --no-raw,"
          + " jira-tickets.jsonl."
    })
public class JiraExtract implements Callable<Integer> {

  @Option(
      names = "--project",
      split = ",",
      description = "Clé(s) du projet Jira, par exemple ABC. Facultatif avec --activity : tous")
  List<String> projects = new ArrayList<>();

  @Option(
      names = "--days",
      description =
          "Tickets mis à jour dans les N derniers jours (365 par défaut) ; avec --activity,"
              + " créés ou résolus dans les N derniers jours (90 par défaut)")
  @Nullable Integer days;

  @Option(
      names = "--activity",
      description =
          "Extraction légère, sans historique : les tickets créés ou résolus sur la période et ceux"
              + " en cours maintenant, cinq champs, mille par page. De quoi repérer les projets"
              + " actifs et compter les tickets par type ; jira-tickets.csv sans délais de cycle,"
              + " sans jira-transitions.csv ni jira-versions.csv")
  boolean activity;

  @Option(
      names = "--process",
      description =
          "Comme --activity (tous les projets, une recherche, jamais « updated »), avec en plus les"
              + " champs du processus : sprints, points d'estimation, versions corrigées, épopée."
              + " Pour les seuls projets actifs : type de tableau et sprints (API agile), versions."
              + " Écrit jira-tickets.csv (colonnes points, nb_sprints, sprint_ids en plus),"
              + " jira-projets.csv, jira-sprints.csv, jira-versions.csv")
  boolean process;

  @Option(
      names = "--history",
      description =
          "Avec --process : lit aussi l'historique (changelog) des tickets résolus sur la période ou"
              + " en cours, des projets actifs seulement, et écrit jira-transitions.csv")
  boolean history;

  @Option(
      names = "--min-active",
      defaultValue = "5",
      description =
          "Avec --process : un projet est actif s'il a au moins N tickets créés ou résolus sur la"
              + " période (5 par défaut)")
  int minActive = 5;

  @Option(
      names = "--jql",
      description = "Remplace la requête par défaut (project in (…) AND updated >= -Nd)")
  @Nullable String jql;

  @Option(
      names = "--field",
      split = ",",
      description =
          "Champs en plus dans le CSV, par id (customfield_10010) ou par nom. Les champs dont le"
              + " nom évoque la plateforme ou la gravité y sont déjà")
  List<String> extraFields = new ArrayList<>();

  @Option(names = "--out-dir", defaultValue = "extraction/jira", description = "Dossier de sortie")
  Path outDir = Path.of("extraction/jira");

  @Option(names = "--no-raw", description = "N'écrit pas les tickets bruts (jsonl)")
  boolean noRaw;

  @Mixin CommaOption comma = new CommaOption();

  @FromEnv(Env.JIRA_URL)
  @Option(names = "--url", description = "env JIRA_URL ou instances.env")
  @Nullable String url;

  @FromEnv(Env.JIRA_TOKEN)
  @Option(names = "--token", description = "env JIRA_TOKEN")
  @Nullable String token;

  @Option(names = "--insecure", description = "Accepte un certificat auto-signé")
  boolean insecure;

  private final Host host;

  /** Les dates s'écrivent dans le fuseau de l'horloge de {@code host} : celui du poste. */
  JiraExtract(Host host) {
    this.host = host;
  }

  private static final int DEFAULT_DAYS = 365;
  private static final int ACTIVITY_DAYS = 90;

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new JiraExtract(host)).execute(args));
  }

  @Override
  public Integer call() {
    PrintStream err = host.err();
    try {
      extract(err);
      return 0;
    } catch (Stop | IOException e) {
      err.println("Arrêt : " + e.getMessage());
      return 2;
    }
  }

  private void extract(PrintStream err) throws Stop, IOException {
    if (projects.isEmpty() && jql == null && !activity && !process) {
      throw new Stop("--project est requis, sauf avec --activity, --process ou --jql");
    }
    if (history && !process) throw new Stop("--history demande --process");
    JiraSource jira = JiraSource.connect(url, token, insecure, host.sleeper());
    if (process) extractProcess(jira, err);
    else if (activity) extractActivity(jira, err);
    else extractFull(jira, err);
  }

  /** Le processus : voir {@link ProcessExtract}. */
  private void extractProcess(JiraSource jira, PrintStream err) throws Stop, IOException {
    Files.createDirectories(outDir);
    Output output = new Output(outDir, !noRaw, comma.enabled(), host.clock().getZone());
    new ProcessExtract(jira, err, output, host.clock().instant())
        .run(projects, days != null ? days : ACTIVITY_DAYS, minActive, history, jql);
  }

  /** Tous les champs et l'historique des tickets de chaque projet, versions comprises. */
  private void extractFull(JiraSource jira, PrintStream err) throws Stop, IOException {
    int window = days != null ? days : DEFAULT_DAYS;
    FieldSelection fields = FieldSelection.of(jira.fields(), extraFields, err);
    Map<String, String> categories = jira.statusCategories();
    fields.announce(err);
    String query = jql != null ? jql : IssuePages.defaultJql(projects, window);
    err.println("JQL : " + query);
    Files.createDirectories(outDir);
    Output output = new Output(outDir, !noRaw, comma.enabled(), host.clock().getZone());
    try (TicketFiles files = new TicketFiles(output, fields, categories, true)) {
      new IssuePages(jira, err).each(query, files::write);
      err.println(files.summary());
    }
    VersionsCsv.write(jira, projects, output, err);
    err.println(jira.calls() + " requêtes GET.");
  }

  /** Une recherche, sans historique ni champ en plus : jira-tickets.csv et rien d'autre. */
  private void extractActivity(JiraSource jira, PrintStream err) throws Stop, IOException {
    String query =
        jql != null ? jql : IssuePages.activityJql(projects, days != null ? days : ACTIVITY_DAYS);
    err.println("JQL : " + query);
    Files.createDirectories(outDir);
    Output output = new Output(outDir, !noRaw, comma.enabled(), host.clock().getZone());
    try (TicketFiles files = new TicketFiles(output, FieldSelection.none(), Map.of(), false)) {
      new IssuePages(jira, err, true).each(query, files::write);
      err.println(files.summary());
    }
    err.println(jira.calls() + " requêtes GET.");
  }
}
