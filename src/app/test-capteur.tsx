import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import HeadphoneMotion, { HeadphoneMotionSample } from '../../modules/headphone-motion';
import { BackButton } from '../components/ui';

const deg = (rad: number) => ((rad * 180) / Math.PI).toFixed(0);

/**
 * Étape 1 : écran de test.
 * But : vérifier que l'AirPod (un seul écouteur, hors de l'oreille, fixé à la chaussure)
 * envoie bien ses données de mouvement, et à quelle fréquence.
 */
export default function TestCapteur() {
  const [running, setRunning] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState<HeadphoneMotionSample | null>(null);
  const [hz, setHz] = useState(0);
  const [total, setTotal] = useState(0);
  const [maxTilt, setMaxTilt] = useState(0);

  const latest = useRef<HeadphoneMotionSample | null>(null);
  const timestamps = useRef<number[]>([]);
  const count = useRef(0);
  const maxTiltRef = useRef(0);

  useEffect(() => {
    if (!HeadphoneMotion) return;
    const subs = [
      HeadphoneMotion.addListener('onMotion', (s) => {
        latest.current = s;
        count.current += 1;
        timestamps.current.push(s.timestamp);
        const tilt = Math.abs((s.roll * 180) / Math.PI);
        if (tilt > maxTiltRef.current) maxTiltRef.current = tilt;
      }),
      HeadphoneMotion.addListener('onConnection', (e) => setConnected(e.connected)),
      HeadphoneMotion.addListener('onError', (e) => setError(e.message)),
    ];
    // Rafraîchit l'écran 10 fois par seconde (les données arrivent plus vite).
    const timer = setInterval(() => {
      const ts = timestamps.current;
      if (ts.length > 0) {
        const last = ts[ts.length - 1];
        timestamps.current = ts.filter((t) => last - t <= 2);
        const w = timestamps.current;
        const span = w[w.length - 1] - w[0];
        setHz(span > 0 ? (w.length - 1) / span : 0);
      }
      setSample(latest.current);
      setTotal(count.current);
      setMaxTilt(maxTiltRef.current);
    }, 100);
    return () => {
      subs.forEach((s) => s.remove());
      clearInterval(timer);
    };
  }, []);

  if (!HeadphoneMotion) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Module AirPods absent</Text>
        <Text style={styles.muted}>
          Cette version de l’app ne contient pas le code natif (Expo Go, web ou Android). Installe l’IPA compilée par
          GitHub Actions avec SideStore.
        </Text>
      </View>
    );
  }

  const motion = HeadphoneMotion;
  const toggle = () => {
    setError(null);
    if (running) {
      setRunning(false);
    } else {
      count.current = 0;
      maxTiltRef.current = 0;
      timestamps.current = [];
      motion.start();
      setRunning(true);
    }
  };

  const receiving = running && hz > 1;
  const accel = sample ? Math.sqrt(sample.accX ** 2 + sample.accY ** 2 + sample.accZ ** 2) : 0;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <BackButton />
      <Text style={styles.title}>Test AirPod sur la chaussure</Text>

      <View style={styles.card}>
        <Row label="Capteurs disponibles" value={HeadphoneMotion.isAvailable() ? 'oui' : 'non'} />
        <Row label="Autorisation" value={HeadphoneMotion.authorizationStatus()} />
        <Row label="Écouteur connecté" value={connected === null ? '?' : connected ? 'oui' : 'non'} />
        <Row
          label="Écouteur utilisé"
          value={sample ? { left: 'gauche', right: 'droit', default: '?' }[sample.sensorLocation] : '-'}
        />
      </View>

      <View style={[styles.card, { backgroundColor: receiving ? '#0E3B2A' : '#3A1A1A' }]}>
        <Text style={styles.big}>{receiving ? 'Données reçues ✅' : running ? 'Aucune donnée ❌' : 'En pause'}</Text>
        <Row label="Fréquence" value={`${hz.toFixed(1)} Hz`} />
        <Row label="Échantillons" value={`${total}`} />
      </View>

      {sample && (
        <View style={styles.card}>
          <Row label="Roulis (inclinaison)" value={`${deg(sample.roll)}°`} />
          <Row label="Tangage" value={`${deg(sample.pitch)}°`} />
          <Row label="Lacet (direction)" value={`${deg(sample.yaw)}°`} />
          <Row label="Accélération" value={`${accel.toFixed(2)} g`} />
          <Row label="Inclinaison max" value={`${maxTilt.toFixed(0)}°`} />
        </View>
      )}

      {error && <Text style={styles.error}>Erreur : {error}</Text>}

      <Pressable style={[styles.button, running && styles.buttonStop]} onPress={toggle}>
        <Text style={styles.buttonText}>{running ? 'Arrêter' : 'Démarrer'}</Text>
      </Pressable>

      <Text style={styles.muted}>
        Test : connecte ton AirPod, appuie sur Démarrer, puis sors-le de l’oreille et fixe-le à la chaussure. Si la
        fréquence reste au-dessus de 0 Hz et que l’inclinaison change quand tu penches le pied, c’est gagné.
      </Text>
      <StatusBar style="auto" />
    </ScrollView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingTop: 70, gap: 14, backgroundColor: '#08101C', flexGrow: 1 },
  center: { flex: 1, padding: 24, justifyContent: 'center', gap: 12 },
  title: { fontSize: 24, fontWeight: '700', color: '#F2F4F7' },
  big: { fontSize: 20, fontWeight: '700', marginBottom: 6, color: '#F2F4F7' },
  card: { backgroundColor: '#12203A', borderRadius: 14, padding: 14, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 16, color: '#B9C6D8' },
  value: { fontSize: 16, fontWeight: '600', fontVariant: ['tabular-nums'], color: '#F2F4F7' },
  error: { color: '#b42318', fontSize: 15 },
  button: { backgroundColor: '#1570ef', borderRadius: 14, padding: 16, alignItems: 'center' },
  buttonStop: { backgroundColor: '#b42318' },
  buttonText: { color: 'white', fontSize: 18, fontWeight: '700' },
  muted: { color: '#B9C6D8', fontSize: 14, lineHeight: 20 },
});
