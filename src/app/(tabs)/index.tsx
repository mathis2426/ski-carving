import { Link, Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { levelOf } from '../../analysis/session';
import { RunAnalysis } from '../../analysis/types';
import { ColorBar, dayStats } from '../../components/day';
import { HomeMountains } from '../../components/illustrations';
import { Card, Chevron, Label, PisteDiamond } from '../../components/ui';
import { SkyIcon } from '../../components/weather';
import { useConditions } from '../../conditions/useConditions';
import { start } from '../../recording/recorder';
import { useRecorder } from '../../recording/useRecorder';
import { stationLabel } from '../../stations/skiradar';
import { onboardingSeen } from '../../storage/onboarding';
import { useRecovered, useSessions } from '../../storage/useSessions';
import { C, F, fmtDate } from '../../theme';
import { fmtTemp, skyLabel, skyOf } from '../../weather/openMeteo';

const bestRun = (runs: RunAnalysis[]) => runs.reduce<RunAnalysis | null>((b, r) => (!b || r.score > b.score ? r : b), null);
const HEADER_H = 300;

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
  const cond = useConditions(last?.day?.center ?? null, sessions !== null);
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const stats = last ? dayStats(last, sessions ?? []) : null;

  const active = rec.status === 'recording' || rec.status === 'paused';
  const onStart = async () => {
    if (active) return router.push('/session');
    if (await start()) router.push('/session');
  };

  const sensorLabel = rec.sensorConnected
    ? `AirPod ${rec.sensorLocation === 'left' ? 'gauche' : rec.sensorLocation === 'right' ? 'droit' : ''}`.trim()
    : 'AirPod non connecté';

  if (!seen && !active) return <Redirect href="/bienvenue" />;

  const station = cond.station;
  const w = cond.weather;
  const bulletin = cond.bulletin;
  const stationLine =
    cond.status === 'ok' && station
      ? `${stationLabel(station)} · ${cond.fromLastSession ? 'dernière sortie' : 'station détectée'}`
      : cond.status === 'no-station'
        ? 'Aucune station à proximité'
        : null;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingBottom: 24 }} bounces={false}>
      <View style={{ height: HEADER_H + insets.top }}>
        <View style={StyleSheet.absoluteFill}>
          <HomeMountains width={width} height={HEADER_H + insets.top} />
        </View>
        <View style={[st.header, { top: insets.top + 12 }]}>
          <Text style={st.date}>{today.charAt(0).toUpperCase() + today.slice(1)}</Text>
          <Text style={st.title}>Prêt à skier ?</Text>
          {stationLine ? (
            <View style={st.stationRow}>
              <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                <Path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" stroke={C.accent} strokeWidth={2.5} />
              </Svg>
              <Text style={st.stationText} numberOfLines={1}>
                {stationLine}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={[st.weatherWrap, { top: insets.top + 124 }]}>
          {cond.status === 'ok' && station ? (
            <Link href="/meteo" asChild>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={w ? `Météo : ${fmtTemp(w.base.now.temp)} au pied, ${skyLabel(w.base.now.code)}. Voir la météo` : 'Voir la météo de la station'}
                style={st.weather}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  {w ? <SkyIcon sky={skyOf(w.base.now.code)} size={40} /> : null}
                  <View style={{ flex: 1 }}>
                    {w ? (
                      <>
                        <Text style={st.temp}>
                          {fmtTemp(w.base.now.temp)}
                          <Text style={st.tempSub}>{w.top ? ` pied · ${fmtTemp(w.top.now.temp)} sommet` : ''}</Text>
                        </Text>
                        <Text style={st.muted} numberOfLines={1}>
                          {skyLabel(w.base.now.code)}
                          {w.top?.now.wind != null ? ` · vent ${Math.round(w.top.now.wind)} km/h au sommet` : w.base.now.wind != null ? ` · vent ${Math.round(w.base.now.wind)} km/h` : ''}
                        </Text>
                      </>
                    ) : (
                      <Text style={st.muted}>Météo indisponible sans réseau. Touche pour réessayer.</Text>
                    )}
                  </View>
                  <Chevron />
                </View>
                {bulletin && (bulletin.hautCm != null || bulletin.pistesOuvertes != null) ? (
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {bulletin.hautCm != null ? (
                      <Text style={st.pill}>{bulletin.basCm != null ? `Neige ${bulletin.basCm}–${bulletin.hautCm} cm` : `Neige ${bulletin.hautCm} cm`}</Text>
                    ) : null}
                    {bulletin.pistesOuvertes != null ? (
                      <Text style={st.pill}>{bulletin.pistesTotal ? `${bulletin.pistesOuvertes}/${bulletin.pistesTotal} pistes ouvertes` : `${bulletin.pistesOuvertes} pistes ouvertes`}</Text>
                    ) : null}
                  </View>
                ) : null}
              </Pressable>
            </Link>
          ) : cond.status === 'no-location' ? (
            <View style={st.weather}>
              <Text style={st.muted}>Autorise la localisation (en démarrant une session) pour voir la météo de ta station.</Text>
            </View>
          ) : null}
        </View>
      </View>

      <View style={st.goWrap}>
        <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Reprendre la session' : 'Démarrer la session'} onPress={onStart} style={({ pressed }) => [st.go, pressed && { opacity: 0.85 }]}>
          <Svg width={28} height={28} viewBox="0 0 24 24">
            <Path d="M8 5 L19 12 L8 19 Z" fill={C.bg} />
          </Svg>
          <Text style={st.goText}>{active ? 'Reprendre' : 'Démarrer'}</Text>
        </Pressable>
      </View>

      <View style={{ paddingHorizontal: 20, gap: 10, marginTop: 16 }}>
        {rec.error ? <Text style={st.error}>{rec.error}</Text> : null}
        {recovered.length > 0 && !hideRecovered ? (
          <View style={st.notice} accessibilityRole="alert">
            <Text style={st.noticeText}>
              {recovered.length === 1 ? `Ta sortie du ${fmtDate(recovered[0].startedAt)} a été récupérée.` : `${recovered.length} sorties interrompues ont été récupérées.`}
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

        {last && stats ? (
          <Link href="/journee" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`${stats.isToday ? 'Ma journée' : 'Dernière sortie'} : ${last.runs.length} descentes. Voir le détail`} style={st.card}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Label>{stats.isToday ? 'Ma journée' : `Dernière sortie · ${fmtDate(last.startedAt)}`}</Label>
                <Text style={st.linkSmall}>Voir le détail</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 20 }}>
                <Big value={String(last.runs.length)} label={last.runs.length > 1 ? 'descentes' : 'descente'} />
                {stats.pistes != null ? <Big value={String(stats.pistes)} label={stats.pistes > 1 ? 'pistes' : 'piste'} /> : null}
                {stats.fresh != null && stats.fresh > 0 ? <Big value={String(stats.fresh)} label={stats.fresh > 1 ? 'nouvelles' : 'nouvelle'} color={C.good} /> : null}
              </View>
              {stats.meters > 0 ? <ColorBar meters={last.day!.metersByColor} /> : null}
              {!last.runs.length ? <Text style={st.muted}>Aucune descente détectée. Pour la prochaine, autorise la localisation « Toujours » et garde ton iPhone sur toi.</Text> : null}
            </Pressable>
          </Link>
        ) : sessions ? (
          <Card>
            <Text style={st.cardTitle}>Ta première sortie</Text>
            <Text style={st.muted}>Fixe ton AirPod sur la chaussure, appuie sur Démarrer et lance-toi. Ta journée et ton analyse apparaîtront ici.</Text>
          </Card>
        ) : null}

        {last && lastBest ? (
          <Link href="/technique" asChild>
            <Pressable accessibilityRole="button" accessibilityLabel={`Technique : ${last.carvedPct} % de virages carvés, score ${last.score}`} style={[st.card, { flexDirection: 'row', alignItems: 'center' }]}>
              <View style={{ flex: 1, gap: 4 }}>
                <Label>Technique · carving</Label>
                <Text style={st.soft}>{last.carvedPct} % de virages carvés</Text>
                {level && level.average > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                    <PisteDiamond color={level.level.color} size={11} />
                    <Text style={st.levelText}>Niveau piste {level.level.name.toLowerCase()}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={st.score}>{last.score}</Text>
            </Pressable>
          </Link>
        ) : null}
      </View>
    </ScrollView>
  );
}

function Big({ value, label, color = C.text }: { value: string; label: string; color?: string }) {
  return (
    <View>
      <Text style={[st.big, { color }]}>{value}</Text>
      <Text style={st.small}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  header: { position: 'absolute', left: 20, right: 20 },
  date: { fontFamily: F.regular, fontSize: 14, color: C.muted },
  title: { fontFamily: F.display, fontSize: 32, lineHeight: 38, color: C.text, marginTop: 4 },
  stationRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  stationText: { fontFamily: F.semibold, fontSize: 13, color: C.textSoft, flexShrink: 1 },
  weatherWrap: { position: 'absolute', left: 20, right: 20 },
  weather: { backgroundColor: 'rgba(18,32,58,0.94)', borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  temp: { fontFamily: F.display, fontSize: 28, color: C.text },
  tempSub: { fontFamily: F.medium, fontSize: 15, color: C.muted },
  pill: { fontFamily: F.semibold, fontSize: 12, color: C.text, backgroundColor: C.cardDeep, borderRadius: 13, paddingHorizontal: 10, paddingVertical: 5, overflow: 'hidden' },
  goWrap: { alignItems: 'center', marginTop: -20 },
  go: { width: 104, height: 104, borderRadius: 52, backgroundColor: C.accent, borderWidth: 5, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  goText: { fontFamily: F.bold, fontSize: 14, color: C.bg },
  chips: { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: C.card },
  chipText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  dot: { width: 6, height: 6, borderRadius: 3 },
  card: { backgroundColor: C.card, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  cardTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  soft: { fontFamily: F.regular, fontSize: 14, color: C.textSoft },
  levelText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  score: { fontFamily: F.display, fontSize: 32, color: C.accent },
  big: { fontFamily: F.display, fontSize: 26 },
  small: { fontFamily: F.regular, fontSize: 12, color: C.muted },
  linkSmall: { fontFamily: F.semibold, fontSize: 13, color: C.accent },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.accentDeep, borderRadius: 18, paddingLeft: 16, minHeight: 44 },
  noticeText: { flex: 1, fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: C.textSoft, paddingVertical: 10 },
  noticeClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  error: { fontFamily: F.medium, fontSize: 14, color: C.danger, textAlign: 'center' },
});
