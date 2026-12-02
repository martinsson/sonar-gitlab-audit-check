package ch.ge.edg.sonar.gitlab.audit.cli.cross;

import static ch.ge.edg.sonar.gitlab.audit.cli.cross.SonarToGitlabFixtures.match;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.GitlabRow;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.Lists;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.Introuvables.SonarRow;
import ch.ge.edg.sonar.gitlab.audit.cli.cross.SonarToGitlab.Pair;
import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.matching.Confidence;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The two lists of what cannot be found: who is in, who is out, and why. */
class IntrouvablesTest {

  @TempDir Path dir;

  private static final String PRACTICES =
      "path,commits_window,ci_sonar,cle_sonar,cle_pom,lignes_modifiees";

  private Csv.Table inventory(String... rows) throws IOException {
    return CrossAuditFixtures.table(
        dir, "inventaire.csv", CrossAuditFixtures.INVENTORY_HEADER, rows);
  }

  private Csv.Table sonar(String... rows) throws IOException {
    return CrossAuditFixtures.table(dir, "sonar.csv", SonarToGitlabFixtures.SONAR, rows);
  }

  private Csv.Table practices(String... rows) throws IOException {
    return CrossAuditFixtures.table(dir, "pratiques.csv", PRACTICES, rows);
  }

  private static Pair pair(
      Csv.Row sonar, Csv.@Nullable Row repo, Confidence confidence, @Nullable Double score) {
    return new Pair(sonar, repo, "m", confidence, score, "", "");
  }

  private static List<String> paths(Lists l) {
    return l.gitlab().stream().map(r -> r.repo().str("path")).toList();
  }

  @Test
  void anActiveRepositoryNothingPointsAtIsListedFromFiveHumanCommits() throws IOException {
    Csv.Table inv =
        inventory(
            "a/busy,busy,1,false,50,2026-01-01,false,false,",
            "a/edge,edge,2,false,5,2026-01-01,false,false,",
            "a/quiet,quiet,3,false,4,2026-01-01,false,false,",
            "a/never-counted,never-counted,4,false,,2026-01-01,false,false,");
    Lists l = Introuvables.compute(inv, List.of(), new SonarToGitlab.Result(List.of(), List.of()));
    assertThat(paths(l)).containsExactly("a/busy", "a/edge");
  }

  @Test
  void aRepositoryLeftOutOnPurposeIsNotAGap() throws IOException {
    Csv.Table inv =
        inventory(
            "a/listed,listed,1,false,50,2026-01-01,false,false,liste d'exclusion",
            "a/tired,tired,2,false,50,2026-01-01,false,false,sous le plancher (50 commits)");
    Lists l = Introuvables.compute(inv, List.of(), new SonarToGitlab.Result(List.of(), List.of()));
    assertThat(paths(l)).containsExactly("a/tired");
  }

  @Test
  void aRepositoryAnySureMatchNamesLeavesTheListWhicheverPassFoundIt() throws IOException {
    Csv.Table inv =
        inventory(
            "m/crossed,crossed,1,true,40,2026-01-01,false,false,",
            "m/shared,shared,2,true,30,2026-01-01,false,false,",
            "m/wide,wide,3,false,20,2026-01-01,false,false,",
            "m/alone,alone,4,false,10,2026-01-01,false,false,");
    Csv.Table gl = practices("m/crossed,40,true,k-shared,,", "m/shared,30,true,k-shared,,");
    Csv.Table sq = sonar("k-shared,Shared,,,2026-01-01,100", "k-wide,Wide,,,2026-01-02,50");
    List<CrossPair> crossing =
        List.of(
            new CrossPair(match(gl.rows().get(0), sq.rows().get(0), Confidence.EXACT, "ci")),
            new CrossPair(match(gl.rows().get(1), sq.rows().get(0), Confidence.EXACT, "ci")));
    SonarToGitlab.Result wide =
        new SonarToGitlab.Result(
            List.of(
                new Pair(
                    sq.rows().get(0),
                    inv.rows().get(0),
                    "croisement : ci",
                    Confidence.EXACT,
                    null,
                    "clé partagée par m/crossed, m/shared",
                    ""),
                new Pair(
                    sq.rows().get(1),
                    inv.rows().get(2),
                    "clé = chemin",
                    Confidence.DERIVED,
                    1.0,
                    "",
                    "")),
            List.of());

    assertThat(paths(Introuvables.compute(inv, crossing, wide))).containsExactly("m/alone");
  }

  @Test
  void theReasonSaysWhatIsKnownAndWhatWasNeverRead() throws IOException {
    Csv.Table inv =
        inventory(
            "r/key,key,1,true,90,2026-01-01,false,false,",
            "r/ci,ci,2,true,80,2026-01-01,false,false,",
            "r/hint,hint,3,true,70,2026-01-01,false,false,",
            "r/bare,bare,4,true,60,2026-01-01,false,false,",
            "r/unread,unread,5,false,50,2026-01-01,false,false,",
            "r/unread-hint,unread-hint,6,false,40,2026-01-01,false,false,");
    Csv.Table gl =
        practices(
            "r/key,90,true,declared-key,,800",
            "r/ci,80,true,,,",
            "r/hint,70,false,,,",
            "r/bare,60,false,,,");
    Csv.Table sq = sonar("hint-key,Hint,,,2026-01-01,10", "wide-key,Wide,,,2026-01-02,10");
    List<CrossPair> crossing =
        List.of(
            new CrossPair(match(gl.rows().get(0), null, Confidence.NONE, "aucune")),
            new CrossPair(match(gl.rows().get(1), null, Confidence.NONE, "aucune")),
            new CrossPair(match(gl.rows().get(2), sq.rows().get(0), Confidence.SUGGESTION, "noms")),
            new CrossPair(match(gl.rows().get(3), null, Confidence.NONE, "aucune")));
    SonarToGitlab.Result wide =
        new SonarToGitlab.Result(
            List.of(pair(sq.rows().get(1), inv.rows().get(5), Confidence.SUGGESTION, 0.8)),
            List.of());

    List<GitlabRow> rows = Introuvables.compute(inv, crossing, wide).gitlab();

    assertThat(rows)
        .extracting(
            r -> r.repo().str("path"), GitlabRow::reason, GitlabRow::candidate, GitlabRow::key)
        .containsExactly(
            tuple("r/key", Introuvables.WHY_KEY_READ, "", "declared-key"),
            tuple("r/ci", Introuvables.WHY_CI_SONAR, "", ""),
            tuple("r/hint", Introuvables.WHY_NAME_HINT, "hint-key", ""),
            tuple("r/bare", Introuvables.WHY_SELECTED, "", ""),
            tuple("r/unread", Introuvables.WHY_UNREAD, "", ""),
            tuple("r/unread-hint", Introuvables.WHY_NAME_HINT, "wide-key", ""));
  }

  @Test
  void theSonarListHoldsWhatNoSureRepositoryCarriesNewestAnalysisFirst() throws IOException {
    Csv.Table inv =
        inventory(
            "x/sure,sure,1,false,1,2026-01-01,false,false,",
            "x/mirror,mirror,2,false,,2026-01-01,false,false,miroir",
            "x/stale,stale,3,false,,2026-01-01,false,false,inactif > 90j",
            "x/maybe,maybe,4,false,9,2026-01-01,false,false,");
    Csv.Table sq =
        sonar(
            "k-sure,Sure,,,2026-01-01,1",
            "k-mirror,Mirror,,,2025-06-01,1",
            "k-stale,Stale,,,2026-03-01,1",
            "k-maybe,Maybe,,,2026-02-01,1",
            "k-lost,Lost,,,2026-05-01,1",
            "k-never,Never,,,,");
    SonarToGitlab.Result wide =
        new SonarToGitlab.Result(
            List.of(
                new Pair(sq.rows().get(0), inv.rows().get(0), "m", Confidence.EXACT, null, "", ""),
                new Pair(sq.rows().get(1), inv.rows().get(1), "m", Confidence.DERIVED, 1.0, "", ""),
                new Pair(sq.rows().get(2), inv.rows().get(2), "m", Confidence.DERIVED, 1.0, "", ""),
                new Pair(
                    sq.rows().get(3),
                    inv.rows().get(3),
                    "noms",
                    Confidence.SUGGESTION,
                    0.7,
                    "",
                    ""),
                new Pair(sq.rows().get(4), null, "aucune", Confidence.NONE, null, "", "ambigu"),
                new Pair(
                    sq.rows().get(5), null, "aucune", Confidence.NONE, null, "", "aucun candidat")),
            List.of());

    List<SonarRow> rows = Introuvables.compute(inv, List.of(), wide).sonar();

    assertThat(rows)
        .extracting(r -> r.pair().key(), SonarRow::state, SonarRow::reason)
        .containsExactly(
            tuple("k-lost", Introuvables.STATE_MISSING, "ambigu"),
            tuple("k-maybe", Introuvables.STATE_SUGGESTED, Introuvables.WHY_SUGGESTED),
            tuple("k-mirror", Introuvables.STATE_SET_ASIDE, "miroir"),
            tuple("k-never", Introuvables.STATE_MISSING, "aucun candidat"));
  }
}
