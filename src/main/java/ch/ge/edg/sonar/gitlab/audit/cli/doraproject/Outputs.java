package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import java.io.IOException;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.ZoneId;
import java.util.function.Function;

/**
 * Les trois fichiers d'un instantané, et son résumé à l'écran.
 *
 * @param leadTimes le calcul du délai de mise en production ({@link LeadTimes#of} par défaut)
 * @param zone le fuseau dans lequel la page écrit ses dates
 */
record Outputs(Function<Snapshot, LeadTime> leadTimes, ZoneId zone) {

  void write(Snapshot s, Path dir, PrintStream out) throws IOException {
    Files.createDirectories(dir);
    String json = SnapshotFile.json(s);
    Metrics m = Metrics.of(s, leadTimes.apply(s));
    Files.writeString(dir.resolve(SnapshotFile.NAME), json + "\n", StandardCharsets.UTF_8);
    Files.writeString(
        dir.resolve("dora.html"), HtmlPage.render(s, m, json, zone), StandardCharsets.UTF_8);
    Files.writeString(
        dir.resolve(MiddlewareSql.NAME), MiddlewareSql.render(s), StandardCharsets.UTF_8);
    Summary.print(s, m, dir, out);
  }
}
