package ch.ge.edg.sonar.gitlab.audit.cli.cross;

import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.GitlabRow;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.Lists;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.SonarRow;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.SonarToGitlab.Pair;
import ch.ge.edg.sonar.gitlab.audit.console.Console;
import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabInventory;
import ch.ge.edg.sonar.gitlab.audit.exchange.GitlabPractices;
import ch.ge.edg.sonar.gitlab.audit.exchange.SonarInventory;
import ch.ge.edg.sonar.gitlab.audit.text.Text;
import com.opencsv.CSVWriter;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/**
 * Les deux CSV des introuvables, écrits à côté de sonar-gitlab.csv : de quoi voir ce que les autres
 * pages ne montrent pas.
 */
final class IntrouvablesCsv {

  static final String GITLAB_FILE = "gitlab-actifs-sans-sonar.csv";
  static final String SONAR_FILE = "sonar-sans-gitlab.csv";

  static final List<String> GITLAB_HEADER =
      List.of(
          "gitlab_path",
          "gitlab_id",
          "commits_window",
          "authors_window",
          "last_activity_at",
          "last_commit",
          "dans_selection",
          "ci_sonar",
          "cle_lue",
          "candidat_sonar",
          "raison",
          "fork",
          "exclu",
          "lignes_modifiees");

  static final List<String> SONAR_HEADER =
      List.of(
          "sonar_key",
          "sonar_name",
          "etat",
          "raison",
          "gitlab_candidat",
          "methode",
          "confiance",
          "score",
          "autres_candidats",
          "sq_analysisDate",
          "sq_days_since_analysis",
          "sq_ncloc",
          "alm",
          "alm_repository");

  private IntrouvablesCsv() {}

  /** Écrit les deux fichiers dans {@code dir} et dit où ils sont. */
  static void write(Lists lists, Path dir, boolean comma, Console out) throws IOException {
    Files.createDirectories(dir);
    Path gitlab = dir.resolve(GITLAB_FILE), sonar = dir.resolve(SONAR_FILE);
    try (CSVWriter w = Csv.writer(gitlab, comma)) {
      w.writeNext(GITLAB_HEADER.toArray(String[]::new));
      for (GitlabRow r : lists.gitlab()) w.writeNext(gitlabCells(r));
    }
    try (CSVWriter w = Csv.writer(sonar, comma)) {
      w.writeNext(SONAR_HEADER.toArray(String[]::new));
      for (SonarRow r : lists.sonar()) w.writeNext(sonarCells(r));
    }
    out.print(
        Text.format(
            "%n  Actifs dans GitLab (%d commits ou plus), sans projet Sonar : %d → %s%n",
            Introuvables.MIN_COMMITS, lists.gitlab().size(), gitlab.toAbsolutePath()));
    out.print(
        Text.format(
            "  Projets Sonar sans dépôt GitLab sûr : %d → %s%n",
            lists.sonar().size(), sonar.toAbsolutePath()));
  }

  private static String[] gitlabCells(GitlabRow r) {
    Csv.Row g = r.repo();
    Csv.Row read = r.crossed();
    return new String[] {
      g.str(GitlabInventory.PATH),
      g.str(GitlabInventory.ID),
      g.str(GitlabPractices.COMMITS_WINDOW),
      g.str("authors_window"),
      g.str(GitlabInventory.LAST_ACTIVITY_AT),
      g.str("last_commit"),
      r.selected() ? "oui" : "non",
      read == null ? "" : read.flag("ci_sonar") ? "oui" : "non",
      r.key(),
      r.candidate(),
      r.reason(),
      g.str("fork"),
      g.str(GitlabInventory.EXCLUDED),
      read == null ? "" : read.str(GitlabPractices.LINES_CHANGED)
    };
  }

  private static String[] sonarCells(SonarRow r) {
    Pair p = r.pair();
    Csv.Row s = p.sonar();
    Double score = p.score();
    return new String[] {
      p.key(),
      s.str(SonarInventory.NAME),
      r.state(),
      r.reason(),
      p.path(),
      p.method(),
      p.confidence().code(),
      score == null ? "" : Text.decimal(score),
      p.candidates(),
      s.str(SonarInventory.ANALYSIS_DATE),
      s.str(SonarInventory.DAYS_SINCE_ANALYSIS),
      s.str(SonarInventory.NCLOC),
      s.str(SonarInventory.ALM),
      s.str(SonarInventory.ALM_REPOSITORY)
    };
  }
}
