package ch.ge.edg.sonar.gitlab.audit;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.GitlabFake;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * What ci/build-project.sh measures of a project the whole report lacks. The other pieces of the
 * folder fail against this fake: the script keeps going, and these tests do not look at them.
 */
class BuildProjectScriptTest {

  @TempDir Path tmp;

  /** Git's bash on Windows, where the bare name finds the WSL launcher of System32 first. */
  private static final String BASH =
      File.separatorChar == '/' ? "bash" : "C:/Program Files/Git/bin/bash.exe";

  private static Map<String, Object> project(boolean empty) {
    return Map.of(
        "id", 7,
        "path_with_namespace", "group/app",
        "default_branch", "main",
        "empty_repo", empty,
        "last_activity_at", "2020-01-01T00:00:00Z",
        "created_at", "2019-01-01T00:00:00Z");
  }

  private Path data(String name, String content) throws IOException {
    Path dir = Files.createDirectories(tmp.resolve("public/data"));
    return Files.writeString(dir.resolve(name), content);
  }

  /** Runs the script on group/app without any Sonar access, and gives what it printed. */
  private String build(GitlabFake gitlab) throws IOException, InterruptedException {
    Path mapping =
        Files.writeString(tmp.resolve("mapping.csv"), "gitlab;sonar;jira;gocd\ngroup/app;app;;\n");
    ProcessBuilder script = new ProcessBuilder(BASH, "ci/build-project.sh", "group/app");
    Map<String, String> env = script.environment();
    env.keySet().removeIf(k -> k.matches("(SONAR|JIRA|GOCD|AUDIT|DORA)_.*"));
    env.put("AUDIT_CP", System.getProperty("java.class.path"));
    env.put("JAVA_HOME", System.getProperty("java.home"));
    env.put("AUDIT_MAPPING", mapping.toString().replace(File.separatorChar, '/'));
    env.put("PUBLIC_DIR", tmp.resolve("public").toString().replace(File.separatorChar, '/'));
    env.put("GITLAB_URL", gitlab.url());
    env.put("GITLAB_APP_TOKEN", "glpat-test");
    Path log = tmp.resolve("log");
    script.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();
    return Files.readString(log, StandardCharsets.UTF_8);
  }

  private Path folder(String file) {
    return tmp.resolve("public/projets/group/app").resolve(file);
  }

  @Test
  void aProjectTheReportMeasuredIsNotMeasuredAgain() throws Exception {
    Path report = data("pratiques.csv", "path;ci_sonar\ngroup/app;true\n");
    try (GitlabFake gitlab = new GitlabFake()) {
      gitlab.byPath(project(false));

      String output = build(gitlab);

      assertThat(output).contains("pratiques=presentes").doesNotContain("GitlabActivityAudit");
      // dora.html is in projets/group/app/dora/: four folders below the pages.
      assertThat(output).contains("DoraProject: group/app (the pages at ../../../../)");
      assertThat(folder("pratiques.csv")).doesNotExist();
      assertThat(report).hasContent("path;ci_sonar\ngroup/app;true\n");
    }
  }

  @Test
  void anAbsentProjectIsMeasuredAndTheMissingSonarAccessIsReported() throws Exception {
    Path report = data("pratiques.csv", "path;ci_sonar\ngroup/other;true\n");
    try (GitlabFake gitlab = new GitlabFake()) {
      gitlab.byPath(project(false)).commits(7, List.of());

      String output = build(gitlab);

      assertThat(output).contains("Sonar not read").doesNotContain("CrossAudit:");
      assertThat(folder("pratiques.csv")).exists();
      assertThat(folder("manifest.json"))
          .content(StandardCharsets.UTF_8)
          .contains("\"pratiques.csv\"", "\"Sonar\"");
      assertThat(report).hasContent("path;ci_sonar\ngroup/other;true\n");
    }
  }

  @Test
  void anEmptyRepositoryKeepsTheInventoryThatSaysWhy() throws Exception {
    try (GitlabFake gitlab = new GitlabFake()) {
      gitlab.byPath(project(true));

      String output = build(gitlab);

      assertThat(output).contains("Nothing to measure in group/app");
      assertThat(folder("inventaire.csv")).exists();
      assertThat(folder("manifest.json"))
          .content(StandardCharsets.UTF_8)
          .doesNotContain("\"GitlabActivityAudit\"");
    }
  }
}
