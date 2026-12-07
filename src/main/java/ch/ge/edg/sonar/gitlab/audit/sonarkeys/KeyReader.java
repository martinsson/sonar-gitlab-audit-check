package ch.ge.edg.sonar.gitlab.audit.sonarkeys;

import static ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab.enc;
import static ch.ge.edg.sonar.gitlab.audit.rest.Query.params;

import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.jspecify.annotations.Nullable;

/**
 * Ce qu'un dépôt dit de sa clé Sonar : sonar-project.properties, la CI dépliée, le pom racine. La
 * même lecture pour l'audit du parc et pour l'analyse d'un seul projet.
 */
public final class KeyReader {

  /** La route de lecture qui voit tout l'arbre d'inclusion. */
  public static final String LINT = "ci/lint";

  /** Le repli, qui ne voit que les includes qu'il sait suivre. */
  public static final String FALLBACK = "includes suivis";

  private final Gitlab gitlab;
  private final CiConfig ci;

  /**
   * @param known les dépôts déjà inventoriés : la CI d'un projet en inclut d'autres par leur chemin
   */
  public KeyReader(Gitlab gitlab, List<Repo> known) {
    this.gitlab = gitlab;
    this.ci = new CiConfig(gitlab, known);
  }

  /** Noms des entrées à la racine de la branche par défaut, en un appel. */
  public Set<String> rootEntries(Repo p) {
    Set<String> names = new TreeSet<>();
    for (JsonNode e :
        gitlab.paged("projects/" + p.id() + "/repository/tree", params("ref", p.defaultBranch()))) {
      names.add(e.path("name").asText(""));
    }
    return names;
  }

  /** Ce que les fichiers du dépôt disent de Sonar, et sous quelle clé. */
  public CiFacts read(Repo p, Set<String> root) {
    CiFacts f = new CiFacts();
    // sonar-project.properties porte la clé littérale quand il existe :
    // c'est la source la moins ambiguë, et elle coûte un appel.
    if (root.contains("sonar-project.properties")) properties(p, f);
    if (root.contains(".gitlab-ci.yml")) pipeline(p, f);
    // Sans clé explicite, le scanner Maven prend groupId:artifactId du
    // pom. C'est le cas du composant Sonar partagé quand project_key est
    // vide, et la forme des clés de l'instance (ch.ge.x.y:artefact).
    // Lu même quand la CI donne une clé : c'est une seconde méthode de
    // jointure, notée à part, et le <name> du pom est le nom affiché.
    if (root.contains("pom.xml")) pom(p, f);
    return f;
  }

  /** Le statut qui a refusé ci/lint au jeton, 0 tant qu'il ne l'a pas été. */
  public int lintRefusedStatus() {
    return ci.lintRefusedStatus();
  }

  private void properties(Repo p, CiFacts f) {
    String body = raw(p, "sonar-project.properties");
    if (body == null) return;
    f.sonarKey = SonarKeys.firstMatch(SonarKeys.SONAR_KEY_PROP, body);
    if (f.sonarKey != null) f.keySource = "sonar-project.properties";
    f.ciSonar = true;
  }

  private void pipeline(Repo p, CiFacts f) {
    CiConfig.Ci yaml = ci.read(p);
    if (yaml == null) return;
    f.ciRoute = yaml.route();
    String lower = yaml.yaml().toLowerCase(Locale.ROOT);
    if (lower.contains("sonar")) f.ciSonar = true;
    f.ciSecurity =
        lower.contains("sast")
            || lower.contains("secret-detection")
            || lower.contains("dependency-scanning");
    if (f.sonarKey == null) SonarKeys.ciKey(yaml, p, f);
  }

  private void pom(Repo p, CiFacts f) {
    String body = raw(p, "pom.xml");
    Pom read = body == null ? null : Pom.parse(body);
    if (read == null) return;
    f.pomName = read.name();
    if (read.key() == null) f.pomUnresolved = read.rawKey();
    else f.pomKey = read.key();
  }

  /** Le contenu d'un fichier de la branche par défaut, ou null s'il ne se lit pas. */
  private @Nullable String raw(Repo p, String file) {
    RestResponse r =
        gitlab.get(
            "projects/" + p.id() + "/repository/files/" + enc(file) + "/raw",
            Map.of("ref", p.defaultBranch()));
    return r.is(200) ? r.body() : null;
  }
}
