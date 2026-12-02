package ch.ge.edg.sonar.gitlab.audit.cli.jiraextract;

import static ch.ge.edg.sonar.gitlab.audit.testing.JiraFixtures.json;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class ProcessFieldsTest {

  @Test
  void theSprintAndPointsFieldsAreFoundByTheirSchemaNotTheirId() {
    FieldSelection f =
        FieldSelection.forProcess(
            json(
                """
                [{"id":"customfield_1","name":"Sprint","custom":true,
                  "schema":{"type":"array","custom":"com.pyxis.greenhopper.jira:gh-sprint"}},
                 {"id":"customfield_2","name":"Story point estimate","custom":true,
                  "schema":{"type":"number","custom":"com.pyxis.greenhopper.jira:jsw-story-points"}},
                 {"id":"customfield_3","name":"Story Points","custom":true,
                  "schema":{"type":"number","custom":"com.atlassian.jira.plugin.system.customfieldtypes:float"}},
                 {"id":"customfield_4","name":"Epic Link","custom":true,
                  "schema":{"type":"any","custom":"com.pyxis.greenhopper.jira:gh-epic-link"}}]
                """));
    assertThat(f.searchFields())
        .endsWith("parent,customfield_4,customfield_1,customfield_2")
        .doesNotContain("customfield_3");
  }

  @Test
  void aNumericFieldNamedStoryPointsIsTheFallback() {
    FieldSelection f =
        FieldSelection.forProcess(
            json(
                "[{\"id\":\"customfield_3\",\"name\":\"Story Points\",\"custom\":true,"
                    + "\"schema\":{\"type\":\"number\",\"custom\":\"x:float\"}}]"));
    assertThat(f.searchFields()).endsWith("parent,customfield_3");
  }

  @Test
  void missingFieldsAreSaidAndLeaveEmptyColumns() {
    FieldSelection f = FieldSelection.forProcess(json("[]"));
    assertThat(f.describe())
        .containsExactly(
            "Champ Sprint : introuvable (colonne vide)",
            "Champ points d'estimation : introuvable (colonne vide)",
            "Champ Epic Link : introuvable (colonne vide)");
    assertThat(f.cells(json("{\"customfield_1\":[\"x\"]}"))).containsExactly("", "0", "");
    assertThat(f.headers()).containsExactly("points", "nb_sprints", "sprint_ids");
  }

  @Test
  void pointsKeepTheirDecimalsWithACommaAndDropAFinalZero() {
    FieldSelection f =
        FieldSelection.forProcess(
            json(
                "[{\"id\":\"p\",\"name\":\"Story Points\",\"custom\":true,"
                    + "\"schema\":{\"type\":\"number\",\"custom\":\"x:float\"}}]"));
    assertThat(f.cells(json("{\"p\":3.0}")).get(0)).isEqualTo("3");
    assertThat(f.cells(json("{\"p\":0.5}")).get(0)).isEqualTo("0,5");
    assertThat(f.cells(json("{\"p\":null}")).get(0)).isEmpty();
  }
}
