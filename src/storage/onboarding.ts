import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'onboarding.json');

/** Vu pendant ce lancement : évite une boucle accueil ↔ bienvenue si l'écriture du fichier échoue. */
let seenNow = false;

/** true si l'écran de bienvenue a déjà été vu (ou si on ne peut pas le savoir). */
export function onboardingSeen(): boolean {
  if (seenNow) return true;
  try {
    return file().exists;
  } catch {
    return true;
  }
}

export function markOnboardingSeen() {
  seenNow = true;
  try {
    const f = file();
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify({ seenAt: Date.now() }));
  } catch {
    // Pas grave : l'écran sera reproposé au prochain lancement.
  }
}
