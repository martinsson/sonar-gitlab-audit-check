# Instructions pour les agents

Ce fichier est la seule source des instructions d'agent du dépôt. OpenCode le lit directement ;
Claude Code le lit par `CLAUDE.md`, qui ne fait que l'importer. Une règle nouvelle va ici, ou dans
un skill si elle ne sert qu'à une tâche.

Le dépôt : des outils d'audit en lecture seule (SonarQube, GitLab, Jira, GoCD), en Java, lancés
avec JBang. Utilisation : `README.md`. Développement et CI : `TOOLS.md`. Structure :
`ARCHITECTURE.md`. Colonnes des CSV : `COLUMNS.md`.

## Règles de travail

- **Jamais de push sur `main`.** Une branche, puis une PR (`gh pr create --fill`). On ne pousse que
  si l'utilisateur l'a demandé. La PR se fusionne seule quand les checks requis sont verts (voir
  « Revue automatique des PR »).
- **`./verify` vert avant tout push.** Le hook `pre-push` le lance. Jamais `--no-verify` : les deux
  outils le refusent (voir « Garde-fous »). Comment faire passer les gates sans les assouplir :
  skill `verifier-qualite`.
- **Aucune donnée client dans le dépôt**, ni dans les commits, les PR ou leurs commentaires : pas de
  CSV d'audit, de captures ni rien de `extraction/`, pas de nom de projet ou de personne du client,
  pas de comptage tiré de ses données. Les outils ne tournent que sur le réseau du client.
- **Le journal de travail va dans la PR**, pas dans un fichier du dépôt : décisions, compromis,
  changements de comportement ou de gate, désaccords de revue. Une question qui survit à la PR va
  dans `ARCHITECTURE.md` (« Open questions for the owner »).
- **Une PR est suivie jusqu'à sa fusion** par l'agent `merger` (voir « Fusion »).

## Revue automatique des PR

Chaque PR reçoit deux revues, chacune en un commentaire à chaque push : `review-pr` (bugs, design,
sécurité, tests, en un passage) et `review-slop` (ce qui est juste mais ne devrait pas être là).

- **Un constat Critical bloque la fusion.** Les checks `review-pr` et `review-slop` sont requis
  par le ruleset de `main` ; l'un échoue quand son rapport compte un Critical, ou quand la revue
  n'a pas rendu de rapport. Les Major et Minor ne font que commenter : l'agent `merger` les traite.
- **Où.** GitHub Actions (`.github/workflows/revue.yml`, `ci/revue-pr.sh`), avec Claude Code et
  Sonnet sur l'abonnement du propriétaire : secret `CLAUDE_CODE_OAUTH_TOKEN`. Sans ce secret, les
  deux checks échouent. Pas de revue côté GitLab.
- **Désaccord.** La revue lit la description de la PR, pas ses commentaires : y écrire pourquoi le
  constat ne tient pas, puis relancer le check (`gh run rerun <id> --failed`). S'il persiste,
  l'utilisateur tranche. Jamais modifier un skill de revue pour faire passer une PR.
- **En local**, avant d'ouvrir la PR : skills `review-pr` et `review-slop`. Les rapports vont dans
  `reviews/`, ignoré par git.

### Ce qu'une revue vérifie dans ce dépôt

Les skills de revue viennent d'une bibliothèque générique ; ce qui suit est propre au dépôt et
l'emporte sur elle.

- **Critical** : un appel qui modifie Sonar, GitLab, Jira ou GoCD (PUT, DELETE, PATCH, POST REST,
  mutation GraphQL ; le POST des requêtes GraphQL de lecture dans `Gitlab.java` est normal) ; une
  donnée client ou un jeton dans le code, les tests, la doc, un commit ou la PR.
- **Major** : une colonne de CSV renommée ou déplacée sans ses lecteurs (`exchange`, `viz/`) ni
  `COLUMNS.md` ; une option de ligne de commande changée sans son `--help`, `README.md` ou
  `TOOLS.md` ; une CI changée sur GitHub sans son pendant dans `.gitlab-ci.yml`, ni raison donnée.
- **Déjà contrôlé par `./verify`**, à ne pas signaler : format, Checkstyle, PMD, Error Prone,
  NullAway, architecture (ArchUnit), couverture, ratchet.
- **Pas du slop** : les gates, le ratchet, le hook `pre-push`, et les messages qui disent ce qu'un
  outil n'a pas pu lire (401, 403, colonne vide plutôt que zéro).
- Les exemples de la bibliothèque sont en Python, le code ici est en Java. Les skills de la
  bibliothèque qui ne sont pas copiés ici (`review-complexity`, `review-testing`, `review-all`,
  `azure-devops-pr`…) ne sont pas disponibles : ne pas les chercher.

## Fusion : l'agent `merger`

`.claude/agents/merger.md`, de la bibliothèque, est lu par Claude Code et déclaré pour OpenCode
dans `.opencode/opencode.json`. Le lancer sur une PR ouverte : dans Claude Code, demander l'agent
`merger` ; dans OpenCode, `@merger` ou `opencode run --agent merger "PR <n>"`. Ce qui diffère ici
de son texte, et l'emporte :

- `auto-merge.yml` active déjà la fusion automatique, en commit de fusion. Jamais
  `gh pr merge --squash` ; si elle a été retirée : `gh pr merge <n> --auto --merge`.
- Aucune approbation humaine n'est requise : rien à demander quand tout est vert.
- Les commentaires de revue postés par `github-actions` sont des revues à traiter, pas des
  commentaires de bot à ignorer : corriger chaque Critical et Major, ou répondre pourquoi non.
- `<run tests>` et `<run linters>` : `./verify` (`./verify --test FooTest` pour itérer).
- Conflit : `git merge origin/main` plutôt qu'un rebase, pour ne pas forcer le push.

## Bibliothèque de skills

`review-pr`, `review-slop`, l'agent `merger` et `.claude/docs/` sont copiés tels quels de
[unlockers-skills-library](https://github.com/unlockers-ai/unlockers-skills-library) ; le commit et
la licence sont dans `.claude/unlockers-skills-library.txt`. Mise à jour : `ci/library-sync.sh
[<ref>]`, puis relire le diff. Ne jamais modifier ces copies : ce qui diffère ici va dans ce
fichier.

## Skills

Un seul emplacement, `.claude/skills/<nom>/SKILL.md`, lu par Claude Code et par OpenCode, qui
les listent tous les deux avec leur description. Ne pas en tenir de liste ailleurs.

Les skills propres au dépôt sont écrits pour qu'un modèle plus petit (OpenCode) les suive : des
commandes à copier, des points d'arrêt explicites (« demander », « signaler »), pas de
raisonnement implicite. `name` est le nom du dossier ; `description` dit quand s'en servir.

## Garde-fous

Les mêmes dans les deux outils, à chaque ouverture de session :

- `./verify --install-hooks` fait pointer `core.hooksPath` sur `.githooks`, si bien que le hook
  `pre-push` tourne dans chaque clone et chaque worktree, même si `./verify` n'y a jamais été lancé ;
- une commande qui contient `--no-verify` est refusée.

Claude Code : `.claude/settings.json`. OpenCode : `.opencode/plugins/garde-fous.js`. Un humain
reçoit les hooks au premier `./verify`. La CI rejoue `./verify` sur chaque PR, quoi qu'il arrive en
local.
