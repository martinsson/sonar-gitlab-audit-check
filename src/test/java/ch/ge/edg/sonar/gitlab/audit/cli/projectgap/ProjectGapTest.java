package ch.ge.edg.sonar.gitlab.audit.cli.projectgap;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ProjectGapTest {

  @TempDir Path dir;

  private void global(String name, String content) throws IOException {
    Files.writeString(Files.createDirectories(dir.resolve("data")).resolve(name), content);
  }

  private Cli.Result run(String... extra) {
    List<String> args =
        new ArrayList<>(
            List.of("--data", dir.resolve("data").toString(), "--gitlab-project", "group/app"));
    args.addAll(List.of(extra));
    return Cli.run(ProjectGap::new, args.toArray(String[]::new));
  }

  private Path measured(String sonarKey, String pomKey) throws IOException {
    return Files.writeString(
        dir.resolve("pratiques.csv"),
        "path;cle_sonar;cle_pom\ngroup/app;" + sonarKey + ";" + pomKey + "\n");
  }

  private Cli.Result afterMeasure(Path pratiques, String mapped) {
    return run(
        "--pratiques",
        pratiques.toString(),
        "--sonar=" + mapped,
        "--appariement",
        dir.resolve("appariement.csv").toString());
  }

  @Test
  void aProjectTheReportMeasuredIsPresentWhateverItsCase() throws IOException {
    global("pratiques.csv", "path;ci_sonar\nGroup/App;true\n");

    assertThat(run().out()).isEqualTo("pratiques=presentes\n");
  }

  @Test
  void withoutALineOrWithoutAReportTheProjectIsAbsent() throws IOException {
    assertThat(run().out()).isEqualTo("pratiques=absentes\n");
    global("pratiques.csv", "path;ci_sonar\ngroup/other;true\n");

    assertThat(run().out()).isEqualTo("pratiques=absentes\n");
  }

  @Test
  void readsNothingInSonarWhenTheReportKnowsOneDeclaredKey() throws IOException {
    global("sonar-inventaire.csv", "key;ncloc\nch.group:app;10\n");

    Cli.Result r = afterMeasure(measured("unknown", "ch.group:app"), "");

    assertThat(r.out()).isEqualTo("sonar=\n");
    assertThat(dir.resolve("appariement.csv")).doesNotExist();
  }

  @Test
  void readsTheDeclaredKeysTheReportDoesNotKnow() throws IOException {
    Cli.Result r = afterMeasure(measured("app", "ch.group:app"), "");

    assertThat(r.out()).isEqualTo("sonar=app,ch.group:app\n");
  }

  @Test
  void theMappingWinsOverTheDeclaredKeysAndBecomesAManualPair() throws IOException {
    global("sonar-inventaire.csv", "key;ncloc\napp-front;10\n");

    Cli.Result r = afterMeasure(measured("app-front", ""), "app-front,app-back");

    assertThat(r.out()).isEqualTo("sonar=app-front,app-back\n");
    assertThat(Files.readString(dir.resolve("appariement.csv")))
        .contains(
            "\"group/app\";\"app-front\";\"mapping des projets\";\"manuel\"",
            "\"group/app\";\"app-back\"");
  }

  @Test
  void readsNothingWhenTheReportKnowsEveryMappedKey() throws IOException {
    global("sonar-inventaire.csv", "key;ncloc\napp-front;10\napp-back;20\n");

    Cli.Result r = afterMeasure(measured("", ""), "app-front,app-back");

    assertThat(r.out()).isEqualTo("sonar=\n");
  }

  @Test
  void thePairIsWrittenWithThePathAsGitlabSpellsIt() throws IOException {
    Path pratiques =
        Files.writeString(dir.resolve("pratiques.csv"), "path;cle_sonar;cle_pom\nGroup/App;;\n");

    afterMeasure(pratiques, "app-front");

    assertThat(Files.readString(dir.resolve("appariement.csv"))).contains("\"Group/App\"");
  }

  @Test
  void keepsTheDecisionsTakenByHandOnTheReport() throws IOException {
    global(
        "appariement.csv",
        """
        gauche_path;droite_key;methode;confiance
        group/app;wrong;noms;rejete
        group/other;other;saisi;manuel
        """);

    afterMeasure(measured("", ""), "");

    assertThat(Files.readString(dir.resolve("appariement.csv")))
        .contains("\"group/app\";\"wrong\";\"noms\";\"rejete\"")
        .doesNotContain("group/other");
  }

  @Test
  void anUnreadableMeasureStopsWithStatusTwo() {
    Cli.Result r = run("--pratiques", dir.resolve("absent.csv").toString());

    assertThat(r.exitCode()).isEqualTo(2);
    assertThat(r.err()).contains("absent.csv");
  }
}
