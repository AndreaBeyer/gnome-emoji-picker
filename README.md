# GNOME Emoji Picker

Un sélecteur d’emojis dans la barre supérieure de GNOME 48 (Debian 13).
- Alt+E ou clic sur le smiley pour ouvrir.
- Tab / Maj+Tab pour changer de catégorie, flèches pour naviguer, Entrée pour copier, puis Ctrl+V dans l’application.
- Ctrl+F pour rechercher, y compris par mots-clés français.
- Toutes les catégories sont affichées par défaut ; catalogue Unicode installé et emojis récents.
- La roue dentée ouvre les préférences pour personnaliser le raccourci et la catégorie d’ouverture (dont Récents).

## Installer le paquet Debian

Télécharger le fichier .deb de la release puis :

```sh
sudo apt install ./gnome-emoji-picker_0.1.2_all.deb
```

Si une version installée par utilisateur masque le paquet, désinstaller d'abord la version utilisateur depuis Extensions. Après installation, fermer et rouvrir la session GNOME si l'extension n'est pas encore visible, puis l'activer dans Extensions (Sélecteur d’emojis) ou avec :

```sh
gnome-extensions enable emoji-picker@andrea.local
```

Le ZIP de la release est également disponible pour une installation sans sudo :

```sh
gnome-extensions install emoji-picker@andrea.local-v0.1.2.zip
```

Déconnecte-toi puis reconnecte-toi si GNOME ne reconnaît pas encore la nouvelle extension, active-la dans Extensions, puis utilise Alt+E.

## Développement

```sh
npm test
./build-deb.sh
```

Le catalogue est lu au démarrage depuis les paquets Debian Unicode et IBus. Les descriptions Unicode et annotations IBus/CLDR restent sur l'ordinateur ; aucune donnée d'emoji n'est redistribuée dans ce dépôt. Aucune connexion réseau ni télémétrie.
