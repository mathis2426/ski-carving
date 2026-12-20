// Génère sidestore.json : la « source » que SideStore lit pour proposer les mises à jour.
// Format des sources AltStore/SideStore (champs v2 + anciens champs pour les vieilles versions).
// Usage : node scripts/sidestore-source.mjs <version> <build> <ipa> <tag> <owner/repo> > sidestore.json
import { statSync } from 'node:fs';

const [version, build, ipa, tag, repo] = process.argv.slice(2);
if (!version || !build || !ipa || !tag || !repo) {
  console.error('Usage : sidestore-source.mjs <version> <build> <ipa> <tag> <owner/repo>');
  process.exit(1);
}
const size = statSync(ipa).size;
const date = new Date().toISOString();
const downloadURL = `https://github.com/${repo}/releases/download/${tag}/SkiCarving.ipa`;
const description = 'Analyse de tes descentes : carving avec l’AirPod sur la chaussure, pistes identifiées, journée et météo de la station.';

const source = {
  name: 'Ski Carving',
  identifier: 'com.mathis2426.skicarving.source',
  subtitle: 'Ton app de ski',
  website: `https://github.com/${repo}`,
  apps: [
    {
      name: 'Ski Carving',
      bundleIdentifier: 'com.mathis2426.skicarving',
      developerName: 'Mathis',
      subtitle: 'Carving, pistes et météo',
      localizedDescription: description,
      iconURL: `https://raw.githubusercontent.com/${repo}/main/assets/icon.png`,
      tintColor: '5CC8FF',
      versions: [{ version, buildVersion: build, date, size, downloadURL, localizedDescription: `Version ${version}` }],
      // Anciens champs, encore lus par certaines versions de SideStore.
      version,
      versionDate: date,
      versionDescription: `Version ${version}`,
      downloadURL,
      size,
      appPermissions: { entitlements: [], privacy: {} },
    },
  ],
  news: [],
};
process.stdout.write(JSON.stringify(source, null, 2) + '\n');
