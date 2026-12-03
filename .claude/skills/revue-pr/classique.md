# Lentille classique

Volontairement légère : ce que `./verify` ne voit pas. Format, style, complexité, couverture,
règles PMD, Checkstyle, Error Prone et NullAway, architecture (ArchUnit) : les gates s'en chargent.
Ne pas les répéter.

## Ce qu'on cherche, dans chaque fichier modifié

1. **Bugs.** Condition inversée, borne décalée, `null` ou liste vide non traités là où ils arrivent
   vraiment, exception avalée, ressource non fermée, division par zéro, date ou fuseau mal
   interprétés, tri ou dédoublonnage qui change un résultat.
2. **Lecture seule.** Les outils ne modifient rien sur Sonar, GitLab, Jira ni GoCD. Un appel qui
   écrit (PUT, DELETE, PATCH, un POST REST, une mutation GraphQL) est **bloquant**, sauf si la PR
   l'explique et que l'utilisateur l'a voulu. Le POST de requêtes GraphQL en lecture
   (`Gitlab.java`) est normal.
3. **Données client et secrets.** Un nom de projet, de groupe, de personne ou un comptage réel dans
   le code, les tests, la doc, un message de commit ou la PR ; un jeton affiché, loggé ou écrit dans
   un fichier. **Bloquant.**
4. **Cohérence avec ce que la PR annonce.** Chaque point de la description et de l'issue fermée a
   son code ; aucun changement de comportement n'est passé sous silence (il doit être dans la
   description de la PR).
5. **Doc à jour.** Une option de ligne de commande ajoutée, retirée ou renommée apparaît dans le
   `--help` et dans `README.md` ou `TOOLS.md` ; une colonne de CSV dans `COLUMNS.md` ; un nouvel
   outil dans le tableau du `README.md` ; une règle de travail dans `AGENTS.md`.
6. **Contrat des CSV.** Une colonne renommée ou déplacée casse l'outil qui lit ce CSV (`exchange`)
   et les pages de `viz/` : chercher chaque lecteur.
7. **Tests du comportement.** Le comportement changé a un test qui échouerait sans le changement.
   S'il n'y en a pas, dire lequel manque.
8. **GitHub et GitLab.** Un changement de CI d'un côté (`.github/workflows/`) a-t-il son pendant de
   l'autre (`.gitlab-ci.yml`), ou la PR dit-il pourquoi non ?

## Gravité

| Gravité | Exemples |
|---|---|
| Bloquant | Un chiffre faux dans un rapport ; un appel qui écrit ; une donnée client ou un jeton qui sort |
| À corriger | Une doc qui ment sur une option ; un lecteur de CSV oublié ; un comportement changé sans test |
| Mineur | Un message d'erreur peu clair ; un nom trompeur |
