# Architecture du moteur Foot3D

## Assemblage

`engine/build.py` insère les fichiers déclarés par les commentaires `include` de `engine/template.html`, puis le JSON du replay échappé. Le résultat versionné est `engine/index.html`. Les scripts partagent une portée lexicale pour que le fichier fonctionne en accès local. Le mode hors ligne intègre également Three.js r128 avec sa licence.

## Responsabilités

| Fichier dans `engine/src/` | Fonction |
| --- | --- |
| `config.js` | Dimensions du squelette, limites de cadence, fenêtres de frappe, rayon du ballon et budget des ombres. |
| `tracks.js` | Tri des échantillons, recherche dichotomique, interpolation des positions et cumul de phase. |
| `athlete.js` | Maillage articulé par joueur, pondération aux articulations, impression des maillots, accessoires et ombres de contact. |
| `motion.js` | Calcul de la pose à un instant donné, cinématique inverse des jambes, détection des frappes et rotation du ballon. |
| `pitch.js` | Texture du terrain, fibres, usure, lignes, drapeaux et brins de gazon autour de la caméra. |
| `stadium.js` | Anneaux de tribunes, loges, éclairage, affichage périphérique et ciel. |
| `camera.js` | Cinq cadrages, transitions, visibilité des étiquettes et taille apparente du ballon. |
| `annotations.js` | Annotations tactiques et fenêtres temporelles de pause ou de ralenti. |

Le gabarit orchestre la lecture, les commandes, les buts, le chargement et la libération des ressources. La caméra suit les positions sans modifier les pistes. Les coordonnées du replay sont en mètres. Le monde Three.js utilise `(x − longueur/2, z, largeur/2 − y)`. L’avant du joueur est son axe local +Z.

## Rendu et vérification

La pose dépend du temps du replay. Seule la transition entre caméras utilise le temps réel. Le ballon garde un rayon de 11 cm à proximité. Les vues lointaines le grossissent pour garder sa trajectoire lisible. Le gazon géométrique est réservé aux vues basses. Une seule source projette les ombres et le rendu s’arrête en pause après stabilisation de la caméra.

`tests/viewer.cjs` instrumente une copie en mémoire de la version autonome. Il vérifie la pose après un retour arrière, les appuis, la frappe, les cinq caméras, le score, les effets de lecture, le portrait et le rechargement. Le rendu logiciel aide à détecter les erreurs WebGL. Il ne prédit pas la fluidité sur une carte graphique donnée.
