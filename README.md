# Ski Carving

App iPhone pour analyser ton niveau de ski, surtout le carving, avec un AirPod fixé à la chaussure.

## Où on en est

**Étape 1 (en cours) : test de faisabilité.** L'app affiche en direct les données de mouvement de l'AirPod
(inclinaison, fréquence, écouteur gauche ou droit) pour vérifier qu'un écouteur seul, hors de l'oreille et
fixé à la chaussure, envoie bien ses données.

Prochaines étapes : enregistrement pendant le ski (AirPod + GPS), analyse carving par descente, calibrage sur les pistes.

## Installer l'app sur ton iPhone (sans Mac)

1. À chaque push sur `main`, GitHub compile l'app sur un Mac (onglet **Actions**, workflow
   « Build iOS (IPA pour SideStore) », environ 15 à 25 minutes). Tu peux aussi le lancer à la main avec
   **Run workflow**.
2. Sur ton iPhone, ouvre la dernière exécution réussie dans Safari (connecté à GitHub), puis télécharge
   l'artefact **SkiCarving-ipa**. Tu obtiens un `.zip` : ouvre-le dans l'app Fichiers pour récupérer `SkiCarving.ipa`.
3. Dans SideStore, onglet **My Apps**, appuie sur **+** et choisis `SkiCarving.ipa`.
4. SideStore la rafraîchit tous les 7 jours (contrainte de l'identifiant Apple gratuit).

## Structure

- `App.tsx` : écran de test.
- `modules/headphone-motion/` : module natif Swift qui lit les capteurs des AirPods (`CMHeadphoneMotionManager`).
- `.github/workflows/ios-build.yml` : compilation de l'IPA non signée.

Le dossier `ios/` est généré par `expo prebuild` et n'est pas versionné.
