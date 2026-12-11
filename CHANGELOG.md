# Journal des modifications — Bouquinote

Seules les actions réellement effectuées et testées sont notées ici.

## 11 décembre 2026 (23 h) — publié

### Retiré
- `ressources.html` : les tutoriels guidés « Proposer un livre et suivre sa demande » (télé verte) et « Découvrir et comparer les abonnements » (télé violette), à la demande de Julie. La page Tutoriels ne contient plus que les 3 vidéos commentées.

### Testé
- Serveur local + Chromium : les 3 vidéos se chargent toujours (45, 50, 47 s, sous-titres présents).

## 11 décembre 2026 — publié sur GitHub Pages (commit ef3b3e5)

### Ajouté
- 3 tutoriels vidéo commentés (1080p, voix ElevenLabs « Marion F. », sous-titres WebVTT), filmés sur le vrai site, sans carte de présentation au début :
  - `videos/tuto-chercher-et-lire.mp4` + `.vtt` (45 s)
  - `videos/tuto-trouver-par-genre.mp4` + `.vtt` (50 s)
  - `videos/tuto-surligner.mp4` + `.vtt` (47 s)
- Images d'affiche : `images/tutos/affiche-chercher.jpg`, `affiche-genres.jpg`, `affiche-surligner.jpg`.

### Modifié
- `ressources.html` : les tutoriels guidés « Chercher un livre et le lire », « Parcourir les genres et sous-genres » et « Surligner, créer une fiche et composer un journal » sont remplacés par les 3 vidéos, dans les mêmes télés de couleur, en pleine largeur. « Proposer un livre » et « Abonnements » restent inchangés.
- `index.html` : la télé de l'accueil lit `tuto-chercher-et-lire.mp4` (au lieu de `chercher-livre-et-lire.mp4`), avec son sous-titre. L'image d'affiche (la dame à la loupe) est conservée. Mention « Tutoriel · 45 secondes ».

### Publié et vérifié
- Poussé sur `main` le 11/12 à ~23 h, déploiement GitHub Pages réussi ; la page Tutoriels en ligne liste bien les 3 vidéos.
- Publié en même temps : la mise à jour des dates du sitemap (commit dcbfe81 du 6 décembre).

### Testé (serveur local + Chromium)
- Les 3 vidéos de la page Tutoriels se chargent et se lisent (durées 45, 50, 47 s ; 1 piste de sous-titres chacune).
- La télé de l'accueil garde son affiche, puis lit la nouvelle vidéo (lecture vérifiée à 6 s).
- Aucune nouvelle erreur JavaScript (l'erreur `request-service.js` vient du blocage réseau de l'environnement de test, elle existait avant).
