---
name: rapport-projet-gitlab
description: Produire le dossier complet d'un seul projet GitLab : rapport GitLab (GitLabProjectReport), tickets Jira (JiraExtract, 90 jours), DORA (DoraProject), et comment tout voir dans la viz (fiche projet). À utiliser quand on veut regarder un projet précis de près ou produire son dossier.
metadata:
  opencode/slash: "true"
---

# Dossier d'un projet (GitLab + Jira + DORA)

Lecture seule. Un seul projet, déjà choisi (sinon, utiliser `audit-sonar-gitlab` pour le
trouver). Les données sont celles du client : rien ne se commite ni ne sort de l'entreprise.

En une commande (bash ; Git Bash sous Windows), le dossier entier dans `public/projets/<chemin>/`,
sans écraser le dossier d'un autre projet ni le rapport d'ensemble, et visible dans la fiche projet :

```bash
JIRA_INSECURE=true DORA_TAG_PATTERN='^\d+\.\d+\.\d+\.\d+$' ci/build-project.sh groupe/projet <clé Jira>
```

Le détail de chaque pièce suit. Trois outils indépendants, chacun une pièce du dossier :

| Pièce | Outil | Sortie |
|---|---|---|
| Rapport GitLab (commits, bus factor, MR) | `GitLabProjectReport` | console, ou `target/rapport-<projet>.txt` |
| Tickets Jira (travail reçu, cycle, sprints) | `JiraExtract` | `extraction/jira/jira-*.csv` |
| DORA (4 mesures) | `DoraProject` | `extraction/<projet>/dora/dora.html` |

## 1. Rapport GitLab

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

## 2. Tickets Jira (JiraExtract)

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

## 3. DORA (DoraProject)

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

## 4. Voir le tout dans la viz

1. Site : `powershell -File target/build-viz.ps1` (chaîne complète → `public/`).
2. Jira : `powershell -File target/add-jira-to-viz.ps1` (copie les `jira-*.csv` dans
   `public/data/` et les inscrit au manifeste — **à refaire après chaque rebuild**, sinon la
   fiche n'a pas sa section Jira).
3. Servir : `python -m http.server 8000 -d public` (en `file://` la page ne peut pas fetcher
   ses CSV).
   - **Résultat global** : `http://localhost:8000/index.html`
   - **Projet** : `http://localhost:8000/projet.html` → chercher la clé ou le chemin →
     choisir le projet → dans la section Jira, choisir la clé Jira une fois.
4. DORA : ouvrir directement `extraction/<projet>/dora/dora.html` (autonome, `file://` marche).

**Fichiers à ouvrir (résumé)** : `public/index.html` (global), `public/projet.html` (fiche),
`extraction/<projet>/dora/dora.html` (DORA), `target/rapport-<projet>.txt` (rapport GitLab).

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

Rendre compte en résumant les sections et les constats, et en citant les limites signalées par
le rapport (plafonds atteints, données absentes).
