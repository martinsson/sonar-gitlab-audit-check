package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Les calculs de délai fournis : par commit avec les matériaux GoCD, par fonctionnalité avec les
 * tags de version, par merge request ou par merge sinon.
 */
final class LeadTimes {

  private LeadTimes() {}

  /** Le calcul qui va avec la source des déploiements du projet. */
  static LeadTime of(Snapshot s) {
    return switch (s.project().deploySource()) {
      case GOCD -> new ByCommit();
      case TAGS -> new ByFeature();
      case MERGE, REACHED_MAIN -> new ByChange(s.project().gocd(), s.fromMergeCommits());
    };
  }

  /** De la date d'auteur d'un commit à son premier déploiement réussi. */
  private record ByCommit() implements LeadTime {

    @Override
    public List<Duration> leads(Snapshot s, Links links) {
      Map<String, Instant> written = new HashMap<>();
      for (Snapshot.Deployment dep : s.deployments()) {
        for (Snapshot.Change c : dep.commits()) {
          Instant at = c.at();
          if (at != null) written.putIfAbsent(c.sha(), at);
        }
      }
      List<Duration> out = new ArrayList<>();
      for (Map.Entry<String, Snapshot.Deployment> e : links.bySha().entrySet()) {
        Duration d = Metrics.between(written.get(e.getKey()), e.getValue().at());
        if (d != null) out.add(d);
      }
      return out;
    }

    @Override
    public String unit() {
      return "commits";
    }

    @Override
    public String rule() {
      return "de la date d'auteur d'un commit à son premier déploiement réussi";
    }
  }

  /** Du dernier commit d'une fonctionnalité livré par un tag de version à ce tag. */
  private record ByFeature() implements LeadTime {

    @Override
    public List<Duration> leads(Snapshot s, Links links) {
      return DeliveredFeatures.leads(links.shipments());
    }

    @Override
    public String unit() {
      return "fonctionnalités livrées (une par tag qui en livre)";
    }

    @Override
    public String rule() {
      return "pour chaque fonctionnalité et chaque tag qui en livre une part : de la date d'auteur"
          + " de son dernier commit livré par ce tag à la date du tag ; médiane. La variante par"
          + " date de commit (la plus récente de ses commits) est montrée à côté";
    }
  }

  /**
   * Du premier commit d'une merge request ou d'un merge, à défaut de l'ouverture, à sa mise en
   * production : sa fusion sans GoCD, le run qui la livre avec « atteint main ».
   */
  private record ByChange(boolean gocd, boolean mergeCommits) implements LeadTime {

    @Override
    public List<Duration> leads(Snapshot s, Links links) {
      List<Duration> out = new ArrayList<>();
      for (Snapshot.MergeRequest mr : s.mergeRequests()) {
        Instant start = mr.firstCommitAt() != null ? mr.firstCommitAt() : mr.createdAt();
        Instant end = mr.mergedAt();
        if (gocd) {
          Snapshot.Deployment run = links.deployedBy().get(mr.iid());
          end = run == null ? null : run.at();
        }
        Duration d = Metrics.between(start, end);
        if (d != null) out.add(d);
      }
      return out;
    }

    @Override
    public String unit() {
      return mergeCommits ? "merges" : "MR";
    }

    @Override
    public String rule() {
      String change = mergeCommits ? "merge" : "merge request";
      String first = "du premier commit " + (mergeCommits ? "d'un " : "d'une ");
      return first
          + change
          + (gocd ? " au premier déploiement réussi après sa fusion" : " à sa fusion");
    }
  }
}
