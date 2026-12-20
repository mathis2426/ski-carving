import { File, Paths } from 'expo-file-system';

const file = () => new File(Paths.document, 'onboarding.json');

/** true si l'écran de bienvenue a déjà été vu (ou si on ne peut pas le savoir). */
export function onboardingSeen(): boolean {
  try {
    return file().exists;
  } catch {
    return true;
  }
}

export function markOnboardingSeen() {
  try {
    const f = file();
    if (!f.exists) f.create();
    f.writeSync(JSON.stringify({ seenAt: Date.now() }));
  } catch {
    // Pas grave : l'écran sera reproposé au prochain lancement.
  }
}
