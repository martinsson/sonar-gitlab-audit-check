package ch.ge.edg.sonar.gitlab.audit.cli.sonaraudit;

import ch.ge.edg.sonar.gitlab.audit.runtime.Env;
import ch.ge.edg.sonar.gitlab.audit.runtime.FromEnv;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Option;

/** L'instance interrogée, et le projet témoin des tests d'endpoints. */
final class InstanceOptions {

  @FromEnv(Env.SONAR_URL)
  @Option(names = "--url", description = "URL de l'instance (SONAR_URL ou instances.env)")
  @Nullable String url;

  @FromEnv(Env.SONAR_TOKEN)
  @Option(names = "--token", description = "User token squ_...")
  @Nullable String token;

  @FromEnv(Env.SONAR_ORG)
  @Option(names = "--organization", description = "SonarQube Cloud")
  @Nullable String organization;

  @Option(names = "--project", description = "projet témoin (sinon : le premier visible)")
  @Nullable String project;
}
