# Suivi des progrès Minecraft 1.21.1

Application web pour suivre les 122 progrès (*advancements*) de Minecraft 1.21.1 Java.
Les progrès sont affichés sous forme de mind-map zoomable, reliés par des flèches selon
le chemin logique parent → enfant propre à chaque onglet du jeu.

---

## Fonctionnalités

- Canevas zoomable (molette) et déplaçable (glisser)
- Cartes reliées par des flèches Bézier parent → enfant
- Validation au clic : bordure verte, son de réussite (son distinct pour un progrès final sans suite)
- Validation en cascade : valider un progrès valide automatiquement tous ses prérequis ; dé-valider retire tous ses successeurs
- To-do latérale avec la méthode d'obtention et navigation vers la carte
- Barre de progression globale (X / 122 validés)
- Sauvegarde automatique dans le navigateur (localStorage)
- Bouton de réinitialisation complète avec confirmation

---

## Utilisation

### En ligne

> **Voir la démo : `https://muki72.github.io/mc-advancements-tracker/`

### En local

L'application charge `data.txt` via `fetch()` — le navigateur bloque cet appel en accès
direct au fichier (`file://`). Il faut un petit serveur local :

- **VS Code** : installer l'extension *Live Server*, puis clic droit sur `index.html` → *Open with Live Server*.
- **WAMP / MAMP / tout autre serveur HTTP local** : placer le dossier dans le répertoire web et ouvrir l'URL correspondante.

Un simple double-clic sur `index.html` ne fonctionnera pas.

---

## Données

122 progrès répartis en cinq onglets : **Minecraft**, **Nether**, **The End**, **Aventure**, **Agriculture**.

Chaque progrès contient :
- Nom français et nom anglais officiel
- Méthode d'obtention complète (100 %)
- Astuce pratique
- Chemin logique d'obtention (prérequis → successeurs)

Les progrès sont ordonnés selon le chemin logique d'obtention, de la racine de chaque onglet jusqu'aux progrès finaux.

---

## Technique

HTML / CSS / JavaScript pur — aucune dépendance, aucun framework, aucune étape de build.

---

## Crédits et mentions

Projet fan non officiel, sans affiliation avec Mojang Studios ni Microsoft.
Minecraft est une marque déposée de Mojang Studios. Les icônes proviennent des
textures du jeu et restent la propriété de leurs ayants droit. Usage non commercial.
