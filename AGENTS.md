# Instructions pour les agents

Ce fichier est la seule source des instructions d'agent du dépôt. OpenCode le lit directement ;
Claude Code le lit par `CLAUDE.md`, qui ne fait que l'importer. Une règle nouvelle va ici, ou dans
un skill si elle ne sert qu'à une tâche.

Le dépôt : des outils d'audit en lecture seule (SonarQube, GitLab, Jira, GoCD), en Java, lancés
avec JBang. Utilisation : `README.md`. Développement et CI : `TOOLS.md`. Structure :
`ARCHITECTURE.md`. Colonnes des CSV : `COLUMNS.md`.

## Règles de travail

- **Jamais de push sur `main`.** Une branche, puis une PR (`gh pr create --fill`). On ne pousse que
  si l'utilisateur l'a demandé. La PR se fusionne seule quand le check `verify` est vert.
- **`./verify` vert avant tout push.** Le hook `pre-push` le lance. Jamais `--no-verify` : les deux
  outils le refusent (voir « Garde-fous »). `git config core.hooksPath` doit répondre `.githooks`.
  Comment faire passer les gates sans les assouplir : skill `verifier-qualite`.
- **Aucune donnée client dans le dépôt**, ni dans les commits, les PR ou leurs commentaires : pas de
  CSV d'audit, de captures ni rien de `extraction/`, pas de nom de projet ou de personne du client,
  pas de comptage tiré de ses données. Les outils ne tournent que sur le réseau du client.
- **Le journal de travail va dans la PR**, pas dans un fichier du dépôt : décisions, compromis,
  changements de comportement ou de gate, désaccords de revue. Une question qui survit à la PR va
  dans `ARCHITECTURE.md` (« Open questions for the owner »).
- **Une PR est suivie jusqu'à sa fusion** : CI rouge, conflit, commentaires de revue. Skill
  `suivre-pr`.

## Revue automatique des PR

Chaque PR reçoit deux revues, chacune en un commentaire à chaque push : une revue classique
(bugs, cohérence) et une revue anti-slop (ce qui est juste mais ne devrait pas être là). Elles
suivent le skill `revue-pr`, que l'on peut aussi lancer soi-même avant d'ouvrir la PR.

- **Un verdict BLOQUANT bloque la fusion.** Les checks `revue-classique` et `revue-anti-slop` sont
  requis par le ruleset de `main` ; l'un échoue quand sa revue conclut BLOQUANT. À CORRIGER et
  Mineur ne font que commenter : la PR fusionne, et `suivre-pr` traite les constats.
- **Où.** GitHub Actions (`.github/workflows/revue.yml`, `ci/revue-pr.sh`), avec Claude Code et
  Sonnet sur l'abonnement du propriétaire : secret `CLAUDE_CODE_OAUTH_TOKEN`. Sans ce secret, les
  deux checks échouent. Pas de revue côté GitLab.
- **Désaccord avec une revue.** La revue lit la description de la PR, pas ses commentaires : y
  écrire pourquoi le constat ne tient pas, puis relancer le check (`gh run rerun <id> --failed`).
  S'il persiste, c'est à l'utilisateur de trancher. Jamais retoucher le skill pour faire passer une
  PR.

## Skills

Un seul emplacement, `.claude/skills/<nom>/SKILL.md`, lu par Claude Code et par OpenCode, qui
les listent tous les deux avec leur description. Ne pas en tenir de liste ailleurs.

Un skill est écrit pour qu'un modèle plus petit (OpenCode) le suive : des commandes à copier, des
points d'arrêt explicites (« demander », « signaler »), pas de raisonnement implicite. `name` est
le nom du dossier ; `description` dit quand s'en servir.

## Garde-fous

Les mêmes dans les deux outils, à chaque ouverture de session :

- `core.hooksPath` est remis à `.githooks`, si bien que le hook `pre-push` tourne dans chaque clone
  et chaque worktree, même si `./verify` n'y a jamais été lancé ;
- une commande qui contient `--no-verify` est refusée.

Claude Code : `.claude/settings.json`. OpenCode : `.opencode/plugins/garde-fous.js`. Un humain
reçoit les hooks au premier `./verify`. La CI rejoue `./verify` sur chaque PR, quoi qu'il arrive en
local.
