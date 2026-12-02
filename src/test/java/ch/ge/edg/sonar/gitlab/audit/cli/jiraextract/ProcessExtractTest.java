package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer.Request;
import ch.ge.edg.sonar.gitlab.audit.testing.FakeHttpServer.Response;
import ch.ge.edg.sonar.gitlab.audit.testing.JiraFixtures;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ProcessExtractTest {

  private static final ZoneId ZURICH = ZoneId.of("Europe/Zurich");
  private static final Clock MARCH_25 = Clock.fixed(Instant.parse("2026-03-25T12:00:00Z"), ZURICH);
  private static final String BOM = String.valueOf((char) 0xFEFF);

  @TempDir Path dir;

  private Cli.Result run(FakeHttpServer jira, String... extra) {
    List<String> args =
        new ArrayList<>(
            List.of(
                "--url",
                jira.url(),
                "--token",
                "tok",
                "--process",
                "--min-active",
                "2",
                "--no-raw",
                "--out-dir",
                dir.resolve("out").toString()));
    args.addAll(List.of(extra));
    return Cli.run(MARCH_25, JiraExtract::new, args.toArray(String[]::new));
  }

  private String file(String name) throws IOException {
    return Files.readString(dir.resolve("out").resolve(name), StandardCharsets.UTF_8);
  }

  @Test
  void oneSearchForEveryProjectAsksTheProcessFieldsFoundByTheirSchema() {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      Cli.Result r = run(jira);
      assertThat(r.exitCode()).isZero();
      Request q = jira.requests("/rest/api/2/search").get(0);
      assertThat(q.param("jql"))
          .isEqualTo(
              "(created >= -90d OR resolved >= -90d OR statusCategory = \"In Progress\")"
                  + " ORDER BY key ASC");
      assertThat(q.param("maxResults")).isEqualTo("1000");
      assertThat(q.param("fields"))
          .isEqualTo(
              "project,issuetype,status,created,resolutiondate,resolution,fixVersions,parent,"
                  + "customfield_10100,customfield_10300,customfield_10400");
      assertThat(q.param("expand")).isNull();
      assertThat(r.err().lines())
          .contains(
              "Champ Sprint : customfield_10300",
              "Champ points d'estimation : customfield_10400",
              "Champ Epic Link : customfield_10100");
      assertThat(jira.requests())
          .allSatisfy(x -> assertThat(x.method()).isEqualTo("GET"))
          .noneMatch(x -> x.path().contains("/changelog"));
    }
  }

  @Test
  void ticketsCarryPointsSprintCountAndSprintIds() throws IOException {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      run(jira);
      String csv = file("jira-tickets.csv");
      assertThat(csv.lines().findFirst().orElseThrow())
          .endsWith("labels;parent;epic;points;nb_sprints;sprint_ids");
      assertThat(csv)
          .contains(
              "ABC-10;ABC;Story;N;Closed;done;;Fixed;2026-02-24 09:00:00;;;2026-03-12 12:00:00;;"
                  + "16,1;;;;1.2.0;;;;ABC-100;5;2;7|8\r\n")
          .contains("ABC-11;ABC;Bug;N;Closed;done;;Fixed;")
          .contains(";;;2,5;1;9\r\n")
          .contains(
              "ABC-12;ABC;Task;N;In Progress;indeterminate;;;2026-03-10 09:00:00;;;;;;;;;;;;;;;0;\r\n");
    }
  }

  @Test
  void onlyActiveProjectsGetBoardsVersionsAndTheirSprintsCompleted() throws IOException {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      Cli.Result r = run(jira);
      assertThat(r.err().lines())
          .contains(
              "2 projet(s) actif(s) sur 3 (au moins 2 tickets créés ou résolus en 90 jours) : ABC, XYZ",
              "versions de XYZ : introuvable (ou masqué faute de droit)");
      assertThat(jira.requests("/rest/agile/1.0/board"))
          .extracting(q -> q.param("projectKeyOrId"))
          .containsExactly("ABC", "XYZ");
      assertThat(jira.requests("/rest/api/2/project/QUIET/versions")).isEmpty();
      assertThat(file("jira-projets.csv"))
          .isEqualTo(
              BOM
                  + "projet;type_tableau;tableaux;remarque\r\n"
                  + "ABC;scrum;Tableau ABC;\r\n"
                  + "XYZ;kanban;Flux XYZ;\r\n");
      // Sprint 9's dates are missing in the field: the scrum board's two pages complete it.
      assertThat(jira.requests("/rest/agile/1.0/board/3/sprint")).hasSize(2);
      assertThat(jira.requests("/rest/agile/1.0/board/4/sprint")).isEmpty();
      assertThat(file("jira-sprints.csv"))
          .isEqualTo(
              BOM
                  + "sprint_id;sprint;etat;debut_le;fin_le;termine_le;tableau;source\r\n"
                  + "7;Sprint 7;closed;2026-02-23 09:00:00;2026-03-06 17:00:00;"
                  + "2026-03-06 16:30:00;3;agile\r\n"
                  + "8;Sprint 8;active;2026-03-09 09:00:00;2026-03-20 17:00:00;;3;agile\r\n"
                  + "9;Sprint 9, avec virgule;future;2026-03-23 09:00:00;2026-04-03 17:00:00;;3;"
                  + "agile\r\n");
    }
  }

  @Test
  void withoutJiraSoftwareTheBoardTypeIsUnknownAndTheReasonIsWritten() throws IOException {
    try (FakeHttpServer jira = new FakeHttpServer()) {
      jira.on("/rest/agile/1.0/board", q -> Response.status(404, "{}"));
      JiraFixtures.serve(jira);
      jira.json("/rest/api/2/search", JiraFixtures.readProcess("search-process.json"));
      Cli.Result r = run(jira);
      assertThat(r.exitCode()).isZero();
      assertThat(r.err().lines())
          .contains("tableaux de ABC : introuvable (ou masqué faute de droit)");
      assertThat(file("jira-projets.csv"))
          .contains("ABC;inconnu;;introuvable (ou masqué faute de droit)\r\n");
      // The sprints seen in the tickets are still listed, from the field alone.
      assertThat(file("jira-sprints.csv")).contains("7;Sprint 7;CLOSED;").contains(";champ\r\n");
    }
  }

  @Test
  void historyReadsTheChangelogOfActiveProjectsOnlyAndWritesTransitions() throws IOException {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      Cli.Result r = run(jira, "--history");
      assertThat(r.exitCode()).isZero();
      Request h = jira.requests("/rest/api/2/search").get(1);
      assertThat(h.param("jql"))
          .isEqualTo(
              "project in (\"ABC\",\"XYZ\") AND (resolved >= -90d OR statusCategory = \"In Progress\")"
                  + " ORDER BY key ASC");
      assertThat(h.param("fields")).isEqualTo("status");
      assertThat(h.param("expand")).isEqualTo("changelog");
      assertThat(h.param("maxResults")).isEqualTo("100");
      assertThat(file("jira-transitions.csv"))
          .startsWith(BOM + "cle;le;de;vers;categorie_vers\r\n")
          .contains("ABC-10;2026-03-05 09:00:00;In Progress;Closed;done\r\n")
          .contains("ABC-10;2026-03-06 09:00:00;Closed;Reopened;new\r\n")
          .contains("XYZ-1;2026-03-03 09:00:00;Open;In Progress;indeterminate\r\n");
    }
  }

  @Test
  void withoutHistoryThereIsNoTransitionsFileAndNeverUpdated() {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      run(jira);
      assertThat(dir.resolve("out/jira-transitions.csv")).doesNotExist();
      assertThat(jira.requests("/rest/api/2/search")).hasSize(1);
      assertThat(jira.requests()).noneMatch(q -> q.target().contains("updated"));
    }
  }

  @Test
  void historyAndMinActiveNeedProcess() {
    try (FakeHttpServer jira = JiraFixtures.process()) {
      Cli.Result r =
          Cli.run(
              MARCH_25,
              JiraExtract::new,
              "--url",
              jira.url(),
              "--token",
              "t",
              "--activity",
              "--history");
      assertThat(r.exitCode()).isEqualTo(2);
      assertThat(r.err()).isEqualTo("Arrêt : --history demande --process\n");
    }
  }
}
