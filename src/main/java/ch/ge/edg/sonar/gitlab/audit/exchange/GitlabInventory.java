package ch.ge.edg.sonar.gitlab.audit.exchange;

import java.util.Set;

/** inventaire.csv de GitlabActivityAudit, tel que le croisement le relit. */
public final class GitlabInventory {

  public static final String ID = Columns.named("id");
  public static final String PATH = Columns.named("path");
  public static final String NAME = Columns.named("name");
  public static final String LAST_ACTIVITY_AT = Columns.named("last_activity_at");
  public static final String SELECTED = Columns.named("selectionne");

  public static final String EXCLUDED = Columns.named("exclu");

  /**
   * Les motifs d'exclusion posés dès l'inventaire, avant tout compte de commits : le dépôt est
   * écarté parce qu'il est de ceux qu'on n'audite pas, pas parce qu'il est calme. Les autres motifs
   * (inactif, sous le plancher) disent seulement qu'il ne travaille pas assez.
   */
  public static final String EXCLUSION_LIST = Columns.named("liste d'exclusion");

  public static final String ARCHIVED = Columns.named("archivé");
  public static final String EMPTY = Columns.named("dépôt vide");
  public static final String MIRROR = Columns.named("miroir");
  public static final String UNDIVERGED_FORK = Columns.named("fork non divergé");
  public static final String NO_DEFAULT_BRANCH = Columns.named("sans branche par défaut");

  public static final Set<String> SET_ASIDE_AT_INVENTORY =
      Set.of(EXCLUSION_LIST, EMPTY, MIRROR, UNDIVERGED_FORK, NO_DEFAULT_BRANCH);

  private GitlabInventory() {}
}
