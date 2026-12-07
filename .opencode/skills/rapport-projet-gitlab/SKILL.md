---
name: rapport-projet-gitlab
description: Faire le focus sur un seul projet GitLab, c'est-à-dire produire son dossier complet en une commande (ci/build-project.sh) : rapport GitLab (GitLabProjectReport), tickets Jira (JiraExtract, 90 jours), DORA (DoraProject, 365 jours), visibles dans la fiche projet de la viz. À utiliser quand on veut regarder un projet précis de près, produire son dossier, ou lancer une seule de ces pièces.
metadata:
  opencode/slash: "true"
---

# Focus sur un projet : son dossier (GitLab + Jira + DORA)

Lecture seule. Un seul projet, déjà choisi (sinon, utiliser `audit-sonar-gitlab` pour le
trouver). Les données sont celles du client : rien ne se commite ni ne sort de l'entreprise.

**Le focus, c'est une commande, pas trois.** Le dossier d'un projet vient de trois outils, et
`ci/build-project.sh` les lance tous. Ne pas lancer les outils un par un pour faire un focus.

## 0. Les clés, avant de lancer (une fois par projet)

**Les clés ne se donnent qu'une fois.** `appariement.csv` est né pour l'appariement GitLab ↔ Sonar
(les colonnes `gauche_chemin`/`droite_key`), mais il tient aussi les clés que seul un humain peut
donner, dans ses colonnes `jira` et `gocd` : la clé Jira (2e argument) et le pipeline GoCD de mise
en production (3e argument) y sont écrits par `ProjectKeys` et relus aux lancements suivants — le
calcul d'appariement n'y touche pas. Regarder d'abord si la ligne du projet les a déjà. La clé
Sonar ne se donne pas : `ProjectKeys` la trouve (appariement, CSV de l'inventaire global, sinon la
CI ou le pom du dépôt) et la garde. Ces fichiers sont dans `public/data/`, ou dans `./audit`
(`AUDIT_DATA` pour un autre dossier).

Avant de lancer `ci/build-project.sh`, passer en revue les trois clés :

1. **Clé Jira.** Si la ligne du projet dans `appariement.csv` n'a pas de `jira`, la proposer avec
   `DoraLocate` et la faire confirmer par l'utilisateur :

   ```bash
   jbang dora/DoraLocate.java --gitlab-project groupe/projet
   ```

2. **Pipeline GoCD.** Si la ligne n'a pas de `gocd`, demander à l'utilisateur (le lien GitLab →
   GoCD n'est pas dans les données). Sans GoCD, les déploiements DORA sont les release tags de la
   branche par défaut : c'est acceptable, le dire.
3. **Clé Sonar.** `ProjectKeys` la cherche tout seul ; si elle n'est pas dans la config (appariement,
   CSV de l'inventaire global) et qu'elle n'est pas trouvée dans le dépôt, la demander à
   l'utilisateur.

**Tester que les clés marchent avant de lancer l'analyse pour rien.** Avec la clé Jira :

```bash
jbang dora/JiraExtract.java --project <clé Jira> --days 1 --insecure
```

un ticket ou une erreur claire en 10 secondes ; avec GoCD, que `GOCD_URL`/`GOCD_TOKEN` répondent
pour le pipeline. Une clé qui échoue se corrige avant le run, pas après.

**On n'empêche pas de lancer sans clés.** Si l'utilisateur veut lancer sans clé Jira ou GoCD,
c'est possible : le dossier se fait quand même, sans les pièces qui en dépendent (elles sont
notées dans `manifest.json`).

## 1. Le dossier, en une commande

Bash (Git Bash sous Windows), depuis la racine du dépôt :

```bash
export GITLAB_URL=https://gitlab… GITLAB_APP_TOKEN=glpat-…   # portée read_api
export JIRA_URL=https://jira… JIRA_TOKEN=…                   # Jira Data Center du client

JIRA_INSECURE=true DORA_TAG_PATTERN='^\d+\.\d+\.\d+\.\d+$' ci/build-project.sh groupe/projet <clé Jira>
```

- **`JIRA_INSECURE=true` est requis** pour ce Jira (certificat auto-signé, erreur PKIX sans).
- **`DORA_TAG_PATTERN`** : sans GoCD, les déploiements sont les release tags de la branche par
  défaut (ex. `1.2.3.4`). Le motif par défaut de `DoraProject` est `^v\d{8}`.
- **Fenêtres** : `REPORT_DAYS` (180 par défaut), `JIRA_DAYS` (90), `DORA_DAYS` (365).
- Le script construit les outils lui-même avec `./mvnw` (pas besoin de jbang).

Sortie dans `public/projets/<groupe/projet>/` (git-ignoré) :

| Pièce | Outil | Fichier |
|---|---|---|
| Rapport GitLab (commits, bus factor, MR) | `GitLabProjectReport` | `rapport.txt` |
| Tickets Jira (travail reçu, cycle, versions) | `JiraExtract` | `jira-tickets.csv`, `jira-transitions.csv`, `jira-versions.csv` |
| DORA (4 mesures) | `DoraProject` | `dora/dora.html` (page autonome) |
| Ce qui a été fait, et ce qui a échoué | le script | `manifest.json` |

- Chaque projet a son dossier. Analyser un autre projet, ou reconstruire le rapport d'ensemble
  (`ci/build-pages.sh`), n'y touche pas ; relancer le même projet le remplace.
- Les pièces sont indépendantes : une pièce en échec est notée dans `manifest.json` (`failed`),
  les autres sont gardées, et le script finit avec le code 1. Relancer après correction.

## 2. Voir le dossier

```bash
python -m http.server 8000 -d public      # en file:// la page ne peut pas lire ses fichiers
```

- **Fiche du projet** : `http://localhost:8000/projet.html#g:groupe/projet`. La section
  « Analyse ciblée » donne la date et les liens vers `rapport.txt` et `dora/dora.html` ; la
  section Jira a la clé du dossier déjà choisie.
- **Avec le rapport d'ensemble** (Sonar, pratiques, croisement sur la fiche) : construire d'abord
  le site (`ci/build-pages.sh`, ou `powershell -File target/build-viz.ps1`), avant ou après le
  dossier : la reconstruction garde `public/projets/`.
- Plus besoin de copier les `jira-*.csv` dans `public/data/` : les pages chargent tous les
  dossiers de `public/projets/`.
- **Sur GitLab Pages**, sans rien lancer en local : Build → Pipelines → Run pipeline sur la branche
  par défaut du projet de l'audit, avec `AUDIT_PROJECT=groupe/projet` et, la première fois,
  `AUDIT_JIRA=<clé>` et `AUDIT_GOCD=<pipeline>`.
  Seul ce projet est analysé, le reste du site est gardé. Chaque projet affiché par les pages a un
  lien « Analyser » vers ce formulaire déjà rempli (`ci/audit-pages.yml`).

## 3. Une pièce seule (seulement si on ne veut que celle-là)

### Rapport GitLab (GitLabProjectReport)

```bash
export GITLAB_URL=https://gitlab… GITLAB_APP_TOKEN=glpat-…   # portée read_api

jbang GitLabProjectReport.java --path groupe/sous-groupe/projet
jbang GitLabProjectReport.java --path https://gitlab…/groupe/projet/-/tree/main --days 365
jbang GitLabProjectReport.java --path 1234               # id numérique
```

Options :

- **Fenêtre.** `--days 180` par défaut.
- **Plafonds.** `--max-commits 5000` et `--max-mrs 500` par défaut. Quand un plafond est atteint,
  les taux portent sur la période réellement couverte, et le rapport le dit.
- **Échantillon de revue.** `--sample 30` merge requests pour le délai de revue.
- **Bots.** `--include-bots` les compte comme contributeurs ; `--bot-pattern` remplace le motif
  par défaut.
- **Capture.** `--dump-dir` garde les réponses brutes.

À savoir en lisant le rapport :

- Les commits de merge sont exclus partout.
- Sous le rôle Reporter, les statistiques du projet sont absentes. Le rapport le dit au lieu
  d'afficher zéro.
- Un fort taux de squash transforme les heures de commit en heures de merge.

### Tickets Jira (JiraExtract)

Convention du dossier : **fenêtre 90 jours** (`--days 90`).

```bash
export JIRA_URL=https://jira…   # Jira Data Center du client
export JIRA_TOKEN=…             # PAT Jira (env JIRA_PAT de la session)

jbang dora/JiraExtract.java --project <clé Jira> --days 90 --insecure
```

- **`--insecure` est requis** pour ce Jira (certificat auto-signé, erreur PKIX sans).
- Sortie dans `extraction/jira/` (git-ignored) : `jira-tickets.csv`, `jira-transitions.csv`,
  `jira-versions.csv`, `jira-tickets.jsonl` (brut, pour réappliquer une règle sans réextraire).
- Les CSV sont reconnus par leurs colonnes dans la viz : la section **Jira** de la fiche projet
  les charge (familles de tickets, cycle, signaux, sprints, versions).
- Le lien projet Jira ↔ projet GitLab n'est pas dans les données : dans la fiche, on choisit le
  projet Jira dans le sélecteur une fois, la page s'en souvient (localStorage).

### DORA (DoraProject)

```bash
jbang dora/DoraProject.java --gitlab-project <groupe/projet> \
    --jira <clé Jira> --days 365 \
    --release-tag-pattern '^\d+\.\d+\.\d+\.\d+$' --insecure
```

- Sans GoCD pour ce projet, les déploiements sont les **release tags** de la branche par défaut
  (ex. `1.2.3.4`) ; d'où `--release-tag-pattern`. `--insecure` aussi pour Jira.
- `--days 365` pour la période DORA (90 par défaut).
- Sortie dans `extraction/<projet>/dora/` : `dora.html` (page autonome, rien d'externe),
  `dora-donnees.json` (reconstruire sans appel : `--from`), `middleware-import.sql`.
- Les règles (ce qui est un déploiement, un incident) sont dans `dora/README.md`.

Lancées seules, ces commandes écrivent dans `extraction/`, où un projet suivant écrase le
précédent (`extraction/jira/`) : c'est pour ça que le focus passe par `ci/build-project.sh`.

## Pièges PowerShell (poste Windows)

- **Les shells en arrière-plan n'héritent pas de l'env de session.** Écrire un `.ps1` qui charge
  les variables depuis un fichier temporaire (`export VAR='valeur'` par ligne), modèle :
  `target/report-<projet>.ps1`.
- **Jamais de `$env:` / `$var` dans un `powershell -Command "…"` en ligne** : le shell extérieur
  les mange (et peut même afficher la valeur du token). Toujours un fichier `.ps1`.
- **`>` écrit en UTF-16** sous PowerShell 5.1 : lire les sorties avec `powershell Get-Content`.
- **jbang écrit sur stderr** : avec `2>&1 | Tee-Object` sous `EAP=Stop`, ça lève un
  `NativeCommandError` et un code de sortie factice 1. Vérifier les fichiers produits, pas le
  code de sortie.
- **Téléchargements externes** (CDN) : le trafic sort par le proxy de l'entreprise (voir le
  fichier PAC) ; `Invoke-WebRequest` échoue (407/page d'auth) mais `WebClient` + `WebProxy` +
  `UseDefaultCredentials` passe avec les credentials Windows, modèle :
  `target/fetch-viz-libs.ps1`. Les 4 bibliothèques JS du site (vega, vega-lite, vega-embed,
  papaparse) sont vendues dans `viz/` : le site est autonome, sans CDN.

Rendre compte en résumant les sections et les constats du rapport, ce que disent Jira et DORA, les
pièces en échec s'il y en a, et les limites signalées (plafonds atteints, données absentes).
