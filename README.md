# Ski Carving

App iPhone pour analyser ton niveau de ski, surtout le carving, avec un AirPod fixé à la chaussure.

## Fonctionnalités

- **Enregistrement** : AirPod sur la chaussure + GPS, y compris iPhone verrouillé (autoriser la localisation « Toujours »).
  Les descentes et les montées en télésiège sont détectées automatiquement.
- **En direct** : jauge d'inclinaison de la chaussure ; sur le télésiège, bilan de la descente qui vient de se terminer.
- **Analyse de chaque descente** : virages détectés, angle de carre (gauche / droite), virages carvés ou dérapés,
  rythme, fluidité, sauts, vitesse, distance, dénivelé, score carving sur 100 et conseils.
- **Progression** : score par sortie, niveau par couleur de piste (moyenne des 3 dernières sorties), évolution des indicateurs.
- **Partage** : bouton « Partager » sur l'analyse d'une descente (résumé texte).
- **Sorties** : appui long sur une sortie (écran Ta saison) pour renommer son lieu ou la supprimer.
- **Reprise après plantage** : une sortie interrompue (app fermée, batterie vide) est reconstruite au lancement
  à partir de ses fichiers bruts.
- **Alertes** : bandeau rouge et vibration si l'AirPod n'envoie plus rien ; vibration quand la calibration
  est finie et quand une descente vient d'être analysée.
- Présentation en 3 étapes au premier lancement.
- Écran de test du capteur : toucher la pastille « AirPod » sur l'accueil.

## Comment l'analyse fonctionne

- Descentes : vitesse verticale GPS lissée (`src/analysis/segmentation.ts`).
- Inclinaison : on prend la posture de la chaussure aux changements de carre comme référence « à plat »,
  puis l'axe sur lequel la gravité oscille le plus comme axe de roulis. Ça marche quel que soit le sens de fixation de l'AirPod.
- Carvé ou dérapé : un virage carvé tourne d'environ g·tan(angle)/vitesse ; si la chaussure pivote beaucoup plus
  que ça, le virage est dérapé (`src/analysis/turns.ts`).
- Les seuils sont regroupés dans `SEGMENT` et `TURNS` pour être ajustés après les premiers tests sur les pistes.
- Vérification sur une journée simulée : `npm run test:analyse`.

## Installer l'app sur ton iPhone (sans Mac)

1. À chaque push sur `main`, GitHub compile l'app sur un Mac (onglet **Actions**, workflow
   « Build iOS (IPA pour SideStore) », environ 15 à 25 minutes). Tu peux aussi le lancer à la main avec
   **Run workflow**.
2. Sur ton iPhone, ouvre la dernière exécution réussie dans Safari (connecté à GitHub), puis télécharge
   l'artefact **SkiCarving-ipa**. Tu obtiens un `.zip` : ouvre-le dans l'app Fichiers pour récupérer `SkiCarving.ipa`.
3. Dans SideStore, onglet **My Apps**, appuie sur **+** et choisis `SkiCarving.ipa`.
4. SideStore la rafraîchit tous les 7 jours (contrainte de l'identifiant Apple gratuit).

## Structure

- `src/app/` : écrans (Expo Router).
- `src/analysis/` : analyse (TypeScript pur, testable sans iPhone).
- `src/recording/` : enregistrement AirPod + GPS.
- `src/storage/` : sauvegarde des sorties (`Documents/sessions/<id>/`).
- `modules/headphone-motion/` : module natif Swift qui lit les capteurs des AirPods (`CMHeadphoneMotionManager`).
- `.github/workflows/ios-build.yml` : compilation de l'IPA non signée.

Le dossier `ios/` est généré par `expo prebuild` et n'est pas versionné.
