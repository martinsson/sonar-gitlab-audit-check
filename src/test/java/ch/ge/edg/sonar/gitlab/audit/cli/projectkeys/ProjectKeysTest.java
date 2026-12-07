package ch.ge.edg.sonar.gitlab.audit.cli.projectkeys;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer.Response;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** ProjectKeys end to end: a hand-written GitLab, and an appariement in a temporary folder. */
class ProjectKeysTest {

  private static final String P = "/api/v4/projects/7";

  @TempDir Path dir;
  private FakeHttpServer gitlab;
  private Response project =
      Response.json("{\"id\":7,\"path_with_namespace\":\"grp/app\",\"default_branch\":\"main\"}");
  private String ci = "{\"merged_yaml\":\"script: mvn -Dsonar.projectKey=app:ci\"}";

  @BeforeEach
  void server() {
    gitlab = new FakeHttpServer();
    gitlab.on("/api/v4/projects/grp%2Fapp", r -> project);
    gitlab.json(P + "/repository/tree", "[{\"name\":\".gitlab-ci.yml\"},{\"name\":\"pom.xml\"}]");
    gitlab.on(P + "/ci/lint", r -> Response.json(ci));
    gitlab.on(
        P + "/repository/files/pom.xml/raw",
        r ->
            Response.json(
                "<project><groupId>ch.x</groupId><artifactId>app</artifactId></project>"));
  }

  @AfterEach
  void close() {
    gitlab.close();
  }

  private Cli.Result run(String... args) {
    Map<String, String> env = Map.of("GITLAB_URL", gitlab.url(), "GITLAB_APP_TOKEN", "t");
    return run(env, args);
  }

  private Cli.Result run(Map<String, String> env, String... args) {
    String[] all =
        Stream.concat(Stream.of("--gitlab-project", "grp/app"), Arrays.stream(args))
            .toArray(String[]::new);
    return Cli.run(env, Clock.systemUTC(), dir, ProjectKeys::new, all);
  }

  private String mapping() throws IOException {
    return Files.readString(dir.resolve("appariement.csv"), StandardCharsets.UTF_8);
  }

  private void write(String name, String... lines) throws IOException {
    Files.writeString(dir.resolve(name), String.join("\n", lines) + "\n", StandardCharsets.UTF_8);
  }

  @Test
  void theKeyReadInGitlabAndTheKeysGivenOnceAreKept() throws IOException {
    Cli.Result first = run("--jira", "ABC", "--gocd-pipeline", "app-prod");

    assertThat(first.exitCode()).isZero();
    assertThat(first.out()).isEqualTo("sonar=app:ci\njira=ABC\ngocd=app-prod\n");
    assertThat(mapping())
        .contains("\"grp/app\";\"app:ci\";\"clé lue dans la CI\";\"exact\";\"ABC\";\"app-prod\"");

    // The next run needs neither the keys nor GitLab.
    Cli.Result again = run(Map.of());

    assertThat(again.exitCode()).isZero();
    assertThat(again.out()).isEqualTo(first.out());
    assertThat(again.err()).contains("déjà dans l'appariement").doesNotContain("complété");
  }

  @Test
  void theGlobalInventoryAnswersWithoutAnyCall() throws IOException {
    write(
        "sonar-gitlab.csv",
        "sonar_key,gitlab_path,methode,confiance",
        "guess,grp/app,noms proches,suggestion",
        "app:derived,grp/app,dossier,derived",
        "other,grp/other,clé lue dans la CI,exact");
    write(
        "croisement.csv",
        "projet,methode_jointure,confiance,sq_key",
        "grp/app,clé Maven du pom,exact,app:pom");

    Cli.Result r = run();

    assertThat(r.out()).startsWith("sonar=app:pom\n");
    assertThat(mapping()).contains("clé Maven du pom");
    assertThat(gitlab.requests()).isEmpty();
  }

  @Test
  void aKeyTheSonarInventoryKnowsWins() throws IOException {
    write("sonar-gitlab.csv", "sonar_key,gitlab_path,methode,confiance", "ch.x:app,,,none");

    assertThat(run().out()).startsWith("sonar=ch.x:app\n");
  }

  @Test
  void aPomKeyUnknownToSonarIsNotKept() throws IOException {
    ci = "{\"merged_yaml\":\"script: mvn verify\"}";
    write("sonar-gitlab.csv", "sonar_key,gitlab_path,methode,confiance", "other,,,none");

    Cli.Result r = run();

    assertThat(r.out()).isEqualTo("sonar=\njira=\ngocd=\n");
    assertThat(r.err()).contains("introuvable");
    assertThat(dir.resolve("appariement.csv")).doesNotExist();
  }

  @Test
  void withoutInventoryThePomKeyIsKept() {
    ci = "{\"merged_yaml\":\"script: mvn verify\"}";

    assertThat(run().out()).startsWith("sonar=ch.x:app\n");
  }

  @Test
  void aRejectedPairStaysRejectedAndOtherRowsAndColumnsStay() throws IOException {
    write(
        "appariement.csv",
        "gauche_path,droite_key,methode,confiance,note",
        "grp/app,wrong,rejeté à la main,rejete,keep me",
        "grp/other,k,clé lue dans la CI,exact,too");

    Cli.Result r = run("--jira", "ABC");

    assertThat(r.out()).isEqualTo("sonar=\njira=ABC\ngocd=\n");
    assertThat(mapping())
        .contains("\"gauche_path\",\"droite_key\",\"methode\",\"confiance\",\"note\",\"jira\"")
        .contains("\"grp/app\",\"wrong\",\"rejeté à la main\",\"rejete\",\"keep me\",\"ABC\"")
        .contains("\"grp/other\",\"k\",\"clé lue dans la CI\",\"exact\",\"too\"");
    assertThat(dir.resolve("appariement.csv.bak")).exists();
    assertThat(gitlab.requests()).isEmpty();
  }

  @Test
  void anUnreadableProjectStillKeepsWhatWasGiven() throws IOException {
    project = Response.status(404, "{}");

    Cli.Result r = run("--jira", "ABC");

    assertThat(r.exitCode()).isEqualTo(1);
    assertThat(r.out()).isEqualTo("sonar=\njira=ABC\ngocd=\n");
    assertThat(r.err()).contains("illisible");
    assertThat(mapping()).contains("\"grp/app\";\"\";\"\";\"none\";\"ABC\";\"\"");
  }
}
