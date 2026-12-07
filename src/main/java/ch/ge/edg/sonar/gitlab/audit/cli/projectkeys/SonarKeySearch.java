package ch.ge.edg.sonar.gitlab.audit.cli.projectkeys;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.Crossing;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarToGitlabColumns;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.gitlab.RepoPath;
import ch.ge.edg.sonar.gitlab.audit.matching.Confidence;
import ch.ge.edg.sonar.gitlab.audit.matching.Known;
import ch.ge.edg.sonar.gitlab.audit.matching.Spec;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import ch.ge.edg.sonar.gitlab.audit.rest.Stop;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.CiFacts;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.KeyReader;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.Repo;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * La clé Sonar d'un projet GitLab que l'appariement ne donne pas : d'abord dans les fichiers de
 * l'inventaire global, sinon lue dans le dépôt. Seule une paire sûre est rendue.
 */
final class SonarKeySearch {

  private static final String WIDE = "sonar-gitlab.csv";
  private static final String CROSSED = "croisement.csv";

  /** Une paire sûre, et où elle a été lue. */
  record Found(String key, String method, Confidence confidence, String where) {}

  private final Path inventory;

  /**
   * @param inventory le dossier des CSV de l'inventaire global, celui de l'appariement
   */
  SonarKeySearch(Path inventory) {
    this.inventory = inventory;
  }

  /** Dans sonar-gitlab.csv puis croisement.csv, la paire la plus sûre. */
  Optional<Found> inInventory(String path) throws IOException {
    List<Found> pairs = new ArrayList<>();
    for (Csv.Row r : rows(WIDE)) {
      if (r.str(SonarToGitlabColumns.GITLAB_PATH).equals(path)) {
        add(
            pairs,
            r.str(SonarToGitlabColumns.SONAR_KEY),
            r.str(SonarToGitlabColumns.METHOD),
            r.str(SonarToGitlabColumns.CONFIDENCE),
            WIDE);
      }
    }
    for (Csv.Row r : rows(CROSSED)) {
      if (r.str(Crossing.PROJECT).equals(path)) {
        add(
            pairs,
            r.str(Crossing.sonar(SonarInventory.KEY)),
            r.str(Crossing.METHOD),
            r.str(Crossing.CONFIDENCE),
            CROSSED);
      }
    }
    return pairs.stream().min(Comparator.comparingInt(f -> rank(f.confidence())));
  }

  /**
   * La clé lue dans le dépôt lui-même : la CI ou sonar-project.properties, sinon le pom. Quand
   * l'inventaire global liste les clés Sonar, celle qu'il connaît l'emporte, et une clé de pom
   * qu'il ne connaît pas n'est pas retenue.
   */
  Optional<Found> inGitlab(Gitlab gitlab, String project) throws Stop, IOException {
    Repo repo = repo(gitlab, project);
    KeyReader reader = new KeyReader(gitlab, List.of(repo));
    CiFacts facts = reader.read(repo, reader.rootEntries(repo));
    Set<String> known = sonarKeys();
    Found ci = found(facts.sonarKey, Spec.CI_KEY_LABEL, facts.keySource);
    Found pom = found(facts.pomKey, Spec.POM_KEY_LABEL, "pom.xml");
    if (ci != null && known.contains(ci.key())) return Optional.of(ci);
    if (pom != null && known.contains(pom.key())) return Optional.of(pom);
    if (ci != null) return Optional.of(ci);
    return known.isEmpty() ? Optional.ofNullable(pom) : Optional.empty();
  }

  private static Repo repo(Gitlab gitlab, String project) throws Stop {
    String api = "projects/" + Gitlab.enc(RepoPath.of(project));
    RestResponse r = gitlab.get(api, Map.of());
    if (!r.is(200)) {
      throw new Stop("projet GitLab « " + project + " » illisible (/api/v4/" + api + ")");
    }
    return Repo.of(r.tree());
  }

  private static @Nullable Found found(
      @Nullable String key, String method, @Nullable String where) {
    return key == null ? null : new Found(key, method, Confidence.EXACT, String.valueOf(where));
  }

  /** Toutes les clés Sonar de l'inventaire global ; vide quand il n'a pas été fait. */
  private Set<String> sonarKeys() throws IOException {
    return rows(WIDE).stream()
        .map(r -> r.str(SonarToGitlabColumns.SONAR_KEY))
        .collect(Collectors.toSet());
  }

  private List<Csv.Row> rows(String name) throws IOException {
    Path file = inventory.resolve(name);
    return Files.exists(file) ? Csv.read(file).rows() : List.of();
  }

  private static void add(
      List<Found> pairs, String key, String method, String confidence, String where) {
    Confidence c = Confidence.parse(confidence);
    if (new Known(key, method, c, "", "").sure()) pairs.add(new Found(key, method, c, where));
  }

  private static int rank(Confidence c) {
    return switch (c) {
      case MANUEL -> 0;
      case EXACT -> 1;
      default -> 2;
    };
  }
}
