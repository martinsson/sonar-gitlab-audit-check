package ch.ge.edg.sonar.gitlab.audit.cli.activity;

import static ch.ge.edg.sonar.gitlab.audit.cli.activity.ActivityFixtures.commit;
import static ch.ge.edg.sonar.gitlab.audit.cli.activity.ActivityFixtures.project;
import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/** --only: one project, measured whatever the funnel would have said of it. */
class GitlabActivityAuditOnlyTest extends GitlabActivityAuditTestBase {

  /** An archived project, quiet for years, with a single commit: the funnel keeps none of it. */
  private void quietProject() {
    ObjectNode quiet = project(1, "team/quiet");
    quiet.put("archived", true).put("last_activity_at", "2019-01-01T00:00:00Z");
    fake.commits(1, List.of(commit("c1", "dev", ActivityFixtures.FUTURE)));
    fake.enterprise(false).byPath(quiet);
  }

  private Cli.Result only(String path, String... extra) {
    Path exclusions = write("exclusions.txt", "team/quiet\n");
    List<String> args =
        new ArrayList<>(
            List.of(
                "--only",
                path,
                "--deep",
                "--out-dir",
                tmp.toString(),
                "--exclusions",
                exclusions.toString()));
    args.addAll(List.of(extra));
    return run(args.toArray(String[]::new));
  }

  @Test
  void measuresAProjectTheFunnelWouldHaveSetAside() {
    quietProject();

    Cli.Result r = only("team/quiet");

    assertOk(r);
    assertThat(file(tmp.resolve("pratiques.csv"))).contains("team/quiet", "analyse ciblée");
    assertThat(file(tmp.resolve("inventaire.csv")).lines()).hasSize(2);
    assertThat(r.out()).doesNotContain("Filtre de fraîcheur", "Synthèse");
  }

  @Test
  void saysTheProjectGitlabDoesNotGive() {
    quietProject();

    Cli.Result r = only("team/unknown");

    assertThat(r.exitCode()).isEqualTo(1);
    assertThat(r.out()).contains("team/unknown", "404");
    assertThat(tmp.resolve("pratiques.csv")).doesNotExist();
  }

  @Test
  void refusesTwoScopesAtOnce() {
    quietProject();

    Cli.Result r = only("team/quiet", "--projects", write("list.txt", "team/quiet\n").toString());

    assertThat(r.exitCode()).isEqualTo(2);
    assertThat(r.err()).contains("--only", "--projects");
  }
}
