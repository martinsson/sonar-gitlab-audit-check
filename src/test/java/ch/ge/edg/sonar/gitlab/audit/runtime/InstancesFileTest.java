package ch.ge.edg.sonar.gitlab.audit.runtime;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class InstancesFileTest {

  @TempDir Path dir;

  private final ByteArrayOutputStream err = new ByteArrayOutputStream();

  private Map<String, String> complete(Map<String, String> env, Path file) {
    return InstancesFile.complete(env, file, new PrintStream(err, true, StandardCharsets.UTF_8));
  }

  private Path file(String content) throws IOException {
    return Files.writeString(dir.resolve("instances.env"), content);
  }

  @Test
  void givesTheUrlsTheEnvironmentDoesNotSet() throws IOException {
    Path file =
        file(
            """
            # the instances\r
            GITLAB_URL=https://gitlab.file.test\r
             SONAR_URL = https://sonar.file.test?a=b
            JIRA_URL=https://jira.file.test
            GOCD_URL=
            """);

    Map<String, String> env =
        complete(Map.of("SONAR_URL", "https://sonar.env.test", "JIRA_URL", " "), file);

    assertThat(env)
        .containsExactlyInAnyOrderEntriesOf(
            Map.of(
                "GITLAB_URL", "https://gitlab.file.test",
                "SONAR_URL", "https://sonar.env.test",
                "JIRA_URL", "https://jira.file.test"));
    assertThat(err.size()).isZero();
  }

  @Test
  void neverReadsATokenNorPrintsIt() throws IOException {
    Path file =
        file(
            """
            GITLAB_APP_TOKEN=secret-value
            GITLAB_APP_TOKEN: secret-value
            secret-value==
            """);

    assertThat(complete(Map.of(), file)).isEmpty();
    assertThat(err.toString(StandardCharsets.UTF_8))
        .contains("ligne 1", "ligne 2", "ligne 3")
        .doesNotContain("secret-value");
  }

  @Test
  void ignoresAFileItCannotRead() throws IOException {
    Path file = Files.write(dir.resolve("instances.env"), new byte[] {(byte) 0xff});

    assertThat(complete(Map.of(), file)).isEmpty();
    assertThat(err.toString(StandardCharsets.UTF_8)).contains("illisible");
  }

  @Test
  void leavesTheEnvironmentAloneWithoutAFile() {
    Map<String, String> env = Map.of("GITLAB_URL", "https://gitlab.env.test");

    assertThat(complete(env, dir.resolve("instances.env"))).isEqualTo(env);
  }
}
