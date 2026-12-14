package ch.ge.edg.sonar.gitlab.audit;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer.Response;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** ci/archive-run.sh, its store ci/run-store-packages.sh, and what ci/tools.sh gives a manifest. */
class RunArchiveScriptTest {

  @TempDir Path tmp;

  private record Ran(int exit, String output) {}

  /** Git's bash on Windows, where the bare name finds the WSL launcher of System32 first. */
  private static final String BASH =
      File.separatorChar == '/' ? "bash" : "C:/Program Files/Git/bin/bash.exe";

  /** A path as a bash script takes it, Windows' included. */
  private static String forBash(Path path) {
    return path.toString().replace(File.separatorChar, '/');
  }

  private Path site(String folder) throws IOException {
    return site(folder, "");
  }

  /** A folder of the site, its manifest naming the pipeline that wrote it (empty: none). */
  private Path site(String folder, String pipeline) throws IOException {
    Path dir = Files.createDirectories(tmp.resolve("public").resolve(folder));
    Files.writeString(
        dir.resolve("manifest.json"),
        "{\n  \"generated\": \"2026-01-02T03:04:05Z\",\n  \"pipeline\": \"" + pipeline + "\"\n}\n");
    Files.writeString(dir.resolve("some.csv"), "a;b\n");
    return tmp.resolve("public");
  }

  /** A store that lists what it is handed. */
  private String listingStore() throws IOException {
    Path store = tmp.resolve("store.sh");
    Files.writeString(
        store,
        "store_save() { echo \"kind=$1 id=$2\"; (cd \"$3\" && find . -type f | LC_ALL=C sort); }\n");
    return forBash(store);
  }

  private Ran archive(Map<String, String> env) throws IOException, InterruptedException {
    ProcessBuilder script = new ProcessBuilder(BASH, "ci/archive-run.sh");
    script.environment().put("PUBLIC_DIR", forBash(tmp.resolve("public")));
    script.environment().put("CI_PIPELINE_ID", "42");
    script.environment().putAll(env);
    Path log = tmp.resolve("log");
    int exit = script.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();
    return new Ran(exit, Files.readString(log, StandardCharsets.UTF_8));
  }

  @Test
  void aWholeReportKeepsItsDataAndNotTheProjectFolders() throws Exception {
    site("data");
    site("projets/group/app");

    Ran ran = archive(Map.of("PAGES_RUN", "full", "RUN_STORE", listingStore()));

    assertThat(ran.exit()).isZero();
    assertThat(ran.output())
        .contains("kind=audit-report id=20260102T030405Z-42")
        .contains("./data/manifest.json", "./data/some.csv")
        .doesNotContain("projets");
  }

  @Test
  void aWholeReportAlsoKeepsTheProjectFoldersItsPipelineWroteEachAsItsOwnRun() throws Exception {
    String pipeline = "https://gitlab.example/audit/-/pipelines/42";
    site("data", pipeline);
    site("projets/group/listed", pipeline);
    site("projets/group/sub/other-listed", pipeline);
    site("projets/group/restored", "https://gitlab.example/audit/-/pipelines/41");

    Ran ran =
        archive(
            Map.of("PAGES_RUN", "full", "CI_PIPELINE_URL", pipeline, "RUN_STORE", listingStore()));

    assertThat(ran.exit()).isZero();
    assertThat(ran.output())
        .contains("kind=audit-report id=20260102T030405Z-42")
        .contains("kind=audit-project.group.listed id=20260102T030405Z-42")
        .contains("./projets/group/listed/some.csv")
        .contains("kind=audit-project.group.sub.other-listed id=20260102T030405Z-42")
        .doesNotContain("restored");
  }

  @Test
  void aProjectFolderThatCannotBeKeptDoesNotStopTheOthers() throws Exception {
    String pipeline = "https://gitlab.example/audit/-/pipelines/42";
    site("data", pipeline);
    site("projets/group/a", pipeline);
    site("projets/group/b", pipeline);
    Path store = tmp.resolve("failing-store.sh");
    Files.writeString(
        store, "store_save() { echo \"kind=$1\"; [ \"$1\" != audit-project.group.a ]; }\n");

    Ran ran =
        archive(
            Map.of("PAGES_RUN", "full", "CI_PIPELINE_URL", pipeline, "RUN_STORE", forBash(store)));

    assertThat(ran.exit()).isEqualTo(1);
    assertThat(ran.output()).contains("kind=audit-project.group.a", "kind=audit-project.group.b");
  }

  @Test
  void aProjectRunKeepsThatProjectAlone() throws Exception {
    site("data");
    site("projets/group/app");

    Ran ran =
        archive(
            Map.of(
                "PAGES_RUN", "project",
                "AUDIT_PROJECT", "/group/app/",
                "RUN_STORE", listingStore()));

    assertThat(ran.exit()).isZero();
    assertThat(ran.output())
        .contains("kind=audit-project.group.app id=20260102T030405Z-42")
        .contains("./projets/group/app/some.csv")
        .doesNotContain("./data/");
  }

  @Test
  void aSiteWithoutTheRunFails() throws Exception {
    Ran ran = archive(Map.of("PAGES_RUN", "full", "RUN_STORE", listingStore()));

    assertThat(ran.exit()).isEqualTo(1);
    assertThat(ran.output()).contains("Nothing to archive");
  }

  private Ran upload(FakeHttpServer gitlab, String visibility)
      throws IOException, InterruptedException {
    site("data");
    return archive(
        Map.of(
            "PAGES_RUN",
            "full",
            "CI_API_V4_URL",
            gitlab.url() + "/api/v4",
            "CI_PROJECT_ID",
            "7",
            "CI_JOB_TOKEN",
            "secret-job-token",
            "CI_PROJECT_VISIBILITY",
            visibility,
            "no_proxy",
            "127.0.0.1"));
  }

  @Test
  void theRunIsUploadedAsOneVersionOfAPackageWithTheJobToken() throws Exception {
    try (FakeHttpServer gitlab = new FakeHttpServer()) {
      gitlab.onPrefix("/api/v4/", r -> Response.status(201, "{}"));

      Ran ran = upload(gitlab, "private");

      assertThat(ran.exit()).isZero();
      assertThat(gitlab.requests())
          .singleElement()
          .satisfies(
              r -> {
                assertThat(r.method()).isEqualTo("PUT");
                assertThat(r.path())
                    .isEqualTo(
                        "/api/v4/projects/7/packages/generic/audit-report"
                            + "/20260102T030405Z-42/run.tar.gz");
                assertThat(r.header("job-token")).isEqualTo("secret-job-token");
              });
      assertThat(ran.output()).doesNotContain("secret-job-token");
    }
  }

  @Test
  void aRefusedUploadFailsTheJob() throws Exception {
    try (FakeHttpServer gitlab = new FakeHttpServer()) {
      gitlab.onPrefix("/api/v4/", r -> Response.status(403, "{}"));

      Ran ran = upload(gitlab, "private");

      assertThat(ran.exit()).isEqualTo(1);
      assertThat(ran.output()).containsPattern("Upload refused \\(HTTP 403, \\d+ bytes\\)");
    }
  }

  @Test
  void anInternalProjectKeepsItsRuns() throws Exception {
    try (FakeHttpServer gitlab = new FakeHttpServer()) {
      gitlab.onPrefix("/api/v4/", r -> Response.status(201, "{}"));

      Ran ran = upload(gitlab, "internal");

      assertThat(ran.exit()).isZero();
      assertThat(gitlab.requests()).hasSize(1);
    }
  }

  @Test
  void nothingIsUploadedFromAPublicProject() throws Exception {
    try (FakeHttpServer gitlab = new FakeHttpServer()) {
      Ran ran = upload(gitlab, "public");

      assertThat(ran.exit()).isEqualTo(1);
      assertThat(ran.output()).contains("this project is public");
      assertThat(gitlab.requests()).isEmpty();
    }
  }

  /** What a function of ci/tools.sh prints for one value. */
  private String tools(String function, String value) throws IOException, InterruptedException {
    Path log = tmp.resolve("log");
    // From a file: on Windows, Java loses the quotes inside an argument such as that of bash -c.
    Path script = tmp.resolve("call.sh");
    Files.writeString(script, ". ci/tools.sh\n" + function + " \"$VALUE\"\n");
    ProcessBuilder bash = new ProcessBuilder(BASH, forBash(script));
    bash.environment().put("VALUE", value);
    int exit = bash.redirectErrorStream(true).redirectOutput(log.toFile()).start().waitFor();
    assertThat(exit).isZero();
    return Files.readString(log, StandardCharsets.UTF_8);
  }

  @Test
  void anOptionThatLooksLikeACredentialIsNotRecorded() throws Exception {
    assertThat(tools("without_secrets", "--token abc")).isEqualTo("(masked)");
    assertThat(tools("without_secrets", "--max 5")).isEqualTo("--max 5");
  }

  @Test
  void aValueOnSeveralLinesStaysAValidJsonString() throws Exception {
    assertThat(tools("json_string", "--a\t\"b\"\n--c")).isEqualTo("\"--a \\\"b\\\" --c\"");
  }
}
