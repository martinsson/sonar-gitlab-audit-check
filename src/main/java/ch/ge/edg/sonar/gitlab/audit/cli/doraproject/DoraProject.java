package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.runtime.Host;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Callable;
import java.util.function.Function;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Command;
import picocli.CommandLine.ITypeConverter;
import picocli.CommandLine.Mixin;
import picocli.CommandLine.Option;

/**
 * Les mesures DORA d'un projet, maintenant : à partir du projet GitLab, et s'ils sont donnés, du
 * projet Jira de ses incidents et des pipelines GoCD qui le mettent en production. Écrit les
 * données lues, une page HTML qui les montre, et un script SQL qui les importe dans Middleware HQ.
 * GET seulement. La démarche est décrite dans dora/README.md.
 */
@Command(
    name = "DoraProject",
    mixinStandardHelpOptions = true,
    sortOptions = false,
    description = {
      "Mesures DORA d'un projet GitLab, avec ses déploiements GoCD et ses incidents Jira.",
      "Écrit dora-donnees.json, dora.html et middleware-import.sql dans --out-dir."
    })
public class DoraProject implements Callable<Integer> {

  /** Les tags de version par défaut : v suivi d'une date, vYYYYMMDD…. */
  static final String DEFAULT_TAG_PATTERN = "^v\\d{8}";

  @Option(
      names = "--gitlab-project",
      description = "Chemin (groupe/projet), URL ou id du projet GitLab")
  @Nullable String project;

  @Option(
      names = "--gocd-pipeline",
      split = ",",
      description = "Pipeline(s) GoCD dont un run réussi est une mise en production")
  List<String> pipelines = new ArrayList<>();

  @Option(
      names = "--jira",
      split = ",",
      description = "Projet(s) Jira dont certains tickets sont des incidents de production")
  List<String> jiraProjects = new ArrayList<>();

  @Option(
      names = "--incident-types",
      split = ",",
      defaultValue = "Incident,Bug",
      description = "Types de ticket comptés comme incidents (défaut : ${DEFAULT-VALUE})")
  List<String> incidentTypes = new ArrayList<>();

  @Option(
      names = "--incident-jql",
      description = "Remplace la recherche des incidents : tous ses tickets en sont")
  @Nullable String incidentJql;

  @Option(names = "--days", defaultValue = "90", description = "Période lue (défaut : 90 jours)")
  int days;

  @Option(
      names = "--max-mrs",
      defaultValue = "500",
      description = "Merge requests (ou merges) lues au plus, les plus récentes")
  int maxMrs;

  @Option(
      names = "--max-upstream",
      defaultValue = "30",
      description = "Runs GoCD amont lus au plus pour un seul déploiement")
  int maxUpstream;

  @Option(
      names = "--deploy-mapping",
      defaultValue = "auto",
      converter = MappingConverter.class,
      description = {
        "Ce qu'est un déploiement et ce qu'il livre : materials (un run GoCD, ce qu'il a",
        "embarqué ; sans GoCD, chaque fusion), reachable (un run GoCD réussi, les MR fusionnées",
        "avant lui ; sans GoCD, chaque fusion), merges (comme reachable, avec les commits de",
        "fusion de main au lieu des MR, quand elles se font hors de GitLab), tags (un tag de",
        "version de main, ce qu'il apporte depuis le précédent), auto (défaut : avec GoCD,",
        "materials, ou reachable si aucun run ne porte de commit du projet ; sans GoCD, tags s'il",
        "y a des tags de version sur la période, sinon chaque fusion)"
      })
  Extraction.Mapping deployMapping = Extraction.Mapping.AUTO;

  @Option(
      names = "--release-tag-pattern",
      defaultValue = DEFAULT_TAG_PATTERN,
      description = "Expression des tags de version, cherchée dans leur nom (défaut : ^v\\d{8})")
  String releaseTagPattern = DEFAULT_TAG_PATTERN;

  @Option(
      names = "--out-dir",
      description = "Dossier de sortie (défaut : extraction/<projet>/dora)")
  @Nullable Path outDir;

  @Option(
      names = "--site-root",
      description =
          "Chemin relatif de dora.html à la racine du site des pages (viz/), « ../../ » : le"
              + " bandeau mène alors à la vue d'ensemble et à la fiche du projet")
  @Nullable String siteRoot;

  @Option(
      names = "--from",
      description = "Refait la page et l'import depuis un dora-donnees.json, sans rien extraire")
  @Nullable Path from;

  /** auto, materials, reachable, merges ou tags, sans égard à la casse. */
  static final class MappingConverter implements ITypeConverter<Extraction.Mapping> {
    @Override
    public Extraction.Mapping convert(String value) {
      return Extraction.Mapping.valueOf(value.trim().toUpperCase(Locale.ROOT));
    }
  }

  @Mixin Connections connections = new Connections();

  private final Host host;

  private final Function<Snapshot, LeadTime> leadTimes;

  /** La période finit à l'heure de l'horloge de {@code host} ; la page écrit dans son fuseau. */
  DoraProject(Host host) {
    this(host, LeadTimes::of);
  }

  /** Avec un autre calcul du délai de mise en production. */
  DoraProject(Host host, Function<Snapshot, LeadTime> leadTimes) {
    this.host = host;
    this.leadTimes = leadTimes;
  }

  public static void main(String[] args) {
    Host host = Host.system();
    System.exit(host.commandLine(new DoraProject(host)).execute(args));
  }

  @Override
  public Integer call() throws IOException, GeneralSecurityException {
    Console console = host.console("auto");
    PrintStream err = console.err();
    try {
      Path source = from;
      Snapshot snapshot = source != null ? SnapshotFile.read(source) : extract(console);
      Path dir = outDir != null ? outDir : defaultDir(snapshot, source);
      new Outputs(leadTimes, host.clock().getZone(), siteRoot)
          .write(snapshot, host.workDir().resolve(dir), console.out());
      return 0;
    } catch (Stop e) {
      err.println("Arrêt : " + e.getMessage());
      return 2;
    }
  }

  private Snapshot extract(Console console) throws Stop, IOException, GeneralSecurityException {
    String ref = project;
    if (ref == null || ref.isBlank()) throw new Stop("donner --gitlab-project, ou --from");
    Extraction.Request request =
        new Extraction.Request(
            ref, pipelines, jiraProjects, incidentTypes, incidentJql, days, maxMrs, maxUpstream);
    Extraction.DeployRule rule = Extraction.DeployRule.of(deployMapping, releaseTagPattern);
    return new Extraction(request, rule, connections, console, host.sleeper())
        .run(host.clock().instant());
  }

  /** À côté du fichier relu, ou extraction/<dernier segment du chemin>/dora. */
  private static Path defaultDir(Snapshot s, @Nullable Path source) {
    if (source != null) {
      Path parent = source.toAbsolutePath().getParent();
      return parent != null ? parent : Path.of(".");
    }
    String path = s.project().path();
    return Path.of("extraction", path.substring(path.lastIndexOf('/') + 1), "dora");
  }
}
