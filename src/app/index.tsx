import { Link, Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { levelOf } from '../analysis/session';
import { RunAnalysis } from '../analysis/types';
import { HomeMountains, PisteTrace } from '../components/illustrations';
import { Card, Chevron, Label, PisteDiamond } from '../components/ui';
import { start } from '../recording/recorder';
import { useRecorder } from '../recording/useRecorder';
import { onboardingSeen } from '../storage/onboarding';
import { useRecovered, useSessions } from '../storage/useSessions';
import { C, F, fmtDate, sideFr } from '../theme';

const bestRun = (runs: RunAnalysis[]) => runs.reduce<RunAnalysis | null>((b, r) => (!b || r.score > b.score ? r : b), null);

export default function Home() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const rec = useRecorder();
  const sessions = useSessions();
  const recovered = useRecovered();
  const [hideRecovered, setHideRecovered] = useState(false);
  const [seen] = useState(onboardingSeen);
  const last = sessions?.[0];
  const lastBest = last ? bestRun(last.runs) : null;
  const level = sessions ? levelOf(sessions) : null;
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

  // Objectif : le côté le plus faible de la dernière sortie.
  const turns = last?.runs.flatMap((r) => r.turns) ?? [];
  const avg = (side: 'left' | 'right') => {
    const ts = turns.filter((t) => t.side === side);
    return ts.length ? ts.reduce((s, t) => s + t.edge, 0) / ts.length : 0;
  };
  const l = avg('left');
  const r = avg('right');
  const weak = l < r ? 'left' : 'right';
  const showGoal = turns.length > 6 && Math.abs(l - r) >= 4;

  const active = rec.status === 'recording' || rec.status === 'paused';
  const onStart = async () => {
    if (active) return router.push('/session');
    if (await start()) router.push('/session');
  };

  const sensorLabel = rec.sensorConnected
    ? `AirPod ${rec.sensorLocation === 'left' ? 'gauche' : rec.sensorLocation === 'right' ? 'droit' : ''}`.trim()
    : 'AirPod non connecté';

  if (!seen && !active) return <Redirect href="/bienvenue" />;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }} bounces={false}>
      <View style={{ height: 470 }}>
        <View style={StyleSheet.absoluteFill}>
          <HomeMountains width={width} height={470} />
        </View>
        <View style={[st.header, { top: insets.top + 16 }]}>
          <View>
            <Text style={st.date}>{today.charAt(0).toUpperCase() + today.slice(1)}</Text>
            <Text style={st.title}>{'Prêt à\ncarver ?'}</Text>
          </View>
          <Link href="/progression" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel="Ma saison" style={st.round}>
              <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
                <Path d="M2 20 L9 9 L13 15 L16 11 L22 20 Z" stroke={C.text} strokeWidth={2} strokeLinejoin="round" />
              </Svg>
            </Pressable>
          </Link>
        </View>
        <View style={st.goWrap}>
          <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Reprendre la session' : 'Démarrer la session'} onPress={onStart} style={({ pressed }) => [st.go, pressed && { opacity: 0.85 }]}>
            <Svg width={30} height={30} viewBox="0 0 24 24">
              <Path d="M8 5 L19 12 L8 19 Z" fill={C.bg} />
            </Svg>
            <Text style={st.goText}>{active ? 'Reprendre' : 'Démarrer'}</Text>
          </Pressable>
        </View>
      </View>

      <View style={{ paddingHorizontal: 20, gap: 10, marginTop: 40 }}>
        {rec.error ? <Text style={st.error}>{rec.error}</Text> : null}
        {recovered.length > 0 && !hideRecovered ? (
          <View style={st.notice} accessibilityRole="alert">
            <Text style={st.noticeText}>
              {recovered.length === 1
                ? `Ta sortie du ${fmtDate(recovered[0].startedAt)} a été récupérée.`
                : `${recovered.length} sorties interrompues ont été récupérées.`}
            </Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Masquer le message" onPress={() => setHideRecovered(true)} style={st.noticeClose}>
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                <Path d="M6 6l12 12M18 6L6 18" stroke={C.muted} strokeWidth={2.5} strokeLinecap="round" />
              </Svg>
            </Pressable>
          </View>
        ) : null}
        <View style={st.chips}>
          <Link href="/test-capteur" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`${sensorLabel}. Tester le capteur`} style={st.chip}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
                <Path d="M7 3h6v9l5 3v3H5v-3l2-1z" stroke={C.muted} strokeWidth={2} strokeLinejoin="round" />
                <Path d="M3 21h18" stroke={C.muted} strokeWidth={2} strokeLinecap="round" />
              </Svg>
              <Text style={st.chipText}>{sensorLabel}</Text>
              <View style={[st.dot, { backgroundColor: rec.sensorConnected ? C.good : C.danger }]} />
            </Pressable>
          </Link>
          <View style={st.chip} accessible accessibilityLabel={rec.gpsReady ? 'GPS prêt' : 'GPS en attente'}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
              <Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" stroke={C.muted} strokeWidth={2} />
              <Circle cx={12} cy={9.5} r={2.5} stroke={C.muted} strokeWidth={2} />
            </Svg>
            <Text style={st.chipText}>GPS</Text>
            <View style={[st.dot, { backgroundColor: rec.gpsReady ? C.good : C.label }]} />
          </View>
        </View>

        {last && lastBest ? (
          <Link href={{ pathname: '/descente/[id]/[run]', params: { id: last.id, run: String(lastBest.index) } }} asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`Dernière sortie, score ${last.score}. Voir la meilleure descente`} style={st.lastCard}>
              <View style={st.mini}>
                <PisteTrace turns={lastBest.turns.slice(0, 6)} width={70} height={110} numbers={false} strokeWidth={3} trees={false} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Label>Dernière sortie</Label>
                <Text style={st.cardTitle}>{[last.place, fmtDate(last.startedAt)].filter(Boolean).join(' · ')}</Text>
                <Text style={st.muted}>
                  {last.runs.length} descente{last.runs.length > 1 ? 's' : ''} · {last.carvedPct} % de virages carvés
                </Text>
                {level && level.average > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
                    <PisteDiamond color={level.level.color} size={11} />
                    <Text style={st.levelText}>Niveau piste {level.level.name.toLowerCase()}</Text>
                  </View>
                ) : null}
              </View>
              <View style={{ alignItems: 'center' }}>
                <Text style={st.score}>{last.score}</Text>
                <Text style={st.small}>score</Text>
              </View>
            </Pressable>
          </Link>
        ) : last ? (
          <Card>
            <Label>Dernière sortie</Label>
            <Text style={st.cardTitle}>{[last.place, fmtDate(last.startedAt)].filter(Boolean).join(' · ')}</Text>
            <Text style={st.muted}>Aucune descente détectée. Pour la prochaine, autorise la localisation « Toujours » et garde ton iPhone sur toi.</Text>
          </Card>
        ) : sessions ? (
          <Card>
            <Text style={st.cardTitle}>Ta première sortie</Text>
            <Text style={st.muted}>Fixe ton AirPod sur la chaussure, appuie sur Démarrer et lance-toi. Ton analyse apparaîtra ici.</Text>
          </Card>
        ) : null}

        {showGoal && last && lastBest ? (
          <Link href={{ pathname: '/descente/[id]/[run]', params: { id: last.id, run: String(lastBest.index) } }} asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`Objectif : égaliser tes virages à ${sideFr(weak)}`} style={st.goal}>
              <Svg width={36} height={36} viewBox="0 0 36 36">
                <Circle cx={18} cy={18} r={18} fill={C.cardDeep} />
                <Circle cx={18} cy={18} r={10} fill="none" stroke={C.accent} strokeWidth={2.5} />
                <Circle cx={18} cy={18} r={4} fill={C.accent} />
              </Svg>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={st.goalText}>
                  <Text style={{ fontFamily: F.semibold, color: C.text }}>Objectif : </Text>
                  égaliser tes virages à {sideFr(weak)}
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={st.small}>{Math.round(Math.min(l, r))}°</Text>
                  <Svg width={140} height={4}>
                    <Rect width={140} height={4} rx={2} fill={C.cardDeep} />
                    <Rect width={(140 * Math.min(l, r)) / Math.max(l, r)} height={4} rx={2} fill={C.accent} />
                  </Svg>
                  <Text style={st.small}>{Math.round(Math.max(l, r))}°</Text>
                </View>
              </View>
              <Chevron />
            </Pressable>
          </Link>
        ) : null}

        <Link href="/progression" asChild>
          <Pressable accessibilityRole="link" style={st.link}>
            <Text style={st.linkText}>Voir ma saison</Text>
            <Chevron color={C.accent} />
          </Pressable>
        </Link>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  header: { position: 'absolute', left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  date: { fontFamily: F.regular, fontSize: 14, color: C.muted },
  title: { fontFamily: F.display, fontSize: 38, lineHeight: 42, color: C.text, marginTop: 6 },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(8,16,28,0.6)', alignItems: 'center', justifyContent: 'center' },
  goWrap: { position: 'absolute', left: 0, right: 0, bottom: -60, alignItems: 'center' },
  go: { width: 120, height: 120, borderRadius: 60, backgroundColor: C.accent, borderWidth: 6, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  goText: { fontFamily: F.bold, fontSize: 15, color: C.bg },
  chips: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginTop: 24 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.card },
  chipText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  dot: { width: 6, height: 6, borderRadius: 3 },
  lastCard: { backgroundColor: C.card, borderRadius: 22, padding: 14, flexDirection: 'row', gap: 14, alignItems: 'center' },
  mini: { width: 70, height: 110, borderRadius: 14, overflow: 'hidden' },
  cardTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  levelText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  score: { fontFamily: F.display, fontSize: 34, color: C.accent },
  small: { fontFamily: F.semibold, fontSize: 12, color: C.muted },
  goal: { backgroundColor: C.card, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', gap: 12, alignItems: 'center' },
  goalText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.textSoft },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  linkText: { fontFamily: F.semibold, fontSize: 15, color: C.accent },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.accentDeep, borderRadius: 18, paddingLeft: 16, minHeight: 44 },
  noticeText: { flex: 1, fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: C.textSoft, paddingVertical: 10 },
  noticeClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: F.medium, fontSize: 14, color: C.danger, textAlign: 'center' },
});
