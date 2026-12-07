package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import ch.ge.edg.sonar.gitlab.audit.dora.RunOutcome;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * La règle « atteint main », pour des runs GoCD qui ne nomment pas les commits du projet : ce qui
 * est fusionné sur la branche par défaut avant un déploiement réussi est déployé par lui. Chaque
 * merge request va au premier run réussi planifié à sa fusion ou après ; un commit poussé sans
 * merge request n'est pas compté.
 */
final class ReachedMain {

  private ReachedMain() {}

  /**
   * Le run qui livre une merge request : le premier réussi à sa fusion ou après. Pas par ses SHA :
   * une branche tirée d'une autre en partage les commits, et serait créditée d'un run antérieur à
   * sa fusion.
   *
   * @param runs du plus ancien au plus récent
   */
  static Snapshot.@Nullable Deployment deployer(
      Snapshot.MergeRequest mr, List<Snapshot.Deployment> runs) {
    return runs.stream()
        .filter(r -> r.outcome() == RunOutcome.SUCCESS && !r.at().isBefore(mr.mergedAt()))
        .findFirst()
        .orElse(null);
  }

  /**
   * Les mêmes runs, portant les commits des merge requests qu'ils livrent au lieu de leurs
   * matériaux.
   *
   * @param runs du plus ancien au plus récent
   */
  static List<Snapshot.Deployment> carrying(
      List<Snapshot.Deployment> runs, List<Snapshot.MergeRequest> mrs) {
    Map<Snapshot.Deployment, List<Snapshot.Change>> delivered = new HashMap<>();
    for (Snapshot.MergeRequest mr : mrs) {
      Snapshot.Deployment run = deployer(mr, runs);
      if (run == null) continue;
      List<Snapshot.Change> changes = delivered.computeIfAbsent(run, k -> new ArrayList<>());
      mr.shas().forEach(sha -> changes.add(new Snapshot.Change(sha, null)));
    }
    return runs.stream()
        .map(
            r ->
                new Snapshot.Deployment(
                    r.pipeline(),
                    r.counter(),
                    r.at(),
                    r.outcome(),
                    r.forced(),
                    delivered.getOrDefault(r, List.of()),
                    r.url()))
        .toList();
  }
}
