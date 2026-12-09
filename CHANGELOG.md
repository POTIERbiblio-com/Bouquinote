# Journal des modifications — Bouquinote

Seules les actions réellement effectuées et testées figurent ici.

## 9 décembre 2026 — branche `audit/decembre-2026` (non publiée en production)

### Corrigé
- **Atelier catalogue** (`js/admin-catalogue.js`) : guillemet manquant ligne 86. L'erreur de syntaxe empêchait tout le script de l'atelier de se charger. Vérifié avec `node --check`.
- **Alerte « Ton carnet ne s'est pas synchronisé »** (`js/app.js`) : elle ne s'affiche plus pour un visiteur sans compte, qui n'a pas de carnet à synchroniser. Elle reste affichée pour un compte connecté ou déjà connecté sur l'appareil.
- **Page Critiques** (`js/app.js`) : les livres s'affichent par paquets de 24 avec un bouton « Afficher plus ». Sur téléphone, la page passe de 33 900 px à 7 850 px de haut. Le paquet repart à 24 quand un filtre change. Testé dans Chrome (390 px).
- **Tutoriel « Chercher un livre et le lire »** (`videos/narration/v2/etapes.json`) : la première étape visait un bouton qui n'existe plus sur l'accueil. Elle vise maintenant le bouton « Chercher un livre » du bandeau.

### Ajouté
- **Carnet de modération de la communauté** (`moderation.html`, `js/moderation-quentin.js`, `css/moderation.css`), réservé à Quentin :
  - chiffres de la communauté (critiques, note moyenne, commentaires, questions, réponses, questions sans réponse, j'aime, activité des 7 derniers jours) ;
  - questions les plus aimées et questions sans réponse ;
  - fil de toutes les publications, filtrable par type et par recherche ;
  - suppression d'une critique, d'un commentaire, d'une question ou d'une réponse (les éléments liés partent en cascade).
- **Fonction Edge `community-moderation`** (`supabase/functions/community-moderation/`) : vérifie le jeton Firebase (signature, émetteur, audience) et exige l'adresse vérifiée de Quentin avant toute lecture ou suppression. **Écrite et testée, pas encore déployée.**
- Lien « Modération » dans la barre Espace Quentin (`js/quentin-nav.js`).
- **Outil de contrôle qualité du catalogue** (`scripts/controle_qualite_catalogue.py`) : lit toutes les sources de fiches (et un export Supabase) et signale les problèmes classés en bloquant, à corriger ou à améliorer.

### Tests
- `tests/edge/run.sh` : 11 tests Deno de la fonction de modération (accès refusé sans jeton, avec une fausse signature, pour un autre compte, pour une adresse non vérifiée ; actions invalides ; suppression ; filtre du fil). 11/11 réussis.
- `tests/ui_moderation.py` : la page de modération testée dans Chrome (ordinateur et téléphone) avec un service simulé. Affichage, filtre et suppression fonctionnent ; un autre compte ou un visiteur voit le message d'accès réservé.
- `tests/verifier_tutoriels.py` : contrôle des 44 étapes des tutoriels. 26 étapes trouvées et visibles. 18 étapes visent des formulaires qui n'apparaissent qu'avec un compte connecté : elles n'ont pas pu être vérifiées ici.
- Vérification des liens : aucun lien interne cassé sur les 278 pages HTML.
