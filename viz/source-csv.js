/*
 * CsvSource : la première source de données. Tout ce que le format des fichiers de l'audit a de
 * particulier est ici et nulle part ailleurs : Papa Parse, la reconnaissance de chaque fichier par
 * ses colonnes (les deux inventaires s'appellent inventaire.csv), les noms de colonnes, la virgule
 * décimale, O/N, « cellule vide = absent », les formats de date, le dépôt de fichiers (glisser,
 * choisir), le manifeste de GitLab Pages. Le reste de viz/ ne voit que le modèle décrit dans
 * source.js. Le contrat (get, changed, datasets, label, short, load, autoload, bindUi) et le mode
 * d'emploi pour brancher une autre source sont dans source.js.
 *
 * Page et Node : sans DOM sauf load, autoload et bindUi, donc `require('./source-csv.js')` marche
 * (voir source-csv.check.js).
 */

// ── Conversion d'une cellule ────────────────────────────────────────────────────────────────

/** Une cellule vide, ou absente, est null : jamais 0 ni « ». */
const csvEmpty = v => v === undefined || v === null || String(v).trim() === '';

const CsvCell = {
  /** Du texte, ou null pour une cellule vide. */
  str(v) { return csvEmpty(v) ? null : String(v); },

  /** Un nombre (virgule décimale comprise), ou null pour une cellule vide ou illisible. */
  num(v) {
    if (csvEmpty(v)) return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  },

  /** true pour true / oui / 1 / O, false pour toute autre valeur, null pour une cellule vide. */
  bool(v) {
    if (csvEmpty(v)) return null;
    return ['true', 'oui', '1', 'O'].includes(String(v).trim());
  },

  /**
   * Un instant en millisecondes, ou null. Lit « 2026-03-02 09:00:00 » (heure locale de l'extraction
   * Jira), « 2026-03-10 », « 2026-08-30T10:00:00+0200 » (Sonar) et l'ISO de GitLab.
   */
  time(v) {
    if (csvEmpty(v)) return null;
    const t = Date.parse(String(v).trim().replace(' ', 'T').replace(/([+-]\d\d)(\d\d)$/, '$1:$2'));
    return Number.isFinite(t) ? t : null;
  },

  /** Une liste (séparée par `sep`, par défaut « | »), ou null pour une cellule vide. */
  list(v, sep = '|') {
    if (csvEmpty(v)) return null;
    return String(v).split(sep).map(x => x.trim()).filter(Boolean);
  },
};

// ── Les colonnes de chaque fichier : [nom du modèle, colonne du CSV, type] ──────────────────

const CSV_TYPES = {
  s: CsvCell.str, n: CsvCell.num, b: CsvCell.bool, d: CsvCell.time,
  // les fichiers surveillés d'un dépôt, séparés par des espaces
  words: v => CsvCell.list(v, /\s+/),
};

/** Les mesures d'un projet Sonar : l'inventaire Sonar, et le côté sq_ du croisement. */
const CSV_SONAR = [
  ['key', 'key', 's'], ['name', 'name', 's'],
  ['analysisDate', 'analysisDate', 'd'], ['daysSinceAnalysis', 'days_since_analysis', 'n'],
  ['branch', 'branch', 's'], ['isMainBranch', 'is_main_branch', 'b'],
  ['mainBranchAnalysisDate', 'main_branch_analysisDate', 'd'], ['alertStatus', 'alert_status', 's'],
  ['ncloc', 'ncloc', 'n'], ['files', 'files', 'n'], ['complexity', 'complexity', 'n'],
  ['cognitiveComplexity', 'cognitive_complexity', 'n'], ['commentLinesDensity', 'comment_lines_density', 'n'],
  ['duplicatedLinesDensity', 'duplicated_lines_density', 'n'],
  ['newDuplicatedLinesDensity', 'new_duplicated_lines_density', 'n'],
  ['coverage', 'coverage', 'n'], ['lineCoverage', 'line_coverage', 'n'], ['branchCoverage', 'branch_coverage', 'n'],
  ['newCoverage', 'new_coverage', 'n'], ['linesToCover', 'lines_to_cover', 'n'], ['uncoveredLines', 'uncovered_lines', 'n'],
  ['tests', 'tests', 'n'], ['testFailures', 'test_failures', 'n'], ['testErrors', 'test_errors', 'n'],
  ['skippedTests', 'skipped_tests', 'n'], ['testSuccessDensity', 'test_success_density', 'n'],
  ['sqaleIndex', 'sqale_index', 'n'], ['sqaleDebtRatio', 'sqale_debt_ratio', 'n'], ['sqaleRating', 'sqale_rating', 'n'],
  ['bugs', 'bugs', 'n'], ['vulnerabilities', 'vulnerabilities', 'n'], ['codeSmells', 'code_smells', 'n'],
  ['violations', 'violations', 'n'], ['reliabilityRating', 'reliability_rating', 'n'],
  ['securityRating', 'security_rating', 'n'], ['securityHotspots', 'security_hotspots', 'n'],
  ['securityHotspotsReviewed', 'security_hotspots_reviewed', 'n'],
  ['newLines', 'new_lines', 'n'], ['newViolations', 'new_violations', 'n'], ['newBugs', 'new_bugs', 'n'],
  ['newVulnerabilities', 'new_vulnerabilities', 'n'], ['newCodeSmells', 'new_code_smells', 'n'],
  ['alm', 'alm', 's'], ['almRepository', 'alm_repository', 's'], ['links', 'liens', 's'],
  ['trendAnalyses', 'tendance_analyses', 'n'], ['trendDays', 'tendance_jours', 'n'],
  ['violationsSlopePerMonth', 'violations_pente_mois', 'n'],
  ['violationsPerKlocSlopePctPerMonth', 'violations_kloc_pente_pct_mois', 'n'],
  ['debtRatioSlopePctPerMonth', 'dette_ratio_pente_pct_mois', 'n'],
];

/** Un projet GitLab : l'inventaire GitLab. */
const CSV_GITLAB = [
  ['id', 'id', 's'], ['path', 'path', 's'], ['name', 'name', 's'], ['namespace', 'namespace', 's'],
  ['defaultBranch', 'default_branch', 's'], ['visibility', 'visibility', 's'],
  ['createdAt', 'created_at', 'd'], ['lastActivityAt', 'last_activity_at', 'd'],
  ['archived', 'archived', 'b'], ['fork', 'fork', 'b'], ['mirror', 'mirror', 'b'],
  ['totalCommits', 'total_commits', 'n'], ['repoSize', 'repo_size', 'n'], ['bucket', 'bucket', 's'],
  ['lastCommit', 'last_commit', 'd'], ['commitsWindow', 'commits_window', 'n'], ['commitsBots', 'commits_bots', 'n'],
  ['authorsWindow', 'authors_window', 'n'], ['mergeCommits', 'merge_commits', 'n'], ['reverts', 'reverts', 'n'],
  ['activeDays', 'active_days', 'n'], ['commitsPerWeek', 'commits_per_week', 'n'], ['truncated', 'tronque', 'b'],
  ['excluded', 'exclu', 's'], ['filterLeak', 'fuite_filtre', 'b'], ['selected', 'selectionne', 'b'],
  ['selectionReason', 'motif_selection', 's'],
];

/** Les pratiques d'un projet GitLab : pratiques.csv, et le côté gl_ du croisement. */
const CSV_PRATIQUES = [
  ['path', 'path', 's'], ['selectionReason', 'motif_selection', 's'], ['bucket', 'bucket', 's'],
  ['commitsWindow', 'commits_window', 'n'], ['authorsWindow', 'authors_window', 'n'],
  ['branchProtected', 'branche_protegee', 'b'], ['pushLocked', 'push_verrouille', 'b'],
  ['mergedMrs', 'mr_fusionnees', 'n'], ['medianMergeDays', 'ttm_median_j', 'n'], ['selfMerged', 'auto_merge', 'n'],
  ['notesPerMr', 'notes_par_mr', 'n'], ['approvalSample', 'echantillon_approbations', 'n'],
  ['approvedShare', 'part_approuvee', 'n'], ['selfApprovals', 'auto_approbation', 'n'],
  ['pipelines', 'pipelines', 'n'], ['successRate', 'taux_succes', 'n'], ['redIncidents', 'incidents_rouges', 'n'],
  ['greenRecoveryHours', 'retour_au_vert_h', 'n'], ['unresolvedRed', 'rouge_non_resolu', 'b'],
  ['environments', 'environnements', 'n'], ['deployments', 'deploiements', 'n'],
  ['doraUnavailable', 'dora_indispo', 'b'], ['ciSonar', 'ci_sonar', 'b'], ['ciSecurity', 'ci_securite', 'b'],
  ['sonarKey', 'cle_sonar', 's'], ['sonarKeySource', 'source_cle_sonar', 's'], ['files', 'fichiers', 'words'],
  ['id', 'id', 's'], ['windowDays', 'fenetre_j', 'n'], ['linesChanged', 'lignes_modifiees', 'n'],
  ['linesCommits', 'commits_lignes', 'n'], ['linesTruncated', 'lignes_tronquees', 'b'],
  ['pomKey', 'cle_pom', 's'], ['pomName', 'nom_pom', 's'],
];

/** Une ligne du croisement, hors ses deux côtés (sonar et gitlab, lus avec les schémas ci-dessus). */
const CSV_CROISEMENT = [
  ['projet', 'projet', 's'], ['methode', 'methode_jointure', 's'], ['confiance', 'confiance', 's'],
  ['candidatNom', 'candidat_nom', 's'], ['scoreNom', 'score_nom', 'n'], ['secondNom', 'second_nom', 's'],
  ['rejetNom', 'rejet_nom', 's'], ['nomsLibre', 'm_noms_libre', 's'],
  ['issuesParKlocModifie', 'issues_par_kloc_modifie', 'n'], ['issuesParCommit', 'issues_par_commit', 'n'],
];

const CSV_APPARIEMENT = [
  ['gitlabPath', 'gauche_path', 's'], ['sonarKey', 'droite_key', 's'],
  ['confiance', 'confiance', 's'], ['methode', 'methode', 's'],
];

const CSV_ETENDU = [
  ['sonarKey', 'sonar_key', 's'], ['sonarName', 'sonar_name', 's'],
  ['gitlabPath', 'gitlab_path', 's'], ['gitlabId', 'gitlab_id', 's'],
  ['methode', 'methode', 's'], ['confiance', 'confiance', 's'], ['score', 'score', 'n'],
  ['otherCandidates', 'autres_candidats', 's'], ['reason', 'raison', 's'],
  ['sonarKeysOnProject', 'cles_sonar_sur_ce_projet', 'n'], ['inSelection', 'dans_selection', 'b'],
  ['commitsWindow', 'gl_commits_window', 'n'], ['lastActivityAt', 'gl_last_activity_at', 'd'],
  ['excluded', 'gl_exclu', 's'], ['analysisDate', 'sq_analysisDate', 'd'], ['ncloc', 'sq_ncloc', 'n'],
];

/** gitlab-actifs-sans-sonar.csv : un dépôt GitLab actif qu'aucun projet Sonar ne désigne sûrement. */
const CSV_GITLAB_SANS_SONAR = [
  ['gitlabPath', 'gitlab_path', 's'], ['gitlabId', 'gitlab_id', 's'],
  ['commitsWindow', 'commits_window', 'n'], ['authorsWindow', 'authors_window', 'n'],
  ['lastActivityAt', 'last_activity_at', 'd'], ['lastCommit', 'last_commit', 'd'],
  ['inSelection', 'dans_selection', 'b'], ['ciSonar', 'ci_sonar', 'b'], ['keyRead', 'cle_lue', 's'],
  ['candidate', 'candidat_sonar', 's'], ['reason', 'raison', 's'], ['fork', 'fork', 'b'],
  ['excluded', 'exclu', 's'], ['linesChanged', 'lignes_modifiees', 'n'],
];

/** sonar-sans-gitlab.csv : un projet Sonar qu'aucun dépôt GitLab ne porte sûrement. */
const CSV_SONAR_SANS_GITLAB = [
  ['sonarKey', 'sonar_key', 's'], ['sonarName', 'sonar_name', 's'], ['state', 'etat', 's'],
  ['reason', 'raison', 's'], ['gitlabCandidate', 'gitlab_candidat', 's'], ['methode', 'methode', 's'],
  ['confiance', 'confiance', 's'], ['score', 'score', 'n'], ['otherCandidates', 'autres_candidats', 's'],
  ['analysisDate', 'sq_analysisDate', 'd'], ['daysSinceAnalysis', 'sq_days_since_analysis', 'n'],
  ['ncloc', 'sq_ncloc', 'n'], ['alm', 'alm', 's'], ['almRepository', 'alm_repository', 's'],
];

const CSV_HISTORIQUE = [
  ['key', 'key', 's'], ['date', 'date', 'd'], ['violations', 'violations', 'n'],
  ['ncloc', 'ncloc', 'n'], ['sqaleDebtRatio', 'sqale_debt_ratio', 'n'],
];

const CSV_JIRA_TICKET = [
  ['key', 'cle', 's'], ['projet', 'projet', 's'], ['type', 'type', 's'], ['subtask', 'sous_tache', 'b'],
  ['status', 'statut', 's'], ['statusCategory', 'categorie_statut', 's'],
  ['created', 'cree_le', 'd'], ['finished', 'termine_le', 'd'], ['resolved', 'resolu_le', 'd'],
  ['cycleDays', 'delai_cycle_j', 'n'], ['resolutionDays', 'delai_resolution_j', 'n'],
  ['points', 'points', 'n'], ['epic', 'epic', 's'], ['parent', 'parent', 's'],
];
const CSV_JIRA_TRANSITION = [
  ['key', 'cle', 's'], ['at', 'le', 'd'], ['from', 'de', 's'], ['to', 'vers', 's'], ['category', 'categorie_vers', 's'],
];
const CSV_JIRA_SPRINT = [
  ['id', 'sprint_id', 's'], ['name', 'sprint', 's'], ['state', 'etat', 's'],
  ['start', 'debut_le', 'd'], ['end', 'fin_le', 'd'], ['complete', 'termine_le', 'd'],
];
const CSV_JIRA_VERSION = [
  ['projet', 'projet', 's'], ['name', 'version', 's'], ['released', 'livree', 'b'], ['date', 'livree_le', 'd'],
];
const CSV_JIRA_BOARD = [['projet', 'projet', 's'], ['board', 'type_tableau', 's']];

/** Une ligne du CSV (en-tête → texte) lue selon un schéma ; `prefix` pour le côté sq_ ou gl_. */
function csvTyped(schema, row, prefix = '') {
  const out = {};
  for (const [name, col, type] of schema) out[name] = CSV_TYPES[type](row[prefix + col]);
  return out;
}

/** Ce que chaque fichier devient : les lignes d'un CSV (`cols` : son en-tête) → le modèle. */
const CSV_READERS = {
  sonar: rows => rows.map(r => csvTyped(CSV_SONAR, r)),
  gitlab: rows => rows.map(r => csvTyped(CSV_GITLAB, r)),
  pratiques: rows => rows.map(r => csvTyped(CSV_PRATIQUES, r)),
  historique: rows => rows.map(r => csvTyped(CSV_HISTORIQUE, r)),
  appariement: rows => rows.map(r => csvTyped(CSV_APPARIEMENT, r)),
  etendu: rows => rows.map(r => csvTyped(CSV_ETENDU, r)),
  gitlabSansSonar: rows => rows.map(r => csvTyped(CSV_GITLAB_SANS_SONAR, r)),
  sonarSansGitlab: rows => rows.map(r => csvTyped(CSV_SONAR_SANS_GITLAB, r)),
  croisement: rows => rows.map(r => ({
    ...csvTyped(CSV_CROISEMENT, r),
    // Sans clé Sonar, le côté Sonar est vide : pas de projet Sonar apparié.
    sonar: CsvCell.str(r.sq_key) === null ? null : csvTyped(CSV_SONAR, r, 'sq_'),
    gitlab: csvTyped(CSV_PRATIQUES, r, 'gl_'),
  })),
  jira: (rows, cols) => {
    const list = rows.map(r => ({
      ...csvTyped(CSV_JIRA_TICKET, r),
      sprintIds: CsvCell.list(r.sprint_ids) || [],
      fixVersions: CsvCell.list(r.versions_corrigees) || [],
    }));
    // Seul le fichier de --process porte les sprints, les points et les versions.
    list.process = cols.includes('sprint_ids');
    return list;
  },
  jiraTransitions: rows => rows.map(r => csvTyped(CSV_JIRA_TRANSITION, r)),
  jiraSprints: rows => rows.map(r => {
    const s = csvTyped(CSV_JIRA_SPRINT, r);
    return { ...s, state: s.state === null ? null : s.state.toLowerCase() };
  }),
  jiraVersions: rows => rows.map(r => csvTyped(CSV_JIRA_VERSION, r)),
  jiraBoards: rows => rows.map(r => {
    const b = csvTyped(CSV_JIRA_BOARD, r);
    return { ...b, board: b.board === 'inconnu' ? null : b.board };
  }),
};

/**
 * Les jeux Jira d'un même chargement s'additionnent : une extraction par projet (un dossier
 * projets/<chemin>/ chacun, ci/build-project.sh) donne plusieurs jira-tickets.csv. La clé d'une
 * ligne ; à clé égale, la dernière lue l'emporte. Les autres jeux : le dernier fichier l'emporte.
 */
const CSV_MERGE_KEYS = {
  jira: t => t.key,
  jiraTransitions: t => `${t.key}|${t.at}|${t.to}`,
  jiraSprints: s => s.id,
  jiraVersions: v => `${v.projet}|${v.name}`,
  jiraBoards: b => b.projet,
};

/**
 * Les jeux qu'un dossier de projet peut compléter : seulement quand le rapport d'ensemble n'a pas
 * mesuré ce projet (ci/build-project.sh). L'identité d'une ligne : ce que le rapport a déjà, il le
 * garde.
 */
const CSV_FILL_KEYS = {
  sonar: r => r.key,
  historique: r => r.key,
  gitlab: r => r.path,
  pratiques: r => r.path,
  croisement: r => r.projet,
  appariement: r => r.gitlabPath,
};

/**
 * `rows`, puis les lignes d'`extra` dont l'identité n'est pas déjà dans `rows`. Une exception :
 * l'inventaire GitLab du rapport liste aussi les projets qu'il n'a pas mesurés, sans leurs commits ;
 * pour ceux qui ne sont pas dans `measured`, la ligne du dossier le remplace.
 */
function csvFill(kind, rows, extra, measured) {
  const id = CSV_FILL_KEYS[kind];
  const replaced = new Set(kind === 'gitlab' ? extra.map(id).filter(p => !measured.has(p)) : []);
  const kept = rows.filter(r => !replaced.has(id(r)));
  const known = new Set(kept.map(id));
  return [...kept, ...extra.filter(r => !known.has(id(r)))];
}

/** `before` puis `after`, sans doublon de clé ; `process` seulement si les deux l'ont. */
function csvMerge(kind, before, after) {
  const byKey = new Map();
  for (const row of [...before, ...after]) byKey.set(CSV_MERGE_KEYS[kind](row), row);
  const out = [...byKey.values()];
  if ('process' in before || 'process' in after) out.process = !!before.process && !!after.process;
  return out;
}

// ── Les fichiers connus, reconnus à leurs colonnes ──────────────────────────────────────────

/**
 * Chaque fichier est reconnu par des colonnes qui lui sont propres, pas par son nom : les deux
 * inventaires s'appellent inventaire.csv. Le premier qui convient l'emporte, l'ordre compte.
 * `label` et `cmd` disent à l'utilisateur ce qui manque et comment le produire ; `short` est le nom
 * du fichier dans les textes ; `quiet` : montré seulement une fois chargé.
 */
const CSV_KINDS = [
  { kind: 'gitlab', label: 'inventaire.csv (GitLab)', short: 'inventaire.csv', has: ['path', 'selectionne'],
    cmd: 'GitlabActivityAudit --out-dir ./audit' },
  { kind: 'pratiques', label: 'pratiques.csv', short: 'pratiques.csv', has: ['path', 'ci_sonar'],
    cmd: 'GitlabActivityAudit --deep --out-dir ./audit' },
  { kind: 'croisement', label: 'croisement.csv', short: 'croisement.csv', has: ['projet', 'confiance'],
    cmd: 'CrossAudit --out ./audit/croisement.csv' },
  { kind: 'historique', label: 'inventaire-historique.csv (Sonar)', short: 'inventaire-historique.csv',
    has: ['key', 'date', 'violations'], cmd: 'SonarAuditCheck --csv inventaire.csv' },
  { kind: 'sonar', label: 'inventaire.csv (Sonar)', short: 'inventaire.csv', has: ['key', 'analysisDate'],
    cmd: 'SonarAuditCheck --csv inventaire.csv' },
  { kind: 'appariement', label: 'appariement.csv', short: 'appariement.csv', has: ['gauche_path', 'droite_key'],
    cmd: 'CrossAudit' },
  { kind: 'etendu', label: 'sonar-gitlab.csv (Sonar × tout GitLab)', short: 'sonar-gitlab.csv',
    has: ['sonar_key', 'gitlab_path'], cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
  { kind: 'gitlabSansSonar', label: 'gitlab-actifs-sans-sonar.csv', short: 'gitlab-actifs-sans-sonar.csv',
    has: ['gitlab_path', 'candidat_sonar', 'cle_lue'], cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
  { kind: 'sonarSansGitlab', label: 'sonar-sans-gitlab.csv', short: 'sonar-sans-gitlab.csv',
    has: ['sonar_key', 'etat', 'gitlab_candidat'], cmd: 'CrossAudit, avec inventaire.csv à côté de pratiques.csv' },
  { kind: 'jira', label: 'jira-tickets.csv (Jira)', short: 'jira-tickets.csv', has: ['cle', 'projet', 'type', 'cree_le'],
    cmd: 'JiraExtract --process (ou --activity, ou --project ABC --days 90)' },
  // Les fichiers voisins de --process : montrés seulement une fois chargés.
  { kind: 'jiraTransitions', label: 'jira-transitions.csv (historique des statuts)', short: 'jira-transitions.csv',
    quiet: true, has: ['cle', 'le', 'de', 'vers', 'categorie_vers'], cmd: 'JiraExtract --process --history' },
  { kind: 'jiraSprints', label: 'jira-sprints.csv (sprints)', short: 'jira-sprints.csv', quiet: true,
    has: ['sprint_id', 'sprint', 'debut_le', 'fin_le'], cmd: 'JiraExtract --process' },
  { kind: 'jiraBoards', label: 'jira-projets.csv (type de tableau)', short: 'jira-projets.csv', quiet: true,
    has: ['projet', 'type_tableau'], cmd: 'JiraExtract --process' },
  { kind: 'jiraVersions', label: 'jira-versions.csv (versions)', short: 'jira-versions.csv', quiet: true,
    has: ['projet', 'version', 'livree_le'], cmd: 'JiraExtract --process' },
];

/** La structure facultative des projets Jira : un YAML, lu par jira-structure.js. */
const csvStructureParser = () => {
  if (typeof JiraStructure !== 'undefined') return JiraStructure;
  return typeof require !== 'undefined' ? require('./jira-structure.js') : null;
};

/** Un chemin relatif (a/b/c) en URL : chaque segment encodé, les / gardés. */
const encodePath = p => p.split('/').map(encodeURIComponent).join('/');

/** Le JSON à cette adresse, ou null s'il n'y en a pas. */
async function fetchJson(url) {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

class CsvSource {
  constructor() {
    this._typed = {};
    this._files = {};
    this._structure = null;
    this._instances = { gitlabUrl: null, sonarUrl: null, pipelineUrl: null };
    this._model = this._build();
    /** Appelée après chaque chargement : les vues se redessinent. */
    this.changed = () => {};
  }

  // ── Le contrat de DataSource (voir source.js) ────────────────────────────────────────────

  /** Le modèle de domaine ; chaque jeu absent est null. Un nouvel objet après chaque chargement. */
  get() { return this._model; }

  /**
   * Les adresses des instances que le manifeste donne (ci/build-pages.sh, depuis la CI), null tant
   * qu'on ne les connaît pas : { gitlabUrl, sonarUrl, pipelineUrl } ; links.js en fait les liens.
   */
  instances() { return { ...this._instances }; }

  /** Les jeux de données que la source sait lire, chargés ou non : label, cmd, short, loaded, name, count. */
  datasets() { return CSV_KINDS.map(k => this.dataset(k.kind)); }

  dataset(kind) {
    const k = CSV_KINDS.find(x => x.kind === kind);
    if (!k) throw new Error(`Jeu de données inconnu : ${kind}`);
    const rows = this._typed[kind];
    return { kind, label: k.label, short: k.short, cmd: k.cmd, quiet: !!k.quiet,
      loaded: !!rows, name: this._files[kind] || null, count: rows ? rows.length : 0 };
  }

  label(kind) { return this.dataset(kind).label; }

  short(kind) { return this.dataset(kind).short; }

  /** Charge des fichiers déposés ou choisis (`File`), puis prévient avec `changed`. */
  async load(files, dossiers = []) {
    const read = list => Promise.all([...list].map(async f => ({ name: f.name, text: await f.text() })));
    this.loadTexts(await read(files), await read(dossiers));
  }

  /**
   * Charge des fichiers déjà lus : [{ name, text }]. Un CSV est reconnu à ses colonnes, un YAML est
   * la structure Jira ; le reste est ignoré avec un avertissement. Un jeu déjà chargé est remplacé,
   * sauf deux fichiers Jira du même chargement : ils s'additionnent (CSV_MERGE_KEYS).
   * `dossiers` : les fichiers des dossiers de projets. Leur Jira s'additionne de même ; le reste ne
   * fait que combler ce que `items` n'a pas (CSV_FILL_KEYS), et seulement si `fill` le demande.
   */
  loadTexts(items, dossiers = [], fill = this._fill) {
    const batch = new Set();
    const all = [...items, ...dossiers.map(d => ({ ...d, dossier: true }))];
    let measured = null; // les projets dont le rapport a les pratiques, avant tout dossier
    for (const { name, text: raw, dossier } of all) {
      if (dossier && !measured) measured = new Set((this._typed.pratiques || []).map(r => r.path));
      const text = raw.replace(/^﻿/, '');
      if (/\.ya?ml$/i.test(name)) {
        const parser = csvStructureParser();
        if (parser) this._structure = { file: name, parsed: parser.parse(text) };
        continue;
      }
      const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
      const cols = parsed.meta.fields || [];
      const kind = CsvSource.recognize(cols);
      if (!kind) { console.warn('CSV non reconnu :', name, cols); continue; }
      const rows = CsvSource.typeRows(kind, parsed.data, cols);
      const filling = dossier && !CSV_MERGE_KEYS[kind];
      if (filling && !(fill && CSV_FILL_KEYS[kind])) continue;
      const merge = batch.has(kind) && CSV_MERGE_KEYS[kind];
      const added = filling && this._typed[kind];
      if (added) this._typed[kind] = csvFill(kind, this._typed[kind], rows, measured);
      else this._typed[kind] = merge ? csvMerge(kind, this._typed[kind], rows) : rows;
      this._files[kind] = merge || added ? `${this._files[kind]}, ${name}` : name;
      batch.add(kind);
    }
    this._model = this._build();
    this.changed();
  }

  /**
   * Sur GitLab Pages, les CSV sont à côté de la page et data/manifest.json les liste
   * (ci/build-pages.sh) : on les charge comme des fichiers déposés, avec ceux des dossiers
   * projets/<chemin>/ que projets/index.json liste (ci/build-project.sh). Sans manifeste, ou ouverte en
   * file://, la page attend qu'on dépose les fichiers. Rend la provenance, ou null :
   * { generated, group, pipeline, exclusionEntries, sonarUrl, gitlabUrl, pipelineUrl, files: [{ name, url }] } ;
   * exclusionEntries : le nombre d'entrées de la liste d'exclusion du run, null si le manifeste ne le dit pas.
   * `fill` : les dossiers complètent aussi les inventaires (la fiche d'un projet) ; sans lui, la
   * vue d'ensemble garde les chiffres du rapport.
   */
  async autoload({ fill = false } = {}) {
    this._fill = fill;
    if (location.protocol === 'file:') return null;
    const manifest = await fetchJson('data/manifest.json');
    const index = await fetchJson('projets/index.json');
    if (!manifest && !index) return null;
    const projects = [];
    for (const path of (index && index.projects) || []) {
      const dir = 'projets/' + encodePath(path) + '/';
      const m = await fetchJson(dir + 'manifest.json');
      if (m) projects.push({ dir, manifest: m });
    }
    // Le rapport d'ensemble d'abord, puis les dossiers des projets : un seul chargement, pour que
    // leurs fichiers Jira s'additionnent.
    // Avant le chargement : les vues redessinées par load() ont déjà les adresses de leurs liens.
    if (manifest) {
      this._instances = { gitlabUrl: manifest.gitlab_url || null, sonarUrl: manifest.sonar_url || null,
                          pipelineUrl: manifest.analysis_pipeline_url || null };
    }
    const fetchAll = async wanted => {
      const files = await Promise.all(wanted.map(async ({ name, url }) => {
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok) return new File([await r.blob()], name);
        console.warn('Fichier du manifeste introuvable :', url, r.status);
        return null;
      }));
      return files.filter(Boolean);
    };
    const whole = await fetchAll(((manifest && manifest.files) || [])
      .map(name => ({ name, url: 'data/' + encodeURIComponent(name) })));
    const own = await fetchAll(projects.flatMap(p =>
      (p.manifest.files || []).map(name => ({ name, url: p.dir + encodePath(name) }))));
    this._projects = projects.map(({ dir, manifest: m }) => ({
      path: m.project, jira: m.jira || null, generated: m.generated || null, pipeline: m.pipeline || null,
      failed: m.failed || [],
      files: [...(m.files || []), ...(m.extras || [])].map(name => ({ name, url: dir + encodePath(name) })),
    }));
    await this.load(whole, own);
    // Des dossiers de projets sans rapport d'ensemble : chargés, mais pas de provenance à montrer.
    if (!manifest) return null;
    return {
      generated: manifest.generated || null, group: manifest.group || null, pipeline: manifest.pipeline || null,
      exclusionEntries: manifest.exclusion_entries ?? null,
      ...this._instances,
      files: [...(manifest.files || []), ...(manifest.extras || [])]
        .map(name => ({ name, url: 'data/' + encodeURIComponent(name) })),
    };
  }

  /**
   * Les analyses ciblées (ci/build-project.sh) que autoload a trouvées :
   * [{ path, jira, generated, pipeline, failed: [outil], files: [{ name, url }] }].
   */
  projectAnalyses() {
    return this._projects || [];
  }

  /** Branche le dépôt de fichiers : le sélecteur `input`, et le glisser-déposer sur la page (`zone` s'illumine). */
  bindUi(input, zone) {
    input.accept = '.csv,.yaml,.yml';
    input.addEventListener('change', () => this.load(input.files));
    addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragging'); });
    addEventListener('dragleave', () => zone.classList.remove('dragging'));
    addEventListener('drop', e => {
      e.preventDefault();
      zone.classList.remove('dragging');
      this.load(e.dataTransfer.files);
    });
  }

  // ── Lecture, en pur ──────────────────────────────────────────────────────────────────────

  /** Le jeu de données d'un CSV à partir de son en-tête, ou null s'il n'est pas reconnu. */
  static recognize(columns) {
    const k = CSV_KINDS.find(x => x.has.every(c => columns.includes(c)));
    return k ? k.kind : null;
  }

  /** Les lignes d'un CSV (en-tête → texte) du jeu `kind` : les objets du modèle, typés. */
  static typeRows(kind, rows, columns = Object.keys(rows[0] || {})) {
    return CSV_READERS[kind](rows, columns);
  }

  /** Le modèle de domaine à partir de ce qui est chargé. */
  _build() {
    const t = this._typed;
    const jira = t.jira ? {
      tickets: t.jira,
      sprints: t.jiraSprints || null,
      transitions: t.jiraTransitions || null,
      versions: t.jiraVersions || null,
      boards: t.jiraBoards || null,
    } : null;
    return {
      sonar: t.sonar || null, gitlab: t.gitlab || null, pratiques: t.pratiques || null,
      croisement: t.croisement || null, appariement: t.appariement || null, etendu: t.etendu || null,
      gitlabSansSonar: t.gitlabSansSonar || null, sonarSansGitlab: t.sonarSansGitlab || null,
      historique: t.historique || null, jira, structure: this._structure,
    };
  }
}

CsvSource.Cell = CsvCell;

if (typeof module !== 'undefined') module.exports = CsvSource;
