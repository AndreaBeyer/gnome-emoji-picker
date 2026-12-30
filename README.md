# GNOME Emoji Picker

Un sélecteur d’emojis dans la barre supérieure de GNOME 48 (Debian 13).
- Alt+E ou clic sur le smiley pour ouvrir.
- Tab / Maj+Tab pour changer de catégorie, flèches pour naviguer, Entrée pour insérer dans le champ actif. Si la saisie directe n’est pas disponible, le collage automatique utilise le presse-papiers en signalant à CopyQ (s’il est installé et actif) de ne pas l’enregistrer dans l’historique. La copie simple (puis Ctrl+V) reste disponible dans les préférences.
- Ctrl+F pour rechercher, y compris par mots-clés français.
- Toutes les catégories sont affichées par défaut ; catalogue Unicode installé et emojis récents. Dans Récents, les 40 emojis les plus utilisés sont classés par fréquence, puis par dernière utilisation en cas d’égalité. Les compteurs restent locaux.
- La roue dentée ouvre les préférences pour personnaliser le raccourci, la catégorie d’ouverture (dont Récents) et le mode d’insertion. Le collage automatique peut ne pas être compatible avec toutes les applications (par exemple les terminaux nécessitant Ctrl+Maj+V).

## Installer le paquet Debian

Télécharger le fichier .deb de la release puis :

```sh
sudo apt install ./gnome-emoji-picker_0.1.3_all.deb
```

Si une version installée par utilisateur masque le paquet, désinstaller d'abord la version utilisateur depuis Extensions. Après installation, fermer et rouvrir la session GNOME si l'extension n'est pas encore visible, puis l'activer dans Extensions (Sélecteur d’emojis) ou avec :

```sh
gnome-extensions enable emoji-picker@andrea.local
```

Le ZIP de la release est également disponible pour une installation sans sudo :

```sh
gnome-extensions install emoji-picker@andrea.local-v0.1.3.zip
```

Déconnecte-toi puis reconnecte-toi si GNOME ne reconnaît pas encore la nouvelle extension, active-la dans Extensions, puis utilise Alt+E. Pour mettre à jour une installation locale existante depuis les sources, utilise `./install-local.sh` (remplacement atomique des fichiers), puis reconnecte-toi.

## Développement

```sh
npm test
./build-deb.sh
./install-local.sh  # installation locale et mise à jour sans sudo
```

Le catalogue est lu au démarrage depuis les paquets Debian Unicode et IBus. Les descriptions Unicode et annotations IBus/CLDR restent sur l'ordinateur ; aucune donnée d'emoji n'est redistribuée dans ce dépôt. Aucune connexion réseau ni télémétrie.
