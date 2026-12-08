/*
 * La frontière entre les données et l'affichage. Les graphiques, la fiche d'un projet, les mesures
 * et les signaux Jira ne lisent que le modèle de domaine décrit ici, jamais un fichier : ni nom de
 * colonne, ni virgule décimale, ni O/N, ni format de date. Une seule classe sait d'où viennent les
 * données, CsvSource (source-csv.js) ; le jour où elles viendront d'une API, c'est une autre classe
 * qui tient ce contrat et la ligne tout en bas de ce fichier qui change, aucune vue.
 *
 * ── Le contrat (DataSource) ─────────────────────────────────────────────────────────────────
 *   get()            le modèle ci-dessous, un nouvel objet après chaque chargement
 *   changed          fonction que la source appelle quand le modèle a changé (les vues la posent)
 *   datasets()       les jeux de données connus, chargés ou non : [{ kind, label, short, cmd, quiet,
 *                    loaded, name, count }] ; dataset(kind), label(kind) et short(kind) en lisent un.
 *                    `label` et `short` sont du texte pour l'utilisateur (un nom de fichier pour une
 *                    source de fichiers, « le croisement » pour une API), `cmd` dit comment produire le jeu
 *   load(files)      donne des fichiers à lire ; autoload({ fill }) va chercher ceux que le déploiement
 *                    publie et rend leur provenance, ou null. `fill` : les analyses ciblées complètent
 *                    les inventaires, sans jamais remplacer une ligne du rapport d'ensemble ; bindUi(input, zone) branche le sélecteur et
 *                    le glisser-déposer. Une source sans fichiers les laisse vides, ou ne les fournit pas
 *   instances()      les adresses que les liens d'un projet demandent (links.js), null si inconnues :
 *                    { gitlabUrl, sonarUrl, pipelineUrl } ; pipelineUrl est le formulaire « nouveau
 *                    pipeline » du projet de l'audit (ci/audit-pages.yml). Connues avant que load()
 *                    n'appelle changed(), pour que les vues aient leurs liens dès le premier dessin
 *   projectAnalyses()  facultatif : les analyses ciblées, connues avant que autoload() n'appelle
 *                    changed() : [{ path, jira, generated, pipeline, failed: [outil], files: [{ name, url }] }]
 *
 * ── Le modèle : ce que get() rend ───────────────────────────────────────────────────────────
 * Les nombres sont des number, les instants des millisecondes (Date.now()), les booléens des
 * boolean, l'absent est null : une cellule vide n'est jamais 0 ni ''. Un jeu non chargé est null.
 * Les noms sont en anglais (camelCase), sauf le vocabulaire de l'appariement que la fiche emploie
 * déjà en français : projet, confiance, methode.
 *
 *   sonar        [SonarProject]    l'inventaire Sonar : un projet par ligne
 *   gitlab       [GitlabProject]   l'inventaire GitLab : un projet par ligne
 *   pratiques    [Practices]       les pratiques des projets GitLab retenus
 *   croisement   [CrossRow]        un projet GitLab (pratiques) face à son projet Sonar, apparié ou non
 *   appariement  [Pairing]         les appariements corrigés à la main
 *   etendu       [ExtendedPairing] chaque projet Sonar face à tout GitLab
 *   gitlabSansSonar [GitlabSansSonar] les dépôts GitLab actifs qu'aucun projet Sonar ne désigne sûrement
 *   sonarSansGitlab [SonarSansGitlab] les projets Sonar qu'aucun dépôt GitLab ne porte sûrement
 *   historique   [SonarPoint]      une analyse Sonar d'un projet : la série des tendances
 *   jira         { tickets, sprints, transitions, versions, boards } ou null sans tickets ;
 *                sprints, transitions, versions, boards valent null quand leur fichier manque
 *   structure    { file, parsed } : la structure facultative des projets Jira (jira-structure.js)
 *
 * SonarProject (aussi croisement[].sonar, null quand rien n'est apparié ; les champs que la source
 * ne donne pas valent null)
 *   key name analysisDate(ms) daysSinceAnalysis branch isMainBranch(bool) mainBranchAnalysisDate(ms)
 *   alertStatus ('OK' 'ERROR' 'WARN') ncloc files complexity cognitiveComplexity commentLinesDensity
 *   duplicatedLinesDensity newDuplicatedLinesDensity coverage lineCoverage branchCoverage newCoverage
 *   linesToCover uncoveredLines tests testFailures testErrors skippedTests testSuccessDensity
 *   sqaleIndex sqaleDebtRatio sqaleRating bugs vulnerabilities codeSmells violations reliabilityRating
 *   securityRating securityHotspots securityHotspotsReviewed newLines newViolations newBugs
 *   newVulnerabilities newCodeSmells alm almRepository(texte : l'id du projet GitLab) links
 *   trendAnalyses trendDays violationsSlopePerMonth violationsPerKlocSlopePctPerMonth
 *   debtRatioSlopePctPerMonth
 * GitlabProject
 *   id(texte) path name namespace defaultBranch visibility createdAt(ms) lastActivityAt(ms)
 *   archived fork mirror(bool) totalCommits repoSize(octets) bucket lastCommit(ms) commitsWindow
 *   commitsBots authorsWindow mergeCommits reverts activeDays commitsPerWeek truncated(bool)
 *   excluded(motif d'exclusion, null = retenu dans l'entonnoir) filterLeak(bool) selected(bool)
 *   selectionReason
 * Practices (aussi croisement[].gitlab, jamais null, champs absents à null)
 *   path selectionReason bucket commitsWindow authorsWindow branchProtected pushLocked(bool)
 *   mergedMrs medianMergeDays selfMerged notesPerMr approvalSample approvedShare(0 à 1) selfApprovals
 *   pipelines successRate(0 à 1) redIncidents greenRecoveryHours unresolvedRed(bool) environments
 *   deployments doraUnavailable ciSonar ciSecurity(bool) sonarKey sonarKeySource files(liste des
 *   fichiers repérés, ou null) id windowDays linesChanged linesCommits linesTruncated(bool) pomKey
 *   pomName
 * CrossRow
 *   projet(chemin GitLab) methode confiance('exact' 'derived' 'manuel' 'suggestion' 'none' 'rejete')
 *   candidatNom scoreNom secondNom rejetNom nomsLibre issuesParKlocModifie issuesParCommit
 *   sonar(SonarProject ou null) gitlab(Practices)
 * Pairing : gitlabPath sonarKey confiance methode
 * ExtendedPairing : sonarKey sonarName gitlabPath gitlabId methode confiance score otherCandidates
 *   reason sonarKeysOnProject inSelection(bool) commitsWindow lastActivityAt(ms) excluded
 *   analysisDate(ms) ncloc
 * GitlabSansSonar : gitlabPath gitlabId commitsWindow authorsWindow lastActivityAt(ms) lastCommit(ms)
 *   inSelection(bool : la CI et le pom ont été lus) ciSonar(bool) keyRead(clé Sonar de la CI ou du pom)
 *   candidate(projet Sonar probable, non sûr) reason fork(bool) excluded linesChanged
 * SonarSansGitlab : sonarKey sonarName state('introuvable' 'suggestion à confirmer' 'dépôt exclu') reason
 *   gitlabCandidate methode confiance score otherCandidates analysisDate(ms) daysSinceAnalysis ncloc alm
 *   almRepository
 * SonarPoint : key date(ms) violations ncloc sqaleDebtRatio
 * JiraTicket : key projet type subtask(bool) status statusCategory ('new' 'indeterminate' 'done')
 *   created finished resolved(ms) cycleDays resolutionDays points epic parent sprintIds([texte],
 *   jamais null) fixVersions([texte]). `jira.tickets.process` dit si les sprints, les points et les
 *   versions ont été lus : sans eux ces champs sont vides parce qu'on ne les a pas lus, non parce
 *   qu'il n'y en a pas.
 * JiraSprint : id(texte) name state('active' 'closed' 'future', minuscules) start end complete(ms)
 * JiraTransition : key at(ms) from to category
 * JiraVersion : projet name released(bool) date(ms)
 * JiraBoard : projet board('scrum' 'kanban'…, null si inconnu)
 *
 * ── Brancher une autre source (une API, du JSON, une base) ──────────────────────────────────
 * 1. Écrire une classe qui tient le contrat : get() rend le modèle ci-dessus, typé et sans noms de
 *    colonnes ; datasets() décrit ce qu'elle sait fournir ; elle appelle `this.changed()` quand le
 *    modèle change. Lire, typer, nommer : tout cela reste dans cette classe.
 * 2. Remplacer la dernière ligne de ce fichier : `const source = new MaSource(...)`, et charger son
 *    script avant celui-ci dans index.html et projet.html.
 * 3. Rien d'autre : les vues ne savent pas qui les nourrit. Ajouter un champ au modèle, c'est
 *    l'ajouter ici (documentation), dans chaque source, puis dans la vue qui s'en sert.
 */

// Le choix de l'implémentation : une ligne.
const source = new CsvSource();
