---
name: revue-pr
description: Relire une pull request ou une branche de ce dépôt avec une lentille, classique (bugs, cohérence, règles du dépôt) ou anti-slop (code et prose justes mais superflus, commentaires bavards, abstractions inutiles, tests qui ne testent rien, texte qui sonne IA). À utiliser pour relire une PR, une branche ou son propre travail avant de l'ouvrir, et dans la revue automatique de la CI.
metadata:
  opencode/slash: "true"
---

# Revue d'une PR

Une revue applique **une** lentille et rend **un** rapport. Les deux lentilles :

- `classique` : `.claude/skills/revue-pr/classique.md` ;
- `anti-slop` : `.claude/skills/revue-pr/anti-slop.md`.

Les deux revues d'une PR sont deux passes séparées, avec deux rapports. Lire le fichier de la
lentille en entier avant de commencer.

La revue est en lecture seule : ne rien modifier, ne rien commiter, ne rien poster. Corriger est
une autre étape, demandée à part. En CI, c'est le workflow qui poste le rapport.

## 1. Ce qui est relu

Entrée : un numéro de PR, une branche, ou rien (la branche courante). Base : `origin/main`.

```bash
gh pr view <n> --json title,body,baseRefName,headRefName,headRefOid   # si un numéro est donné
git fetch origin main
git log --oneline origin/main..HEAD          # ce que l'auteur a fait, et ce qu'il en dit
git diff origin/main...HEAD --stat           # la forme du changement
git diff origin/main...HEAD                  # la surface de revue
```

Trois points dans `origin/main...HEAD` : le diff part de la base commune, sans ce qui est arrivé
sur `main` depuis. En CI, le diff est déjà dans un fichier : le prompt donne son chemin.

Lire aussi la description de la PR et l'issue qu'elle ferme : la revue juge le changement contre ce
qu'il dit faire.

## 2. Être exhaustif

- **Lire chaque fichier modifié en entier**, pas seulement les lignes du diff.
- **Chercher les fichiers frères qui n'ont pas changé.** Un changement fait à un skill, une doc, un
  outil, un workflow GitHub peut manquer à ses frères (les autres skills, `.gitlab-ci.yml`,
  `README.md` et `TOOLS.md`…). Un oubli ne laisse aucune ligne dans le diff.
- **Chercher chaque appelant** d'une méthode publique modifiée (`grep -rn`).
- **Ne pas s'arrêter au premier constat.** La revue est finie quand chaque point de la lentille a
  été appliqué à chaque fichier. Chaque occurrence a sa propre ligne : jamais « et ailleurs ».
- **Confirmer avant d'écrire.** Un résultat de `grep` est un candidat : relire le code autour.
- Un rapport vide est un bon résultat quand rien ne tient.

## 3. Gravité

| Gravité | Sens |
|---|---|
| **Bloquant** | Faux, dangereux, ou contraire à une règle explicite du dépôt (`AGENTS.md`). À corriger avant la fusion. |
| **À corriger** | Un coût réel, payé plus tard : dire qui le paie et quand. À corriger dans cette PR ou dans une suivante. |
| **Mineur** | Mieux sans, ne gêne rien. |

Un constat « À corriger » nomme qui paie : un utilisateur qui reçoit un chiffre faux, ou le
prochain changement qui devra le contourner. Sans cela, c'est « Mineur » ou rien.

## 4. Rapport

En français, en Markdown, dans le fichier que le prompt indique (sinon
`target/revue-<lentille>.md`, ignoré par git). Jamais de donnée client dedans.

```markdown
## Revue <lentille>

Commit relu : <sha court>

### 1. <titre court>
**Où :** chemin/du/fichier:ligne
**Gravité :** Bloquant | À corriger | Mineur
**Problème :** ce qui ne va pas, en une ou deux phrases
**Conséquence :** ce qui casse ou ce que ça coûte, concrètement
**Proposition :** la modification précise (supprimer, déplacer, remplacer par…)

…

**Bilan :** X bloquant, Y à corriger, Z mineur. <Un paragraphe : ce qu'il faut retenir.>

Verdict : <OK | À CORRIGER | BLOQUANT>
```

La dernière ligne est exactement `Verdict : OK`, `Verdict : À CORRIGER` ou `Verdict : BLOQUANT` :
la CI la lit. BLOQUANT dès qu'un constat est bloquant ; À CORRIGER dès qu'un constat est à
corriger ; sinon OK. Sans constat, le rapport dit en une phrase ce qui a été relu, puis
`Verdict : OK`.
