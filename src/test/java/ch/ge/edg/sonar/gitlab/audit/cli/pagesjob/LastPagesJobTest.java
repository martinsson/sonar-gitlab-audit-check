package ch.ge.edg.sonar.gitlab.audit.cli.pagesjob;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer.Response;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class LastPagesJobTest {

  /** The path as sent: the slash of group/audit stays encoded. */
  private static final String JOBS = "/api/v4/projects/group%2Faudit/jobs";

  private final FakeHttpServer gitlab = new FakeHttpServer();

  @AfterEach
  void stop() {
    gitlab.close();
  }

  private Cli.Result run() {
    return Cli.run(
        LastPagesJob::new,
        "--url",
        gitlab.url(),
        "--token",
        "t",
        "--project",
        "group/audit",
        "--branch",
        "main");
  }

  private void jobs(String... pages) {
    gitlab.on(
        JOBS,
        r -> {
          int page = Integer.parseInt(String.valueOf(r.param("page")));
          return Response.json(page <= pages.length ? pages[page - 1] : "[]");
        });
  }

  private static String job(int id, String name, String ref) {
    return "{\"id\":" + id + ",\"name\":\"" + name + "\",\"ref\":\"" + ref + "\"}";
  }

  @Test
  void takesTheLatestPagesJobOfTheBranchEvenBehindNewerPipelines() {
    jobs(
        "[" + job(9, "verify-full", "main") + "," + job(8, "pages", "other") + "]",
        "[" + job(7, "pages:deploy", "main") + "," + job(6, "pages", "main") + "]",
        "[" + job(5, "pages", "main") + "]");

    Cli.Result result = run();

    assertThat(result.exitCode()).isZero();
    assertThat(result.out()).isEqualTo("6\n");
    assertThat(gitlab.requests()).extracting(r -> r.param("scope")).containsOnly("success");
  }

  @Test
  void saysThereIsNoSiteWhenNoPagesJobEverSucceeded() {
    jobs("[" + job(9, "verify-full", "main") + "]");

    Cli.Result result = run();

    assertThat(result.exitCode()).isEqualTo(3);
    assertThat(result.out()).isEmpty();
  }

  @Test
  void aRefusedListIsAFailureNotAnEmptySite() {
    gitlab.on(JOBS, r -> Response.status(403, "{\"message\":\"403 Forbidden\"}"));

    Cli.Result result = run();

    assertThat(result.exitCode()).isEqualTo(1);
    assertThat(result.err()).contains("group/audit", "403", "read_api");
  }

  @Test
  void aLoginPageIsAFailureNotAnEmptySite() {
    gitlab.on(JOBS, r -> new Response(200, "<html>", Map.of("Content-Type", "text/html")));

    assertThat(run().exitCode()).isEqualTo(1);
  }

  @Test
  void needsAToken() {
    Cli.Result result =
        Cli.run(
            LastPagesJob::new,
            "--url",
            gitlab.url(),
            "--project",
            "group/audit",
            "--branch",
            "main");

    assertThat(result.exitCode()).isEqualTo(2);
    assertThat(gitlab.requests()).isEqualTo(List.of());
  }
}
