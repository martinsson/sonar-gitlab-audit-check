package ch.ge.edg.sonar.gitlab.audit.cli.activity.inventory;

import static ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab.enc;
import static ch.ge.edg.sonar.gitlab.audit.rest.Query.params;
import static ch.ge.edg.sonar.gitlab.audit.text.Text.isBlank;

import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.AuditedProject;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Fate;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Funnel;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.GitlabProject;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabInventory;
import ch.ge.edg.sonar.gitlab.audit.exclusions.Exclusions;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/** Étape 0 : inventaire et exclusions dures. */
public final class Inventory {

  private final Gitlab gitlab;
  private final Funnel funnel;
  private final ScopeOptions scope;

  public Inventory(Gitlab gitlab, Funnel funnel, ScopeOptions scope) {
    this.gitlab = gitlab;
    this.funnel = funnel;
    this.scope = scope;
  }

  /**
   * Ce que l'inventaire a trouvé : tout le périmètre, exclus compris — ils portent leur motif
   * jusque dans le CSV.
   *
   * @param ignored les chemins de --projects-file que GitLab n'a pas rendus
   * @param exclusions la liste d'exclusion appliquée, vide sans liste
   * @param forbidden les réponses 403 reçues : le jeton ne voit pas tout le parc
   */
  public record Census(
      List<AuditedProject> all, List<Ignored> ignored, Exclusions exclusions, int forbidden) {}

  /** Un chemin de --projects-file auquel GitLab a répondu autre chose que 200. */
  public record Ignored(String path, String status) {}

  /**
   * Le périmètre, chaque projet exclu d'office portant son motif.
   *
   * @param exclusionsFile la liste d'exclusion, ou null sans liste
   */
  public Census run(@Nullable Path exclusionsFile) throws IOException {
    List<Ignored> ignored = new ArrayList<>();
    List<JsonNode> found = fetch(ignored);
    // Les exclusions sont comptées, jamais escamotées. Un parc où 30 % des
    // dépôts sont des miroirs n'est pas le même parc que 30 % d'archivés,
    // et un total sans dénominateur se lit comme complet alors qu'il ne l'est pas.
    Exclusions exclusions = Exclusions.load(exclusionsFile);
    List<AuditedProject> all =
        found.stream()
            .map(GitlabProject::of)
            .map(p -> AuditedProject.entering(p).with(fate(p, exclusions)))
            .toList();
    return new Census(all, ignored, exclusions, gitlab.forbidden());
  }

  private Fate fate(GitlabProject p, Exclusions exclusions) {
    String reason = exclusionReason(p, exclusions);
    return reason == null ? new Fate.InPlay() : new Fate.Excluded(Fate.Stage.INVENTORY, reason);
  }

  private List<JsonNode> fetch(List<Ignored> ignored) throws IOException {
    String archived = scope.includeArchived ? null : "false";
    String only = scope.only;
    if (only != null) return fromPaths(List.of(only), ignored);
    Path file = scope.projectsFile;
    if (file != null) return fromFile(file, ignored);
    return gitlab.paged(
        "projects",
        params("statistics", "true", "archived", archived, "order_by", "id", "sort", "asc"));
  }

  private List<JsonNode> fromFile(Path file, List<Ignored> ignored) throws IOException {
    List<String> paths =
        Files.readAllLines(file, StandardCharsets.UTF_8).stream()
            .map(String::trim)
            .filter(l -> !l.isEmpty() && !l.startsWith("#"))
            .toList();
    return fromPaths(paths, ignored);
  }

  private List<JsonNode> fromPaths(List<String> paths, List<Ignored> ignored) {
    List<RestResponse> rs =
        gitlab.map(
            paths,
            funnel.concurrency(),
            path -> gitlab.get("projects/" + enc(path), Map.of("statistics", "true")));
    List<JsonNode> found = new ArrayList<>();
    for (int i = 0; i < paths.size(); i++) {
      RestResponse r = rs.get(i);
      if (r.is(200)) found.add(r.tree());
      else ignored.add(new Ignored(paths.get(i), r.statusLine()));
    }
    return found;
  }

  private @Nullable String exclusionReason(GitlabProject p, Exclusions exclusions) {
    GitlabProject.Repository repo = p.repository();
    // Un projet visé se mesure : seul ce qui n'a rien à lire l'écarte encore.
    if (scope.targeted()) return unreadable(repo);
    if (exclusions.match(p.path()) != null) return GitlabInventory.EXCLUSION_LIST;
    if (repo.archived() && !scope.includeArchived) return GitlabInventory.ARCHIVED;
    if (repo.empty()) return GitlabInventory.EMPTY;
    if (repo.mirror()) return GitlabInventory.MIRROR;
    if (isUndivergedFork(p)) return GitlabInventory.UNDIVERGED_FORK;
    return unreadable(repo);
  }

  private static @Nullable String unreadable(GitlabProject.Repository repo) {
    if (repo.empty()) return GitlabInventory.EMPTY;
    if (isBlank(repo.defaultBranch())) return GitlabInventory.NO_DEFAULT_BRANCH;
    return null;
  }

  /** Un fork sans activité depuis sa création n'est qu'une copie. */
  private static boolean isUndivergedFork(GitlabProject p) {
    OffsetDateTime last = p.dates().lastActivity();
    OffsetDateTime created = p.dates().created();
    return p.repository().forkedFrom() != null
        && last != null
        && created != null
        && last.isBefore(created.plusDays(1));
  }
}
