package ch.ge.edg.sonar.gitlab.audit.cli.activity.practices;

import static ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Api.text;

import ch.ge.edg.sonar.gitlab.audit.cli.activity.commits.Churn;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.AuditedProject;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Funnel;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.GitlabProject;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.model.Practices;
import ch.ge.edg.sonar.gitlab.audit.cli.activity.preflight.Preflight;
import ch.ge.edg.sonar.gitlab.audit.gitlab.Gitlab;
import ch.ge.edg.sonar.gitlab.audit.rest.RestResponse;
import ch.ge.edg.sonar.gitlab.audit.sonarkeys.KeyReader;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.List;
import java.util.Map;

/** Les sondes de la passe profonde, passées une à une sur un projet sélectionné. */
public final class PracticeProbes {

  private final Gitlab gitlab;
  private final Funnel funnel;
  private final CodeReviewProbe reviews;
  private final Delivery delivery;
  private final KeyReader keys;
  private final SonarProbe sonar;

  /**
   * @param instance ce que le plan de l'instance permet de lire
   * @param cache les clés Sonar déjà lues, par tête de branche
   * @param all tout le périmètre : la CI d'un projet en inclut d'autres par leur chemin
   */
  public PracticeProbes(
      Gitlab gitlab,
      Preflight.Instance instance,
      Funnel funnel,
      SonarCache cache,
      List<GitlabProject> all) {
    this.gitlab = gitlab;
    this.funnel = funnel;
    this.reviews = new CodeReviewProbe(gitlab, instance.enterprise(), funnel);
    this.delivery = new Delivery(gitlab, instance.enterprise(), funnel);
    this.keys = new KeyReader(gitlab, all.stream().map(GitlabProject::repo).toList());
    this.sonar = new SonarProbe(keys, cache);
  }

  public Practices measure(AuditedProject a) {
    GitlabProject p = a.project();
    return new Practices(
        protection(p),
        reviews.measure(p),
        new Pipelines(gitlab, funnel).measure(p),
        delivery.measure(p),
        sonar.measure(a),
        Churn.measure(gitlab, funnel, p));
  }

  /** Le statut qui a refusé ci/lint au jeton, 0 tant qu'il ne l'a pas été. */
  public int lintRefusedStatus() {
    return keys.lintRefusedStatus();
  }

  /** Binaire, non ambigu, et cela explique le nombre de poussées directes. */
  private Practices.Protection protection(GitlabProject p) {
    RestResponse br =
        gitlab.get("projects/" + p.id() + "/protected_branches", Map.of("per_page", "100"));
    Practices.Protection found = Practices.Protection.none();
    if (!br.is(200)) return found;
    for (JsonNode b : br.tree()) {
      if (p.defaultBranch().equals(text(b, "name"))) {
        JsonNode lvl = b.path("push_access_levels");
        found =
            new Practices.Protection(
                true, lvl.size() > 0 && lvl.get(0).path("access_level").asInt(-1) == 0);
      }
    }
    return found;
  }
}
