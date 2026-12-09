# Feuille de route — Bouquinote

Mise à jour le 9 décembre 2026. L'audit complet et le backlog sont dans le document « Bouquinote — Audit, backlog et feuille de route ».

## En attente de validation de Julie

| Action | Pourquoi | Ce que ça touche |
|---|---|---|
| Fusionner la branche `audit/decembre-2026` dans `main` | Publier les corrections et le carnet de modération | Le site en ligne (GitHub Pages) |
| Déployer la fonction Edge `community-moderation` | Sans elle, la page de modération affiche une erreur | Supabase (production) |
| Retirer les 111 PDF et 3 ZIP du dépôt public, puis purger l'historique Git | Œuvres sous droits téléchargeables par tout le monde, y compris la bibliothèque « privée » | Dépôt GitHub, réécriture de l'historique |
| Désactiver `catalogue-import-novembre` et `catalogue-import-30nov` | Fonctions d'import ponctuel encore actives sans vérification du jeton | Supabase (production) |
| Sortir les tables `ic_*` (IndusClip) du projet Supabase de Bouquinote | Deux projets mélangés ; 3 fonctions exécutables sans connexion | Supabase (production) |
| Clarifier Manga / BD / Magazine | « BD et manga » existe dans Fiction, Jeunesse et Manga ; aucun livre en Manga | Liste des genres |

## Prochaines étapes

1. **Communauté** : réunir les questions des lecteurs (aujourd'hui en double dans Firestore et Supabase) dans un seul système ; permettre à chaque lecteur de supprimer son propre commentaire de critique.
2. **Design** : revue page par page sur téléphone (menu horizontal coupé sans indication de défilement, pages Manga et Magazine encore vides).
3. **Tutoriels** : vérifier les 18 étapes qui demandent un compte connecté ; afficher le nombre réel de livres ; enregistrer la narration avec ta voix (fichiers dans `videos/narration/v2/`).
4. **Catalogue** : une seule source de vérité (Supabase), fusion des 4 doublons, 72 couvertures floues à remplacer, 22 résumés de chapitre générés par mots-clés à réécrire.
5. **Lecteur PDF** : tests connectés sur mobile et ordinateur (surlignage, gomme, reprise, synchronisation).

## Erreurs connues restantes
- Les e-mails envoyés par `secure-account` pointent encore vers l'ancienne adresse `Lecture-Entre-Les-Lignes`.
- Les critiques visent des identifiants du catalogue statique (`liv0006`) absents de Supabase : signe des 5 sources de catalogue.
- Supabase Auth : protection contre les mots de passe divulgués désactivée.
