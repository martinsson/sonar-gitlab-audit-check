package ch.ge.edg.sonar.gitlab.audit.sonarkeys;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PomTest {

  @Test
  void pomGivesGroupAndArtifactOfTheProjectItself() {
    Pom p =
        Pom.parse(
            "<?xml version=\"1.0\"?><project><modelVersion>4.0.0</modelVersion>"
                + "<groupId> ch.example </groupId><artifactId>alpha</artifactId>"
                + "<name>Alpha</name><build><plugins><plugin><groupId>x</groupId>"
                + "</plugin></plugins></build></project>");
    assertThat(p).isEqualTo(new Pom("ch.example:alpha", "ch.example:alpha", "Alpha"));
  }

  @Test
  void pomInheritsTheGroupFromItsParent() {
    assertThat(
            Pom.parse(
                "<project><parent><groupId>ch.parent</groupId><artifactId>p</artifactId>"
                    + "</parent><artifactId>child</artifactId></project>"))
        .isEqualTo(new Pom("ch.parent:child", "ch.parent:child", null));
  }

  @Test
  void pomWithPrefixedElementsIsRead() {
    assertThat(
            Pom.parse(
                "<m:project xmlns:m=\"urn:x\"><m:groupId>g</m:groupId>"
                    + "<m:artifactId>a</m:artifactId></m:project>"))
        .isEqualTo(new Pom("g:a", "g:a", null));
  }

  @Test
  void aPomPlaceholderIsNotAKey() {
    assertThat(
            Pom.parse(
                "<project><groupId>${org}</groupId><artifactId>a</artifactId>"
                    + "<name></name></project>"))
        .isEqualTo(new Pom(null, "${org}:a", null));
  }

  @Test
  void pomWithoutEnoughIsNothing() {
    assertThat(Pom.parse("<project><artifactId>a</artifactId></project>")).isNull();
    assertThat(Pom.parse("<project><parent/><artifactId>a</artifactId></project>")).isNull();
    assertThat(Pom.parse("<project><groupId>g</groupId><artifactId> </artifactId></project>"))
        .isNull();
    assertThat(Pom.parse("<settings><groupId>g</groupId><artifactId>a</artifactId></settings>"))
        .isNull();
    assertThat(Pom.parse("not xml")).isNull();
  }

  @Test
  void pomRefusesADoctype() {
    assertThat(
            Pom.parse(
                "<!DOCTYPE project [<!ENTITY g \"evil\">]><project><groupId>&g;</groupId>"
                    + "<artifactId>a</artifactId></project>"))
        .isNull();
  }

  @Test
  void ciFactsPreferTheUnresolvedKeyAsSource() {
    CiFacts f = new CiFacts();
    f.keySource = "ci/lint";
    assertThat(f.shownKeySource()).isEqualTo("ci/lint");
    f.unresolvedKey = "$K";
    assertThat(f.shownKeySource()).isEqualTo("variable non résolue : $K");
  }
}
