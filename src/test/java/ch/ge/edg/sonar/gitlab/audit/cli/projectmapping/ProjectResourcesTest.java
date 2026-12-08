package ch.ge.edg.sonar.gitlab.audit.cli.projectmapping;

import static org.assertj.core.api.Assertions.assertThat;

import ch.ge.edg.sonar.gitlab.audit.testing.Cli;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ProjectResourcesTest {

  @TempDir Path dir;

  private Cli.Result run(String content, String project) throws IOException {
    Path mapping = Files.writeString(dir.resolve("mapping-projets.csv"), content);
    return Cli.run(
        ProjectResources::new, "--mapping", mapping.toString(), "--gitlab-project", project);
  }

  @Test
  void gathersTheValuesOfEveryLineOfTheProject() throws IOException {
    Cli.Result result =
        run(
            """
            gitlab;sonar;jira;gocd
            group/app;app-front;APP;app-prod
            Group/App;app-back;APP;app-batch-prod
            group/other;other;OTH;other-prod
            """,
            "group/app");

    assertThat(result.exitCode()).isZero();
    assertThat(result.out())
        .isEqualTo(
            "sonar=app-front,app-back\njira=APP\ngocd=app-prod,app-batch-prod\ndeploiement=\n");
    assertThat(result.err()).isEmpty();
  }

  @Test
  void saysAProjectIsNotListed() throws IOException {
    Cli.Result result = run("gitlab,sonar,jira,gocd\ngroup/app,,APP,\n", "group/absent");

    assertThat(result.exitCode()).isZero();
    assertThat(result.out()).isEqualTo("sonar=\njira=\ngocd=\ndeploiement=\n");
    assertThat(result.err()).contains("group/absent");
  }

  @Test
  void givesTheDeploymentStrategyOfTheProject() throws IOException {
    Cli.Result result =
        run(
            "gitlab,jira,gocd,deploiement\ngroup/app,,a-prod,reachable\ngroup/app,,b-prod,\n",
            "group/app");

    assertThat(result.out())
        .isEqualTo("sonar=\njira=\ngocd=a-prod,b-prod\ndeploiement=reachable\n");
  }

  @Test
  void refusesTwoStrategiesForOneProject() throws IOException {
    Cli.Result result =
        run("gitlab,jira,gocd,deploiement\ngroup/app,,,tags\ngroup/app,,,reachable\n", "group/app");

    assertThat(result.exitCode()).isEqualTo(2);
    assertThat(result.out()).isEmpty();
    assertThat(result.err()).contains("group/app", "tags,reachable");
  }

  @Test
  void refusesAFileWithoutTheColumns() throws IOException {
    Cli.Result result = run("path,key\ngroup/app,APP\n", "group/app");

    assertThat(result.exitCode()).isEqualTo(2);
    assertThat(result.out()).isEmpty();
    assertThat(result.err()).contains("gitlab");
  }
}
