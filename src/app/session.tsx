import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { Chairlift, EdgeGauge, PisteTrace, RidgeFooter } from '../components/illustrations';
import { Label } from '../components/ui';
import { pause, recalibrate, resume, stop } from '../recording/recorder';
import { useLiveAngle, useRecorder } from '../recording/useRecorder';
import { C, F, fmtDuration, fmtTime } from '../theme';

const KEEP_AWAKE_TAG = 'calibration';

/** Jauge d'angle en direct : se met à jour à chaque mesure de l'AirPod (~25 Hz), seule, sans re-rendre l'écran. */
function LiveGauge({
  connected,
  calibStep,
  sideKnown,
  calibAuto,
}: {
  connected: boolean;
  calibStep: 'flat' | 'tilt' | 'ready';
  sideKnown: boolean;
  calibAuto: boolean;
}) {
  const edge = useLiveAngle();
  const shown = calibStep === 'ready' && !sideKnown ? Math.abs(edge) : edge;
  return (
    <>
      <EdgeGauge angle={calibStep === 'flat' ? 0 : shown} />
      <Text style={st.edge}>{Math.abs(Math.round(edge))}°</Text>
      <Text style={[st.muted, { textAlign: 'center' }]}>
        {!connected
          ? 'AirPod déconnecté : vérifie l\'écouteur'
          : calibStep === 'flat'
            ? 'Calibration 1/2 : reste immobile, skis à plat…'
            : calibStep === 'tilt'
              ? 'Calibration 2/2 : penche le pied vers la DROITE et tiens 1 s'
              : Math.abs(edge) < 5
                ? calibAuto && !sideKnown
                  ? 'ski à plat (côté appris au premier virage)'
                  : 'ski à plat'
                : sideKnown
                  ? `sur la carre ${edge > 0 ? 'droite' : 'gauche'}`
                  : 'inclinaison'}
      </Text>
    </>
  );
}

export default function Session() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const rec = useRecorder();
  const [holding, setHolding] = useState(false);
  const lastRun = rec.runs[rec.runs.length - 1];
  const onLift = rec.activity === 'lift' && !!lastRun;
  const turnsTotal = rec.runs.reduce((s, r) => s + r.turnCount, 0) + rec.liveTurns;

  // Écran allumé seulement pendant la calibration, puis l'iPhone peut se verrouiller normalement.
  const keepAwake = rec.status === 'recording' && rec.calibrating;
  useEffect(() => {
    if (!keepAwake) return;
    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    const release = () => deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    // Sans données de l'AirPod, la calibration ne finit jamais : on ne garde pas l'écran allumé indéfiniment.
    const timer = setTimeout(release, 60_000);
    return () => {
      clearTimeout(timer);
      release();
    };
  }, [keepAwake]);

  const finish = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const summary = await stop();
    if (summary && summary.runs.length) {
      const best = summary.runs.reduce((b, r) => (r.score > b.score ? r : b), summary.runs[0]);
      router.replace({ pathname: '/descente/[id]/[run]', params: { id: summary.id, run: String(best.index) } });
    } else router.replace('/');
  };

  if (rec.status === 'idle' || rec.status === 'saving') {
    return (
      <View style={[st.center, { paddingTop: insets.top }]}>
        {rec.status === 'saving' ? (
          <>
            <ActivityIndicator color={C.accent} size="large" />
            <Text style={st.muted}>Analyse de ta journée…</Text>
          </>
        ) : (
          <>
            <Text style={st.cardTitle}>Aucune session en cours</Text>
            <Text style={[st.muted, { textAlign: 'center', lineHeight: 20, paddingHorizontal: 32 }]}>Lance une session depuis l’accueil avec le bouton Démarrer.</Text>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={[st.secondary, { paddingHorizontal: 28 }]}>
              <Text style={[st.secondaryText, { color: C.text }]}>Retour à l’accueil</Text>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  const silentFor = rec.sensorSilentS < 60 ? `${rec.sensorSilentS} s` : `${Math.floor(rec.sensorSilentS / 60)} min ${String(rec.sensorSilentS % 60).padStart(2, '0')} s`;
  const lostBanner =
    rec.status === 'recording' && rec.sensorSilentS > 0 ? (
      <View style={st.lost} accessibilityRole="alert" accessibilityLiveRegion="assertive">
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
          <Path d="M12 3 L22 20 H2 Z" stroke={C.bg} strokeWidth={2.2} strokeLinejoin="round" />
          <Path d="M12 10 v4.5 M12 17.2 v0.3" stroke={C.bg} strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
        <View style={{ flex: 1 }}>
          <Text style={st.lostTitle}>AirPod sans données depuis {silentFor}</Text>
          <Text style={st.lostText}>Vérifie qu’il est bien fixé et sorti du boîtier. Le GPS continue d’enregistrer.</Text>
        </View>
      </View>
    ) : null;

  const header = (
    <View style={[st.headerRow, { marginTop: insets.top + 12 }]}>
      {onLift ? (
        <View style={st.liftPill}>
          <Text style={st.liftText}>Sur le télésiège</Text>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Svg width={10} height={10}>
            <Circle cx={5} cy={5} r={5} fill={rec.status === 'paused' ? C.label : C.danger} />
          </Svg>
          <Text style={[st.recText, rec.status === 'paused' && { color: C.label }]}>
            {rec.status === 'paused' ? 'En pause' : rec.activity === 'descent' ? 'En descente' : 'Enregistrement'}
          </Text>
        </View>
      )}
      <Text style={st.clock}>{fmtDuration(rec.elapsed)}</Text>
    </View>
  );

  const buttons = (
    <View style={[st.buttons, { bottom: insets.bottom + 20 }]}>
      {onLift && lastRun ? (
        <Pressable
          accessibilityRole="button"
          style={st.primary}
          onPress={() => router.push({ pathname: '/descente/[id]/[run]', params: { id: 'live', run: String(lastRun.index) } })}
        >
          <Text style={st.primaryText}>Voir l’analyse complète</Text>
        </Pressable>
      ) : (
        <Pressable accessibilityRole="button" style={st.primary} onPress={() => (rec.status === 'paused' ? resume() : pause())}>
          <Text style={st.primaryText}>{rec.status === 'paused' ? 'Reprendre' : 'Pause'}</Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Fin de journée"
        accessibilityHint="Appui long pour terminer la journée et lancer l’analyse"
        accessibilityActions={[{ name: 'longpress', label: 'Terminer la journée' }]}
        onAccessibilityAction={finish}
        delayLongPress={1000}
        onPressIn={() => setHolding(true)}
        onPressOut={() => setHolding(false)}
        onLongPress={finish}
        style={[st.secondary, holding && { borderColor: C.danger }]}
      >
        <Text style={st.secondaryText}>{holding ? 'Maintiens…' : 'Fin de journée (appui long)'}</Text>
      </Pressable>
    </View>
  );

  if (onLift && lastRun) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={StyleSheet.absoluteFill}>
          <Chairlift width={width} />
        </View>
        <View style={{ paddingHorizontal: 20, gap: 10 }}>
          {header}
          {lostBanner}
        </View>
        <View style={{ position: 'absolute', top: 300, left: 20, right: 20, gap: 12 }}>
          <Label>Ta dernière descente</Label>
          <View style={st.lastCard}>
            <View style={st.mini}>
              <PisteTrace turns={lastRun.turns.slice(-6)} width={60} height={100} numbers={false} strokeWidth={3} trees={false} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.cardTitle}>Descente {lastRun.index + 1} · {fmtTime(lastRun.start)}</Text>
              <Text style={st.bigScore}>{lastRun.score}</Text>
              <Text style={st.muted}>score carving</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={st.tile}>
              <Text style={st.tileLabel}>Carvé</Text>
              <Text style={st.tileValue}>{lastRun.carvedPct} %</Text>
            </View>
            <View style={st.tile}>
              <Text style={st.tileLabel}>Carre moy.</Text>
              <Text style={st.tileValue}>{Math.round(lastRun.edgeAvg)}°</Text>
            </View>
          </View>
          <View style={st.advice}>
            <Text style={st.body}>
              <Text style={{ fontFamily: F.semibold, color: C.accent }}>Pour la prochaine : </Text>
              {lastRun.advice[0]}
            </Text>
          </View>
        </View>
        {buttons}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
        <RidgeFooter width={width} />
      </View>
      <View style={{ paddingHorizontal: 20, gap: 10 }}>
        {header}
        {lostBanner}
        <View style={{ alignItems: 'center', marginTop: 8 }}>
          <LiveGauge
            connected={rec.sensorConnected}
            calibStep={rec.calibStep}
            sideKnown={rec.liveSideKnown}
            calibAuto={rec.calibAuto}
          />
        </View>
        <Pressable accessibilityRole="button" onPress={recalibrate} style={st.calib} hitSlop={6}>
          <Text style={st.calibText}>Recalibrer</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
          <View style={st.stat}>
            <Text style={st.statValue}>{rec.runs.length}</Text>
            <Text style={st.statLabel}>descentes</Text>
          </View>
          <View style={st.stat}>
            <Text style={st.statValue}>{turnsTotal}</Text>
            <Text style={st.statLabel}>virages</Text>
          </View>
          <View style={st.stat}>
            <Text style={st.statValue}>{Math.round(rec.speedKmh)}</Text>
            <Text style={st.statLabel}>km/h</Text>
          </View>
        </View>
        {rec.error ? <Text style={st.error}>{rec.error}</Text> : null}
        <Text style={[st.muted, { textAlign: 'center', marginTop: 8, lineHeight: 19 }]}>
          Tu peux ranger ton iPhone. Sur le télésiège, l’écran affiche le bilan de ta dernière descente.
        </Text>
      </View>
      {buttons}
    </View>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', gap: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recText: { fontFamily: F.bold, fontSize: 13, color: C.danger, letterSpacing: 1, textTransform: 'uppercase' },
  liftPill: { height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: C.accentDeep, justifyContent: 'center' },
  liftText: { fontFamily: F.bold, fontSize: 13, color: C.accent, letterSpacing: 0.8, textTransform: 'uppercase' },
  clock: { fontFamily: F.display, fontSize: 22, color: C.text },
  edge: { fontFamily: F.display, fontSize: 64, color: C.text, marginTop: -30 },
  muted: { fontFamily: F.regular, fontSize: 14, color: C.muted },
  stat: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 12, alignItems: 'center' },
  statValue: { fontFamily: F.display, fontSize: 26, color: C.text },
  statLabel: { fontFamily: F.regular, fontSize: 12, color: C.muted, marginTop: 2 },
  buttons: { position: 'absolute', left: 20, right: 20, gap: 10 },
  primary: { height: 64, borderRadius: 32, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: F.bold, fontSize: 18, color: C.bg },
  secondary: { height: 52, borderRadius: 26, backgroundColor: C.ridgeBack, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: F.semibold, fontSize: 16, color: C.danger },
  lastCard: { backgroundColor: C.card, borderRadius: 24, padding: 16, flexDirection: 'row', gap: 16, alignItems: 'center' },
  mini: { width: 60, height: 100, borderRadius: 12, overflow: 'hidden' },
  cardTitle: { fontFamily: F.semibold, fontSize: 15, color: C.text },
  bigScore: { fontFamily: F.display, fontSize: 48, color: C.accent, marginTop: 6 },
  tile: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14 },
  tileLabel: { fontFamily: F.regular, fontSize: 12, color: C.muted },
  tileValue: { fontFamily: F.display, fontSize: 28, color: C.text, marginTop: 4 },
  advice: { backgroundColor: C.card, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16 },
  body: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text },
  error: { fontFamily: F.medium, fontSize: 14, color: C.danger, textAlign: 'center' },
  lost: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.danger, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  lostTitle: { fontFamily: F.bold, fontSize: 15, color: C.bg },
  lostText: { fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: C.bg, marginTop: 2 },
  calib: { alignSelf: 'center', minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  calibText: { fontFamily: F.semibold, fontSize: 14, color: C.accent },
});
