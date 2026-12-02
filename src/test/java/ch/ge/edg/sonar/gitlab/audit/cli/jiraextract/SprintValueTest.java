package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import static ch.ge.edg.sonar.gitlab.audit.testing.JiraFixtures.json;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Objects;
import org.junit.jupiter.api.Test;

class SprintValueTest {

  private static final String DC =
      "com.atlassian.greenhopper.service.sprint.Sprint@1a2b3c[id=7,rapidViewId=3,state=CLOSED,"
          + "name=Sprint 7,startDate=2026-02-23T09:00:00.000+01:00,"
          + "endDate=2026-03-06T17:00:00.000+01:00,completeDate=2026-03-06T16:30:00.000+01:00,"
          + "activatedDate=2026-02-23T09:00:00.000+01:00,sequence=7,goal=<null>]";

  @Test
  void theDataCenterTextGivesIdNameStateBoardAndDates() {
    SprintValue s = Objects.requireNonNull(SprintValue.ofText(DC));
    assertThat(s.id()).isEqualTo(7);
    assertThat(s.name()).isEqualTo("Sprint 7");
    assertThat(s.state()).isEqualTo("CLOSED");
    assertThat(s.boardId()).isEqualTo(3L);
    assertThat(s.start()).isEqualTo(Instant.parse("2026-02-23T08:00:00Z"));
    assertThat(s.end()).isEqualTo(Instant.parse("2026-03-06T16:00:00Z"));
    assertThat(s.complete()).isEqualTo(Instant.parse("2026-03-06T15:30:00Z"));
  }

  @Test
  void aNameOrGoalWithCommasAndNullDatesAreRead() {
    SprintValue s =
        Objects.requireNonNull(
            SprintValue.ofText(
                "com.atlassian.greenhopper.service.sprint.Sprint@9[id=9,rapidViewId=3,state=FUTURE,"
                    + "name=Sprint 9, avec virgule,startDate=<null>,endDate=<null>,completeDate=<null>,"
                    + "sequence=9,goal=Finir, vite [vite]]"));
    assertThat(s.name()).isEqualTo("Sprint 9, avec virgule");
    assertThat(s.start()).isNull();
    assertThat(s.end()).isNull();
  }

  @Test
  void aTextWithoutAReadableIdIsIgnored() {
    assertThat(SprintValue.ofText("Sprint 7")).isNull();
    assertThat(SprintValue.ofText("Sprint@1[name=x]")).isNull();
    assertThat(SprintValue.ofText("Sprint@1[id=abc,name=x]")).isNull();
  }

  @Test
  void aFieldMixesDataCenterTextsAndCloudObjectsAndKeepsTheirOrder() {
    List<SprintValue> all =
        SprintValue.all(
            json(
                "[\""
                    + DC
                    + "\", {\"id\": 8, \"name\": \"Sprint 8\", \"state\": \"active\","
                    + " \"startDate\": \"2026-03-09T09:00:00.000+01:00\", \"boardId\": 3}, \"???\"]"));
    assertThat(all).extracting(SprintValue::id).containsExactly(7L, 8L);
    assertThat(all.get(1).start()).isEqualTo(Instant.parse("2026-03-09T08:00:00Z"));
    assertThat(all.get(1).end()).isNull();
    assertThat(SprintValue.all(null)).isEmpty();
    assertThat(SprintValue.all(json("null"))).isEmpty();
  }
}
