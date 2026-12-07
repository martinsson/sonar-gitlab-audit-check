package ch.ge.edg.sonar.gitlab.audit.runtime;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Les URL des instances gardées dans un fichier, des lignes {@code NOM=valeur}. Il complète
 * l'environnement : une variable déjà renseignée l'emporte. Seules les URL du catalogue {@link Env}
 * y sont lues, jamais un jeton. ci/tools.sh lit le même fichier pour les scripts.
 */
final class InstancesFile {

  static final String NAME = "instances.env";

  private InstancesFile() {}

  /** L'environnement, complété des URL de {@code file} ; tel quel sans fichier. */
  static Map<String, String> complete(Map<String, String> env, Path file, PrintStream err) {
    Map<String, String> out = new HashMap<>(env);
    int number = 0;
    for (String line : lines(file, err)) {
      number++;
      if (line.isEmpty() || line.startsWith("#")) continue;
      int equals = line.indexOf('=');
      String name = equals < 0 ? "" : line.substring(0, equals).strip();
      if (!isUrl(name)) {
        // Le numéro seul : ce qui est écrit là peut être un jeton posé par erreur.
        err.println(file + ", ligne " + number + " ignorée : seules les URL des instances.");
        continue;
      }
      String value = line.substring(equals + 1).strip();
      if (!value.isEmpty() && out.getOrDefault(name, "").isBlank()) out.put(name, value);
    }
    return out;
  }

  /** Les lignes du fichier, sans leurs blancs de bord ; aucune sans fichier. */
  private static List<String> lines(Path file, PrintStream err) {
    if (!Files.isRegularFile(file)) return List.of();
    try {
      return Files.readAllLines(file, StandardCharsets.UTF_8).stream().map(String::strip).toList();
    } catch (IOException e) {
      err.println(file + " illisible, ignoré : " + e);
      return List.of();
    }
  }

  private static boolean isUrl(String name) {
    return name.endsWith("_URL")
        && Arrays.stream(Env.values()).anyMatch(e -> e.variable().equals(name));
  }
}
