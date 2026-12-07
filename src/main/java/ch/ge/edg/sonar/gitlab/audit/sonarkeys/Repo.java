package ch.ge.edg.sonar.gitlab.audit.sonarkeys;

import com.fasterxml.jackson.databind.JsonNode;

/** Un dépôt tel que la recherche de sa clé Sonar le désigne : ce que GitLab sait avant de lire. */
public record Repo(long id, String path, String name, String namespace, String defaultBranch) {

  /** Lu depuis un projet de l'API GitLab ; un champ absent reste vide. */
  public static Repo of(JsonNode project) {
    return new Repo(
        project.path("id").asLong(),
        project.path("path_with_namespace").asText(""),
        project.path("name").asText(""),
        project.path("namespace").path("full_path").asText(""),
        project.path("default_branch").asText(""));
  }
}
