package ch.ge.edg.sonar.gitlab.audit;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** ci/build-listed-projects.sh: which projects of the list it runs, and what a failure does. */
class ListedProjectsScriptTest {

  @TempDir Path tmp;

  private record Ran(int exit, String output) {}

  /** Git's bash on Windows, where the bare name finds the WSL launcher of System32 first. */
  private static final String BASH =
      File.separatorChar == '/' ? "bash" : "C:/Program Files/Git/bin/bash.exe";

  private static String forBash(Path path) {
    return path.toString().replace(File.separatorChar, '/');
  }

  /** A one-project run that says which project it got, and fails as its path asks. */
  private String fakeProjectRun() throws IOException {
    return forBash(
        Files.writeString(
            tmp.resolve("build-project.sh"),
            """
            echo "built=$1"
            case "$1" in
            */incomplete) exit 1 ;;
            */broken) exit 2 ;;
            esac
            """));
  }

  private Ran run(String list) throws IOException, InterruptedException {
    Path file = Files.writeString(tmp.resolve("projets.txt"), list);
    ProcessBuilder script = new ProcessBuilder(BASH, "ci/build-listed-projects.sh", forBash(file));
    script.environment().put("BUILD_PROJECT", fakeProjectRun());
    Path log = tmp.resolve("log");
    int exit = script.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();
    return new Ran(exit, Files.readString(log, StandardCharsets.UTF_8));
  }

  @Test
  void eachPathRunsOnceInTheListOrder() throws Exception {
    Ran ran = run("# suivis\r\ngroup/b\r\n\r\n  group/a  # équipe A\r\ngroup/b\r\n");

    assertThat(ran.exit()).isZero();
    assertThat(ran.output().lines().filter(l -> l.startsWith("built=")))
        .containsExactly("built=group/b", "built=group/a");
    assertThat(ran.output()).contains("LISTED PROJECTS DONE: 2 of 2");
  }

  @Test
  void aFailingProjectStopsNeitherTheOthersNorTheSite() throws Exception {
    Ran ran = run("group/incomplete\ngroup/broken\ngroup/fine");

    assertThat(ran.exit()).isZero();
    assertThat(ran.output())
        .contains("built=group/fine")
        .contains(
            "LISTED PROJECTS INCOMPLETE (a piece failed, the folder is published): group/incomplete")
        .contains("LISTED PROJECTS NOT ANALYSED: group/broken")
        .contains("LISTED PROJECTS DONE: 2 of 3");
  }

  /** ci/pages.sh checks the list before the whole report, which takes hours. */
  @Test
  void aWeeklyRunWhoseListIsNotAFileStopsBeforeTheReport() throws Exception {
    ProcessBuilder script = new ProcessBuilder(BASH, "ci/pages.sh");
    script.environment().put("PAGES_RUN", "full");
    script.environment().put("AUDIT_PROJECTS", forBash(tmp.resolve("absent")));
    Path log = tmp.resolve("log");
    int exit = script.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();

    assertThat(exit).isEqualTo(2);
    assertThat(Files.readString(log, StandardCharsets.UTF_8))
        .contains("AUDIT_PROJECTS must be a file")
        .doesNotContain("=== ");
  }

  @Test
  void aListThatIsNotAFileStopsBeforeAnyProject() throws Exception {
    ProcessBuilder script =
        new ProcessBuilder(BASH, "ci/build-listed-projects.sh", forBash(tmp.resolve("absent")));
    Path log = tmp.resolve("log");
    int exit = script.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();

    assertThat(exit).isEqualTo(2);
    assertThat(Files.readString(log, StandardCharsets.UTF_8)).contains("type File");
  }
}
