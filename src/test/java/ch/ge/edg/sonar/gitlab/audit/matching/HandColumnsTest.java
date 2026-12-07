package ch.ge.edg.sonar.gitlab.audit.matching;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** The Jira and GoCD keys survive the next matching run. */
class HandColumnsTest {

  @TempDir Path dir;

  private Csv.Table csv(String name, String... lines) throws IOException {
    Path f = dir.resolve(name);
    Files.writeString(f, String.join("\n", lines) + "\n", StandardCharsets.UTF_8);
    return Csv.read(f);
  }

  @Test
  void rewritingTheMappingKeepsTheKeysGivenByHand() throws IOException {
    Csv.Table gitlab = csv("gitlab.csv", "path,id,cle_sonar", "grp/app,1,app", "grp/new,2,");
    Csv.Table sonar = csv("sonar.csv", "key,name", "app,App", "gone,Gone");
    csv(
        "appariement.csv",
        "gauche_path,droite_key,methode,confiance,jira,gocd",
        "grp/app,app,clé lue dans la CI,exact,ABC,app-prod",
        "grp/outside,gone,saisi à la main,manuel,XYZ,");
    Path file = dir.resolve("appariement.csv");

    MappingFile.mapAndKeep(
        Spec.sonarGitlab(0.5, 0.1), gitlab, sonar, new MappingFile(file, true, false));

    Csv.Table kept = Csv.read(file);
    assertThat(kept.rows())
        .extracting(r -> r.str("gauche_path") + "|" + r.str("jira") + "|" + r.str("gocd"))
        .containsExactlyInAnyOrder("grp/app|ABC|app-prod", "grp/new||", "grp/outside|XYZ|");
  }
}
