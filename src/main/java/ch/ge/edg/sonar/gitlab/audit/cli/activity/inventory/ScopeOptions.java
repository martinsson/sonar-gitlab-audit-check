package ch.ge.edg.sonar.gitlab.audit.cli.activity.inventory;

import ch.ge.edg.sonar.gitlab.audit.cli.shared.ExclusionsOption;
import java.nio.file.Path;
import org.jspecify.annotations.Nullable;
import picocli.CommandLine.Mixin;
import picocli.CommandLine.Option;

/** Le périmètre : quels projets l'inventaire lit, et lesquels il écarte d'office. */
public final class ScopeOptions {

  @Option(
      names = "--projects",
      order = 5,
      description =
          "fichier de chemins de projets, un par ligne (sinon : toute l'instance), pour un"
              + " essai rapide ; croisé avec Sonar, tout projet Sonar hors liste sort comme"
              + " introuvable dans GitLab")
  @Nullable Path projectsFile;

  @Option(
      names = "--only",
      order = 6,
      paramLabel = "<chemin>",
      description =
          "un seul projet (groupe/projet), mesuré quoi qu'il en soit : ni fraîcheur, ni plancher,"
              + " ni quotas, ni liste d'exclusion ; --projects ne se combine pas avec")
  @Nullable String only;

  public @Mixin ExclusionsOption exclusions = new ExclusionsOption();

  @Option(names = "--include-archived", order = 13, description = "inclure les projets archivés")
  boolean includeArchived;

  /** Vrai quand --only vise un projet : il se mesure sans passer par l'entonnoir. */
  public boolean targeted() {
    return only != null;
  }

  /** Vrai quand deux périmètres sont demandés à la fois. */
  public boolean contradictory() {
    return only != null && projectsFile != null;
  }
}
