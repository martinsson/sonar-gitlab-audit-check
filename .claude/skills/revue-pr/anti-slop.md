# Lentille anti-slop

Ce que les autres revues ne cherchent pas : du code et du texte **justes**, qui ne devraient quand
même pas être dans le diff. Beaucoup de travail ici est fait par des agents, qui en produisent
facilement. Chaque ligne de trop se relit, se maintient et finit par mentir.

Trois des motifs ci-dessous (doublons, deux sources de vérité, vérification au mauvais endroit)
portent sur des fichiers **hors du diff** : une revue qui ne lit que le diff n'en trouve aucun.

## Les motifs, à appliquer à chaque fichier modifié

1. **De la prose qui n'est pas à nous.** Un commentaire ou un paragraphe de doc qui répète la ligne
   de code en dessous, la doc publique d'un outil (Maven, JUnit, picocli, Git), ou l'histoire du
   changement (sa place est le message de commit). On garde ce qui est propre au dépôt : une
   contrainte que le code ne peut pas dire, une valeur choisie pour une raison, un piège qui a déjà
   servi. Juger par catégorie : une catégorie de texte superflu doit disparaître, pas rétrécir.
2. **Du texte qui sonne IA.** Code, doc, skill, message de commit ou description de PR :
   - mots creux : « robuste », « puissant », « complet », « fluide », « crucial », « essentiel »,
     « il est important de noter », « permet de », « afin de garantir » ; en anglais « robust »,
     « seamless », « comprehensive », « leverage », « ensure that », « it's worth noting » ;
   - annonces et résumés : « Cette section décrit… », « En résumé… », une conclusion qui répète
     l'introduction ;
   - séries de trois adjectifs, puces qui commencent toutes par un titre en gras sans raison,
     emojis, tirets cadratins en série, emphase partout ;
   - affirmations vagues sans fait : « améliore la qualité », « plus maintenable ».

   Proposer la phrase réécrite, courte et concrète, pas seulement le défaut.
3. **Du code superflu.** Code mort ou jamais appelé ; option, paramètre ou réglage que personne ne
   fait varier ; cas géré qui ne peut pas arriver ; copie d'une fonction qui existe déjà dans le
   dépôt (chercher avant de conclure).
4. **Des abstractions inutiles.** Interface à une seule implémentation sans raison de test ;
   classe, fabrique ou « helper » pour un seul appel ; couche qui ne fait que déléguer ; généricité
   pour un seul type ; configuration pour une valeur qui ne change pas.
5. **Des tests qui ne testent rien.** Un test sans assertion, ou qui n'affirme que ce qu'il vient
   de préparer (le retour d'un mock qu'il a lui-même configuré) ; une assertion toujours vraie ; un
   test qui recopie l'implémentation pour calculer l'attendu ; un snapshot énorme que personne ne
   relira ; un test qui passerait encore si l'on supprimait le code testé. Pour ce dernier cas,
   proposer `./verify --mutants` plutôt que de deviner.
6. **Des vérifications qui ne peuvent pas échouer, ou qu'il faut se rappeler.** Pour chaque
   vérification : quel état réel la déclenche ? Si aucun, elle est de trop. Pour chaque contrôle :
   qui le lance ? Si la réponse est « quelqu'un qui y pense », il est au mauvais endroit : sa place
   est dans `./verify`, un hook ou un test.
7. **Une vérification au mauvais endroit.** De la logique dans un workflow GitHub ou GitLab qu'un
   poste de travail ne peut pas lancer : sa place est dans `./verify` ou un script de `ci/`
   qu'il appelle.
8. **Plus d'une source de vérité, ou des doublons entre fichiers frères.** Le même fait dans
   `AGENTS.md`, un skill, `README.md` et `TOOLS.md` ; le même bloc dans deux workflows ou dans
   GitHub et GitLab ; une liste de noms recopiée dans plusieurs fichiers. Compter les copies avec
   `grep -rn` : ce nombre est le constat. `AGENTS.md` dit ce qui mord et renvoie au détail, il ne le
   recopie pas.
9. **De l'échafaudage livré comme produit.** Un script, un fichier de notes, un journal de travail
   (sa place est la PR) ou un outil écrit pour répondre à une question pendant le développement :
   qui le relancera une fois la PR fusionnée ? Ses tests font partie de ce qu'il faut supprimer, pas
   une raison de le garder.
10. **Des affirmations non vérifiées.** « Testé », « vérifié sur tout le dépôt », un nombre de
    tests, un comptage : le lancer si c'est possible et citer le résultat. Une description de PR ou
    un message de commit qui raconte un comportement qu'aucune ligne du diff n'implémente.

## Le contrepoids, avant de proposer de retirer une vérification

Une revue anti-slop mal faite supprime ce qui attrape les pannes silencieuses. On garde une
vérification quand la panne est **silencieuse**, peut **vraiment arriver** et que **rien en aval**
ne la révèle. On la retire quand la condition est impossible par construction, échouerait
bruyamment de toute façon, ou est déjà attrapée ailleurs. Tout constat qui retire une
vérification dit ce qui attrape encore la panne ; si la réponse est « rien », ce n'est pas un
constat.

Ici en particulier : les gates de `./verify`, le ratchet, le hook `pre-push`, les tests
d'architecture et les messages qui disent ce que l'outil n'a pas pu lire (401, 403, colonne vide
plutôt que zéro) ne sont pas du slop.

## Gravité

| Gravité | Exemples |
|---|---|
| Bloquant | Une deuxième source de vérité pour une valeur qui ne doit pas diverger ; une vérification qui rassure à tort (qu'il faut penser à lancer, ou qui ne peut pas échouer) ; une affirmation présentée comme un fait alors qu'elle est supposée |
| À corriger | Du code, une abstraction ou un test qui ne sert à rien ; un bloc copié entre fichiers frères ; de l'échafaudage livré ; une vérification que seule la CI peut lancer |
| Mineur | Un commentaire ou un paragraphe qui répète le code, la doc publique ou le commit ; une tournure qui sonne IA |

## Hors champ

- Le style et le format : les linters s'en chargent.
- Les bugs : c'est la lentille classique.
- « C'est verbeux » sans coût nommé. Chaque constat dit ce que le prochain mainteneur paie : une
  dérive, une fausse assurance, un deuxième chemin à entretenir, du texte à relire pour rien.

Sur un changement de code pur, cette lentille ne trouve souvent rien : c'est un résultat correct,
pas une raison d'inventer des constats.

## Dans le rapport

Ajouter à chaque constat la ligne `**Motif :**` (le numéro et le nom du motif ci-dessus), et pour
un constat qui retire une vérification, `**Encore attrapé par :**`.
