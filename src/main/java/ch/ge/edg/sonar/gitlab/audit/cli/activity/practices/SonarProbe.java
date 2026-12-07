package ch.ge.edg.sonar.gitlab.audit.cli.activity.practices;

import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.AuditedProject;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Practices;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.CiFacts;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.KeyReader;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.Repo;
import java.util.List;
import java.util.Set;

/** Les fichiers surveillés à la racine, et ce que la CI dit de Sonar. */
final class SonarProbe {

  private static final List<String> WATCHED =
      List.of(".gitlab-ci.yml", "README.md", "CODEOWNERS", "Dockerfile", "renovate.json");

  private final KeyReader keys;
  private final SonarCache cache;

  SonarProbe(KeyReader keys, SonarCache cache) {
    this.keys = keys;
    this.cache = cache;
  }

  /**
   * Les cinq fichiers surveillés sont tous à la racine, et l'arbre racine les liste tous d'un coup.
   * Cinq sondes HEAD par projet — une par fichier — répondaient à la même question pour cinq fois
   * le prix.
   *
   * <p>La clé Sonar est mise en cache sur disque, indexée par la tête de la branche par défaut :
   * tant que le dépôt n'a pas bougé, elle est la même qu'au dernier passage, et la reposer à GitLab
   * ne peut que redonner la même réponse. C'est la seule partie de l'audit dont la réponse est
   * stable entre deux exécutions — le reste est fenêtré, donc périmé par construction.
   */
  Practices.Sonar measure(AuditedProject a) {
    Repo repo = a.project().repo();
    Set<String> root = keys.rootEntries(repo);
    List<String> files = WATCHED.stream().filter(root::contains).toList();
    CiFacts hit = cache.get(cache.keyFor(a));
    if (hit != null) return new Practices.Sonar(files, hit, true);
    CiFacts read = keys.read(repo, root);
    cache.put(cache.keyFor(a), read);
    return new Practices.Sonar(files, read, false);
  }
}
