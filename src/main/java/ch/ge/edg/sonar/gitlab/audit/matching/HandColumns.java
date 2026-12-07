package ch.ge.edg.sonar.gitlab.audit.matching;

import ch.ge.edg.sonar.gitlab.audit.csv.Csv;
import ch.ge.edg.sonar.gitlab.audit.exchange.Mapping;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Les colonnes d'un appariement que le calcul ne produit pas (Jira, GoCD) : reprises telles quelles
 * quand le fichier est réécrit, par clé de gauche. Un fichier qui ne les a pas ne les gagne pas.
 */
record HandColumns(List<String> names, Map<String, List<String>> byLeft) {

  static final HandColumns NONE = new HandColumns(List.of(), Map.of());

  static HandColumns of(Csv.Table previous, String leftColumn) {
    List<String> names = Mapping.GIVEN_BY_HAND.stream().filter(previous::has).toList();
    Map<String, List<String>> byLeft = new HashMap<>();
    for (Csv.Row row : previous.rows()) {
      byLeft.put(row.str(leftColumn), names.stream().map(row::str).toList());
    }
    return new HandColumns(names, byLeft);
  }

  /** Les cellules de cette ligne, vides pour une ligne que le fichier ne connaissait pas. */
  List<String> cells(String left) {
    return byLeft.getOrDefault(left, names.stream().map(n -> "").toList());
  }
}
