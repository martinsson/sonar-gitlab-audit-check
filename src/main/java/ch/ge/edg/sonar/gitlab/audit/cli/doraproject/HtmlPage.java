package ch.ge.edg.sonar.gitlab.audit.cli.doraproject;

import static ch.ge.edg.sonar.gitlab.audit.cli.doraproject.Show.html;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * dora.html : une page autonome, sans script ni ressource externe, qui s'ouvre d'un double-clic.
 * Les quatre mesures en tête, puis les déploiements, les merge requests et les incidents dont elles
 * sont faites. Les données brutes sont aussi dans la page, en JSON, pour qui voudrait les
 * reprendre. Elle a l'allure des pages de viz/, dont elle lit les feuilles de style ; quand elle
 * est publiée avec elles (ci/build-project.sh), son bandeau mène aussi à la vue d'ensemble et à la
 * fiche du projet.
 */
final class HtmlPage {

  private final Snapshot s;
  private final Metrics m;
  private final ZoneId zone;
  private final @Nullable String siteRoot;
  private final Markup out = new Markup();

  private HtmlPage(Snapshot s, Metrics m, ZoneId zone, @Nullable String siteRoot) {
    this.s = s;
    this.m = m;
    this.zone = zone;
    this.siteRoot = siteRoot;
  }

  /** Chacune a sa ligne //FILES dans dora/DoraProject.java, pour le lancement par JBang. */
  static final List<String> STYLESHEETS = List.of("tokens.css", "pages.css", "dora.css");

  private static String style() {
    return STYLESHEETS.stream().map(HtmlPage::resource).collect(Collectors.joining());
  }

  private static String resource(String name) {
    try (InputStream in =
        Objects.requireNonNull(
            HtmlPage.class.getResourceAsStream(name), name + " absent du classpath")) {
      return new String(in.readAllBytes(), StandardCharsets.UTF_8);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /**
   * La page.
   *
   * @param m ses mesures
   * @param json l'instantané en JSON, glissé tel quel dans la page
   * @param siteRoot le chemin relatif de la page à la racine du site de viz/ (« ../../ »), ou null
   *     pour une page seule, sans liens vers le site
   */
  static String render(Snapshot s, Metrics m, String json, ZoneId zone, @Nullable String siteRoot) {
    return new HtmlPage(s, m, zone, siteRoot).page(json);
  }

  private String page(String json) {
    String path = s.project().path();
    out.line("<!doctype html>");
    out.line("<html lang=\"fr\"><head><meta charset=\"utf-8\">");
    out.line("<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">");
    out.line("<title>DORA " + html(path) + "</title>");
    out.line("<style>" + style() + "</style></head><body>");
    out.line("<header><div class=\"masthead\"><div class=\"wrap\">");
    nav(path);
    out.line("<h1>Mesures DORA</h1>");
    out.line(
        "<p class=\"project\"><a href=\""
            + html(s.project().webUrl())
            + "\" title=\"Le dépôt dans GitLab\">"
            + html(path)
            + "</a></p>");
    out.line(
        "<p>Du "
            + Show.day(s.from(), zone)
            + " au "
            + Show.day(s.to(), zone)
            + " ("
            + m.days()
            + " jours), extrait le "
            + Show.dateTime(s.to(), zone)
            + ".</p></div></div>");
    tiles();
    out.line("</header><main>");
    levels();
    new RulesSection(s, m, zone, out).write();
    deployments();
    if (s.fromMergeCommits()) mergeCommits();
    else mergeRequests();
    incidents();
    out.line(
        "<script type=\"application/json\" id=\"donnees\">"
            + json.replace("</", "<\\/")
            + "</script>");
    out.line("</main></body></html>");
    return out.toString();
  }

  /** Les pages du site, comme dans le bandeau de viz/ : la fiche est celle de ce projet. */
  private void nav(String path) {
    String root = siteRoot;
    if (root == null) return;
    out.line(
        "<nav class=\"pages\"><a href=\""
            + html(root)
            + "index.html\">Vue d'ensemble</a><a href=\""
            + html(root)
            + "projet.html#"
            + html(URLEncoder.encode("g:" + path, StandardCharsets.UTF_8).replace("+", "%20"))
            + "\">Fiche du projet</a><a href=\"dora.html\" aria-current=\"page\">Mesures DORA</a></nav>");
  }

  private void tiles() {
    out.line("<div class=\"wrap figures\">");
    tile(
        "Fréquence de déploiement",
        Show.tenths(m.perWeek()) + " / sem.",
        Bands.frequency(m.perWeek()),
        m.successes().size() + " déploiements réussis en " + m.days() + " jours");
    tile(
        "Délai de mise en production",
        Show.duration(m.leadTime()),
        Bands.leadTime(m.leadTime()),
        "médiane sur " + m.leads().size() + " " + m.leadTimeRule().unit());
    if (m.incidentsRead()) {
      tile(
          "Taux d'échec des changements",
          Show.percent(m.changeFailureRate()),
          Bands.failureRate(m.changeFailureRate()),
          m.failedChanges()
              + " déploiement(s) sur "
              + m.runs().size()
              + " suivi(s) d'un incident"
              + (m.failedRunRate() == null
                  ? ""
                  : " ; runs en échec : " + Show.percent(m.failedRunRate())));
      tile(
          "Temps de rétablissement",
          Show.duration(m.timeToRestore()),
          Bands.restore(m.timeToRestore()),
          "médiane sur "
              + m.recoveries().size()
              + " incident(s) résolu(s) sur "
              + s.incidents().size());
    } else {
      tile(
          "Taux d'échec des changements",
          Show.NONE,
          null,
          "pas de projet Jira : aucun incident lu");
      tile("Temps de rétablissement", Show.NONE, null, "pas de projet Jira : aucun incident lu");
    }
    out.line("</div>");
  }

  private void levels() {
    out.line(
        "<p class=\"note\">Niveaux du rapport DORA 2023, aux seuils du tableau de bord DORA"
            + " d'Apache DevLake : élite, haut, moyen, bas.</p>");
  }

  private void tile(String title, String value, Bands.@Nullable Band band, String detail) {
    String cls = band == null ? "" : " " + band.name();
    StringBuilder scale = new StringBuilder("<div class=\"scale\">");
    for (Bands.Band b : Bands.Band.values()) {
      scale.append(b == band ? "<span class=\"on" + cls + "\"></span>" : "<span></span>");
    }
    scale.append("</div>");
    out.line(
        "<div class=\"figure"
            + cls
            + "\"><h2>"
            + html(title)
            + "</h2><strong>"
            + html(value)
            + "</strong><span class=\"band"
            + cls
            + "\">"
            + (band == null ? "sans niveau" : "niveau " + html(band.label()))
            + "</span>"
            + scale
            + "<p>"
            + html(detail)
            + "</p></div>");
  }

  private void deployments() {
    List<Snapshot.Deployment> all = s.deployments();
    out.section("Déploiements (" + all.size() + ")");
    if (all.isEmpty()) out.empty("Aucun déploiement sur la période.");
    else deploymentRows(all);
    out.endSection();
  }

  private void deploymentRows(List<Snapshot.Deployment> all) {
    out.table("Date", "Run", "Résultat", "Embarqués", "Livrés", "Incidents qui suivent");
    for (Snapshot.Deployment d : all.reversed()) {
      List<Snapshot.Incident> after = m.links().incidentsAfter().getOrDefault(d, List.of());
      out.row(
          Markup.td(Show.dateTime(d.at(), zone)),
          "<td><a href=\""
              + html(d.url())
              + "\">"
              + html(s.deployName(d))
              + "</a>"
              + (d.forced() ? " (forcé)" : "")
              + "</td>",
          "<td class=\"" + d.outcome().name() + "\">" + html(d.outcome().label()) + "</td>",
          Markup.num(d.commits().size()),
          Markup.num(m.links().delivered().getOrDefault(d, List.of()).size()),
          Markup.td(String.join(", ", after.stream().map(Snapshot.Incident::key).toList())));
    }
    out.endTable();
    if (s.project().tags()) {
      out.line(
          "<p class=\"note\">Embarqués : les commits que le tag apporte depuis le tag de version"
              + " précédent, fusions et commits de CI compris. Livrés : ceux de ses"
              + " fonctionnalités, qui comptent dans le délai.</p>");
      return;
    }
    if (s.project().deploySource() == Snapshot.DeploySource.REACHED_MAIN) {
      out.line(
          "<p class=\"note\">Embarqués : les commits des "
              + (s.fromMergeCommits() ? "merges" : "merge requests")
              + " que la règle « atteint main » attribue au run ; GoCD n'en nomme pas. Livrés :"
              + " ceux mis en production pour la première fois.</p>");
      return;
    }
    out.line(
        "<p class=\"note\">Embarqués : les commits du projet que GoCD dit avoir embarqués."
            + " Livrés : ceux que nos règles lui attribuent, mis en production pour la première"
            + " fois.</p>");
  }

  /** Les commits de fusion de la branche par défaut : sans ouverture, donc sans revue. */
  private void mergeCommits() {
    List<Snapshot.MergeRequest> all = s.mergeRequests();
    out.section("Merges sur " + s.project().defaultBranch() + " (" + all.size() + ")");
    if (all.isEmpty()) out.empty("Aucun merge sur la branche par défaut pendant la période.");
    else mergeCommitRows(all);
    out.endSection();
  }

  private void mergeCommitRows(List<Snapshot.MergeRequest> all) {
    out.table("Merge", "Titre", "Auteur", "Fusionné", "En production", "Écriture", "Attente");
    for (Snapshot.MergeRequest mr : all.reversed()) {
      Snapshot.Deployment d = m.links().deployedBy().get(mr.iid());
      Instant deployed = d == null ? null : d.at();
      String sha = mr.shas().getFirst();
      out.row(
          "<td><a href=\""
              + html(mr.url())
              + "\">"
              + html(sha.substring(0, Math.min(8, sha.length())))
              + "</a></td>",
          "<td class=\"t\">" + html(mr.title()) + "</td>",
          Markup.td(mr.author()),
          Markup.td(Show.dateTime(mr.mergedAt(), zone)),
          Markup.td(Show.dateTime(deployed, zone)),
          Markup.td(Show.duration(Metrics.between(mr.firstCommitAt(), mr.mergedAt()))),
          Markup.td(Show.duration(Metrics.between(mr.mergedAt(), deployed))));
    }
    out.endTable();
    out.line(
        "<p class=\"note\">Écriture : du premier commit de la branche au merge. Attente : du merge à"
            + " la mise en production.</p>");
  }

  private void mergeRequests() {
    List<Snapshot.MergeRequest> all = s.mergeRequests();
    out.section("Merge requests fusionnées (" + all.size() + ")");
    if (all.isEmpty()) {
      out.empty("Aucune merge request fusionnée sur la branche par défaut pendant la période.");
    } else {
      mergeRequestRows(all);
    }
    out.endSection();
  }

  private void mergeRequestRows(List<Snapshot.MergeRequest> all) {
    out.table(
        "MR", "Titre", "Auteur", "Fusionnée", "En production", "Écriture", "Revue", "Attente");
    for (Snapshot.MergeRequest mr : all.reversed()) {
      Snapshot.Deployment d = m.links().deployedBy().get(mr.iid());
      Instant deployed = d == null ? null : d.at();
      out.row(
          "<td><a href=\"" + html(mr.url()) + "\">!" + mr.iid() + "</a></td>",
          "<td class=\"t\">" + html(mr.title()) + "</td>",
          Markup.td(mr.author()),
          Markup.td(Show.dateTime(mr.mergedAt(), zone)),
          Markup.td(Show.dateTime(deployed, zone)),
          Markup.td(Show.duration(Metrics.between(mr.firstCommitAt(), mr.createdAt()))),
          Markup.td(Show.duration(Metrics.between(mr.createdAt(), mr.mergedAt()))),
          Markup.td(Show.duration(Metrics.between(mr.mergedAt(), deployed))));
    }
    out.endTable();
    out.line(
        "<p class=\"note\">Écriture : du premier commit à l'ouverture. Revue : de l'ouverture à"
            + " la fusion. Attente : de la fusion à la mise en production.</p>");
  }

  private void incidents() {
    List<Snapshot.Incident> all = s.incidents();
    out.section("Incidents (" + all.size() + ")");
    if (all.isEmpty()) {
      out.empty(
          s.project().jiraProjects().isEmpty()
              ? "Pas de projet Jira donné : ni taux d'échec ni rétablissement."
              : "Aucun incident sur la période.");
    } else {
      incidentRows(all);
    }
    out.endSection();
  }

  private void incidentRows(List<Snapshot.Incident> all) {
    out.table("Clé", "Titre", "Type", "Créé", "Résolu", "Durée", "Après le déploiement");
    for (Snapshot.Incident i : all.reversed()) {
      Snapshot.Deployment d = m.links().precededBy().get(i.key());
      out.row(
          "<td><a href=\"" + html(i.url()) + "\">" + html(i.key()) + "</a></td>",
          "<td class=\"t\">" + html(i.title()) + "</td>",
          Markup.td(i.type()),
          Markup.td(Show.dateTime(i.createdAt(), zone)),
          Markup.td(Show.dateTime(i.resolvedAt(), zone)),
          Markup.td(Show.duration(Metrics.between(i.createdAt(), i.resolvedAt()))),
          Markup.td(d == null ? Show.NONE : s.deployName(d)));
    }
    out.endTable();
  }
}
