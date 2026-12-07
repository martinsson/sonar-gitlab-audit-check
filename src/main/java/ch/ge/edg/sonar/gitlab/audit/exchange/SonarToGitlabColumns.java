package ch.ge.edg.sonar.gitlab.audit.exchange;

/** sonar-gitlab.csv de CrossAudit, relu par ProjectKeys : une ligne par projet Sonar. */
public final class SonarToGitlabColumns {

  public static final String SONAR_KEY = Columns.named("sonar_key");
  public static final String GITLAB_PATH = Columns.named("gitlab_path");
  public static final String METHOD = Columns.named("methode");
  public static final String CONFIDENCE = Columns.named("confiance");

  private SonarToGitlabColumns() {}
}
