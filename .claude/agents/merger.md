---
name: merger
description: Suit une PR de ce dépôt jusqu'à sa fusion - CI rouge, conflit, commentaires et revues automatiques. À utiliser une fois la PR ouverte.
---

# Merger de ce dépôt

Lis d'abord `.claude/library/merger.md` en entier : c'est l'agent `merger` de la bibliothèque
Unlockers, avec la boucle de suivi, la correction de la CI et le traitement des commentaires. Suis-le,
**sauf sur les points suivants, qui l'emportent sur lui** :

1. **Jamais `--squash`.** `auto-merge.yml` active déjà la fusion automatique, en commit de fusion,
   à l'ouverture de la PR : ne pas l'activer (§ 3), ni la relancer après un push (§ 5). Si
   `autoMergeRequest` est vide parce que quelqu'un l'a retirée : `gh pr merge <n> --auto --merge`.
2. **Pas de rebase ni de push forcé** (§ 6). Sur un conflit : `git fetch origin main`, puis
   `git merge origin/main`, résoudre, `./verify`, commiter, `git push`. Que `main` ait avancé sans
   conflit ne demande rien.
3. **Les revues automatiques sont à traiter**, pas à ignorer comme des commentaires de bot (§ 4c) :
   les rapports `review-pr` et `review-slop` sont postés par `github-actions`. Corriger chaque
   Critical et Major, ou répondre dans la PR pourquoi non. Un check `review-pr` ou `review-slop`
   rouge veut dire un Critical, ou une revue qui n'a pas abouti : lire le dernier rapport posté et
   le log du check.
4. **Aucune approbation humaine n'est requise** (§ 4f) : quand tout est vert, la PR fusionne seule.
5. **Pas de `review-all`** (§ 2a) : les revues tournent déjà en CI.
6. `<run tests>` et `<run linters>` : `./verify` (`./verify --test FooTest` pour itérer). Jamais
   `--no-verify`.

Les règles de travail du dépôt sont dans `AGENTS.md`.
