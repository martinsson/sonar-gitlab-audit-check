package ch.ge.edg.sonar.gitlab.audit.cli.cross;

import ch.ge.edg.sonar.gitlab.audit.cli.cross.SonarToGitlab.Pair;
import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabInventory;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import ch.ge.edg.sonar.gitlab.audit.matching.Confidence;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.jspecify.annotations.Nullable;

/**
 * Ce que le croisement ne sait pas montrer : les deux listes de ce qui ne se retrouve pas.
 *
 * <p>D'un côté, les dépôts GitLab qui travaillent et qu'aucun projet Sonar ne désigne sûrement ; de
 * l'autre, les projets Sonar qu'aucun dépôt GitLab ne porte. Les deux listes partent de
 * l'inventaire complet et de la passe Sonar × tout GitLab : un dépôt hors de la sélection y est
 * cherché comme les autres, mais sa CI et son pom n'ont pas été lus, et la raison le dit.
 *
 * <p>Ce n'est ni la vue « non appariés » de {@code Vues} ni le constat de la console : ceux-là
 * restent, avec leur périmètre propre (la sélection, 1 ou 20 commits). Ici le périmètre est tout
 * l'inventaire, à partir de {@value #MIN_COMMITS} commits humains.
 */
final class Introuvables {

  /** Un dépôt est « actif » à partir de ce nombre de commits humains sur la fenêtre. */
  static final int MIN_COMMITS = 5;

  static final String STATE_MISSING = "introuvable";
  static final String STATE_SUGGESTED = "suggestion à confirmer";
  static final String STATE_SET_ASIDE = "dépôt exclu";

  static final String WHY_SUGGESTED =
      "paire non sûre : à confirmer ou rejeter dans appariement.csv";
  static final String WHY_KEY_READ =
      "clé Sonar lue dans la CI ou le pom, aucun projet Sonar ne la porte";
  static final String WHY_CI_SONAR = "la CI mentionne Sonar, clé non lue";
  static final String WHY_NAME_HINT = "ressemblance de nom, à confirmer";
  static final String WHY_SELECTED = "dans la sélection, aucune trace de Sonar";
  static final String WHY_UNREAD =
      "hors sélection : CI et pom non lus, aucune trace de Sonar par les noms";

  /** Un dépôt GitLab actif, et ce qu'on sait de son absence de Sonar. */
  record GitlabRow(
      Csv.Row repo, Csv.@Nullable Row crossed, String candidate, String reason, String key) {

    boolean selected() {
      return repo.flag(GitlabInventory.SELECTED);
    }
  }

  /** Un projet Sonar sans dépôt sûr, son état et sa raison. */
  record SonarRow(Pair pair, String state, String reason) {}

  record Lists(List<GitlabRow> gitlab, List<SonarRow> sonar) {}

  private Introuvables() {}

  static Lists compute(Csv.Table inventory, List<CrossPair> crossing, SonarToGitlab.Result wide) {
    return new Lists(gitlab(inventory, crossing, wide), sonar(wide));
  }

  // ----------------------------------------------------------------------
  // GitLab actifs, sans Sonar
  // ----------------------------------------------------------------------

  private static List<GitlabRow> gitlab(
      Csv.Table inventory, List<CrossPair> crossing, SonarToGitlab.Result wide) {
    Set<String> matched = new HashSet<>(wide.joinedPaths());
    Map<String, CrossPair> crossed = new HashMap<>();
    for (CrossPair p : crossing) {
      String path = p.gl().str(GitlabPractices.PATH);
      if (p.joined()) matched.add(path);
      else crossed.put(path, p);
    }
    Map<String, String> wideHints = new HashMap<>();
    for (Pair p : wide.pairs()) {
      if (p.gitlab() != null && p.confidence() == Confidence.SUGGESTION) {
        wideHints.putIfAbsent(p.path(), p.key());
      }
    }

    List<GitlabRow> out = new ArrayList<>();
    for (Csv.Row repo : inventory.rows()) {
      String path = repo.str(GitlabInventory.PATH);
      if (!active(repo) || matched.contains(path)) continue;
      CrossPair c = crossed.get(path);
      String hint = hint(c, wideHints.get(path));
      Csv.Row read = c == null ? null : c.gl();
      out.add(new GitlabRow(repo, read, hint, reason(read, hint), key(read)));
    }
    out.sort(
        Comparator.comparingDouble((GitlabRow r) -> commits(r.repo()))
            .reversed()
            .thenComparing(r -> r.repo().str(GitlabInventory.PATH)));
    return out;
  }

  /** Assez de commits humains, et pas laissé de côté exprès par la liste d'exclusion. */
  private static boolean active(Csv.Row repo) {
    return commits(repo) >= MIN_COMMITS
        && !GitlabInventory.EXCLUSION_LIST.equals(repo.str(GitlabInventory.EXCLUDED));
  }

  private static double commits(Csv.Row repo) {
    Double d = repo.num(GitlabPractices.COMMITS_WINDOW);
    return d == null ? 0 : d;
  }

  private static String hint(@Nullable CrossPair crossed, @Nullable String wideHint) {
    if (crossed != null
        && crossed.sq() != null
        && crossed.m().confidence() == Confidence.SUGGESTION) {
      return crossed.sqStr(SonarInventory.KEY);
    }
    return wideHint == null ? "" : wideHint;
  }

  /** La clé que la CI ou le pom déclare, vide si elle n'a pas été lue. */
  private static String key(Csv.@Nullable Row read) {
    if (read == null) return "";
    String ci = read.str(GitlabPractices.SONAR_KEY);
    return ci.isEmpty() ? read.str(GitlabPractices.POM_KEY) : ci;
  }

  private static String reason(Csv.@Nullable Row read, String hint) {
    if (read == null) return hint.isEmpty() ? WHY_UNREAD : WHY_NAME_HINT;
    if (!key(read).isEmpty()) return WHY_KEY_READ;
    if (read.flag("ci_sonar")) return WHY_CI_SONAR;
    return hint.isEmpty() ? WHY_SELECTED : WHY_NAME_HINT;
  }

  // ----------------------------------------------------------------------
  // Sonar sans dépôt GitLab
  // ----------------------------------------------------------------------

  private static List<SonarRow> sonar(SonarToGitlab.Result wide) {
    List<SonarRow> out = new ArrayList<>();
    for (Pair p : wide.pairs()) {
      Csv.Row g = p.gitlab();
      if (p.joined()) {
        String set = g == null ? "" : g.str(GitlabInventory.EXCLUDED);
        if (GitlabInventory.SET_ASIDE_AT_INVENTORY.contains(set)) {
          out.add(new SonarRow(p, STATE_SET_ASIDE, set));
        }
      } else if (g != null) {
        out.add(new SonarRow(p, STATE_SUGGESTED, WHY_SUGGESTED));
      } else {
        out.add(new SonarRow(p, STATE_MISSING, p.reason()));
      }
    }
    // Les analyses les plus récentes d'abord : un projet qu'on analyse encore est celui dont
    // l'absence de dépôt compte. Sans date, en dernier.
    out.sort(
        Comparator.comparing(
                (SonarRow r) -> r.pair().sonar().str(SonarInventory.ANALYSIS_DATE),
                Comparator.reverseOrder())
            .thenComparing(SonarRow::state)
            .thenComparing(r -> r.pair().key()));
    return out;
  }
}
