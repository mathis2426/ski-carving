import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';

import { GpsPoint, RunAnalysis, SessionSummary } from '../../analysis/types';
import { ColorBar, dayStats } from '../../components/day';
import { DayMap } from '../../components/dayMap';
import { Card, Chevron, Label, PisteDiamond } from '../../components/ui';
import { identifyDay, needsDay } from '../../pistes/dayService';
import { cachedMap } from '../../pistes/mapStore';
import { runLabel } from '../../pistes/match';
import { DayLift, DayRun, SkiMap } from '../../pistes/types';
import { loadGps } from '../../storage/sessions';
import { useSessions } from '../../storage/useSessions';
import { C, F, PISTE, fmtDate, fmtDuration, fmtNum } from '../../theme';

const hhmm = (t: number) => new Date(t * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

type Item = { kind: 'run'; t: number; run: RunAnalysis; day: DayRun | null } | { kind: 'lift'; t: number; lift: DayLift };

export default function Journee() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string }>();
  const sessions = useSessions();
  const [view, setView] = useState<'liste' | 'carte'>('liste');
  // Sortie en cours d'identification (et pas un simple booléen : changer de jour ne doit pas afficher le sablier ailleurs).
  const [identifyingId, setIdentifyingId] = useState<string | null>(null);
  const [tried, setTried] = useState<Set<string>>(new Set());

  const list = useMemo(() => sessions ?? [], [sessions]);
  const idx = Math.max(0, params.id ? list.findIndex((s) => s.id === params.id) : 0);
  const s: SessionSummary | undefined = list[idx];
  const stats = s ? dayStats(s, list) : null;

  const identify = useCallback(
    (id: string) => {
      setIdentifyingId(id);
      setTried((t) => new Set(t).add(id));
      identifyDay(id).finally(() => setIdentifyingId((cur) => (cur === id ? null : cur)));
    },
    [],
  );

  // Pistes pas encore reconnues (sortie récupérée, pas de réseau en fin de journée…) : on réessaie une fois.
  useFocusEffect(
    useCallback(() => {
      if (s && needsDay(s) && !tried.has(s.id) && !identifyingId) identify(s.id);
    }, [s, tried, identifyingId, identify]),
  );

  const go = (to: number) => router.setParams({ id: list[to]?.id });

  if (!sessions) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  if (!s) {
    return (
      <View style={[st.screen, { paddingTop: insets.top + 12 }]}>
        <Text style={st.h1}>Ma journée</Text>
        <Card>
          <Text style={st.cardTitle}>Pas encore de journée</Text>
          <Text style={st.muted}>Lance une session depuis l’accueil : tes descentes, les pistes faites et les remontées apparaîtront ici.</Text>
        </Card>
      </View>
    );
  }

  const day = s.day;
  const items: Item[] = [
    ...s.runs.map((run): Item => ({ kind: 'run', t: run.start, run, day: day?.runs.find((d) => d.run === run.index) ?? null })),
    ...(day?.lifts ?? []).map((lift): Item => ({ kind: 'lift', t: lift.start, lift })),
  ].sort((a, b) => a.t - b.t);
  const skiS = s.runs.reduce((a, r) => a + r.durationS, 0);
  const title = [day?.station ?? s.place, fmtDate(s.startedAt)].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.top, { paddingTop: insets.top + 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={st.h1}>{stats?.isToday ? 'Ma journée' : 'Journée'}</Text>
            <Text style={st.muted} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <Arrow dir="prev" disabled={idx >= list.length - 1} onPress={() => go(idx + 1)} />
          <Arrow dir="next" disabled={idx <= 0} onPress={() => go(idx - 1)} />
        </View>
        <View style={st.seg} accessibilityRole="tablist">
          {(['liste', 'carte'] as const).map((v) => (
            <Pressable key={v} accessibilityRole="tab" accessibilityState={{ selected: view === v }} onPress={() => setView(v)} style={[st.segBtn, view === v && st.segOn]}>
              <Text style={[st.segText, view === v && { color: C.bg }]}>{v === 'liste' ? 'Liste' : 'Carte'}</Text>
            </Pressable>
          ))}
        </View>
        <Status s={s} identifying={identifyingId === s.id} onRetry={() => identify(s.id)} />
      </View>

      {view === 'carte' ? (
        <MapView key={s.id} s={s} width={width} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 14 }}>
          <View style={st.grid}>
            <Stat value={String(s.runs.length)} label={s.runs.length > 1 ? 'descentes' : 'descente'} />
            <Stat value={stats?.pistes != null ? String(stats.pistes) : '–'} label="pistes différentes" />
            <Stat value={stats?.fresh != null ? String(stats.fresh) : '–'} label={stats?.fresh === 1 ? 'nouvelle piste' : 'nouvelles pistes'} color={stats?.fresh ? C.good : C.text} />
            <Stat value={fmtDuration(skiS)} label="sur les skis" />
          </View>
          {day?.status === 'ok' ? <ColorBar meters={day.metersByColor} /> : null}

          {items.length ? <Label style={{ marginTop: 4 }}>Le fil de la journée</Label> : null}
          <View style={{ gap: 6 }}>
            {items.map((it) =>
              it.kind === 'lift' ? (
                <LiftRow key={`l${it.lift.start}`} lift={it.lift} />
              ) : (
                <RunRow key={`r${it.run.index}`} s={s} run={it.run} day={it.day} fresh={!!it.day?.segments.some((x) => x.key && stats?.freshKeys.has(x.key))} />
              ),
            )}
          </View>
          {!s.runs.length ? <Text style={st.muted}>Aucune descente détectée ce jour-là.</Text> : null}
        </ScrollView>
      )}
    </View>
  );
}

function Status({ s, identifying, onRetry }: { s: SessionSummary; identifying: boolean; onRetry: () => void }) {
  if (identifying)
    return (
      <View style={st.status}>
        <ActivityIndicator color={C.accent} />
        <Text style={st.statusText}>Identification des pistes…</Text>
      </View>
    );
  if (!s.day || s.day.status === 'no-map')
    return (
      <Pressable accessibilityRole="button" onPress={onRetry} style={st.status}>
        <Text style={[st.statusText, { flex: 1 }]}>Pistes pas encore identifiées : il faut du réseau pour télécharger la carte de la station.</Text>
        <Text style={st.retry}>Réessayer</Text>
      </Pressable>
    );
  if (s.day.status === 'no-gps')
    return (
      <View style={st.status}>
        <Text style={st.statusText}>Pas de position GPS enregistrée sur cette sortie : impossible de retrouver les pistes.</Text>
      </View>
    );
  if (s.day.status === 'no-pistes')
    return (
      <View style={st.status}>
        <Text style={st.statusText}>Aucune piste connue autour de ce lieu dans OpenStreetMap.</Text>
      </View>
    );
  return null;
}

function RunRow({ s, run, day, fresh }: { s: SessionSummary; run: RunAnalysis; day: DayRun | null; fresh: boolean }) {
  const name = day ? runLabel(day) : null;
  const carvedColor = run.carvedPct >= 60 ? C.accent : '#FF9F43';
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Text style={st.time}>{hhmm(run.start)}</Text>
      <View style={st.rail} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Descente ${run.index + 1}${name ? `, ${name}` : ''}. Voir l'analyse`}
        onPress={() => router.push({ pathname: '/descente/[id]/[run]', params: { id: s.id, run: String(run.index) } })}
        style={st.runCard}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <PisteDiamond color={PISTE[day?.color ?? 'inconnue']} size={12} />
          <Text style={st.runName} numberOfLines={1}>
            {name ?? `Descente ${run.index + 1}`}
          </Text>
          {fresh ? <Text style={st.badge}>Nouvelle</Text> : null}
          <Chevron />
        </View>
        <Text style={st.runStats}>
          {fmtNum(run.distanceKm, 1)} km · max {Math.round(run.speedMaxKmh)} km/h
          {run.missingMotion ? '' : <Text style={{ color: carvedColor, fontFamily: F.bold }}>{` · ${run.carvedPct} % carvé`}</Text>}
        </Text>
      </Pressable>
    </View>
  );
}

function LiftRow({ lift }: { lift: DayLift }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 34 }}>
      <Text style={[st.time, { paddingTop: 0, color: C.label, fontFamily: F.regular, fontSize: 12 }]}>{hhmm(lift.start)}</Text>
      <View style={[st.rail, { alignSelf: 'stretch' }]} />
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Path d="M2 5 L22 3 M12 4 V9 M7 13 H17" stroke={C.label} strokeWidth={2} strokeLinecap="round" />
        <Rect x={7} y={9} width={10} height={9} rx={2} stroke={C.label} strokeWidth={2} />
      </Svg>
      <Text style={st.liftText} numberOfLines={1}>
        {lift.name ?? liftKind(lift.kind)} · {Math.max(1, Math.round((lift.end - lift.start) / 60))} min
      </Text>
    </View>
  );
}

const liftKind = (k: string | null) =>
  k === 'gondola' || k === 'mixed_lift'
    ? 'Télécabine'
    : k === 'cable_car'
      ? 'Téléphérique'
      : k === 'chair_lift'
        ? 'Télésiège'
        : k === 'drag_lift' || k === 't-bar' || k === 'j-bar' || k === 'platter' || k === 'rope_tow'
          ? 'Téléski'
          : k === 'magic_carpet'
            ? 'Tapis'
            : 'Remontée';

function MapView({ s, width }: { s: SessionSummary; width: number }) {
  const [height, setHeight] = useState(0);
  const [gps, setGps] = useState<GpsPoint[] | null>(null);
  const [map, setMap] = useState<SkiMap | null>(null);
  const [selected, setSelected] = useState<number | null>(s.runs.length ? s.runs[0].index : null);
  // Le composant est recréé pour chaque sortie : le tracé GPS n'est lu qu'une fois.
  useEffect(() => {
    let alive = true;
    loadGps(s.id).then((g) => alive && setGps(g));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // La carte des pistes, elle, est relue quand l'identification vient de finir (sans perdre la descente choisie).
  const cLat = s.day?.center?.lat ?? gps?.[0]?.lat ?? null;
  const cLon = s.day?.center?.lon ?? gps?.[0]?.lon ?? null;
  const computedAt = s.day?.computedAt ?? 0;
  useEffect(() => {
    if (cLat == null || cLon == null) return;
    let alive = true;
    cachedMap(cLat, cLon)
      .then((m) => alive && setMap(m))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [cLat, cLon, computedAt]);

  const run = s.runs.find((r) => r.index === selected) ?? null;
  const dayRun = run ? s.day?.runs.find((d) => d.run === run.index) ?? null : null;
  // Sans descente, la carte prend toute la hauteur ; sinon la fiche se pose par-dessus le bas de la carte.
  const sheetH = run ? 150 : 0;
  const mapH = Math.max(240, height - sheetH + (run ? 20 : 0));

  if (!gps) return <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} />;
  if (!gps.length) return <Text style={[st.muted, { paddingHorizontal: 20 }]}>Pas de tracé GPS pour cette sortie.</Text>;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 ? <DayMap width={width} height={mapH} map={map} gps={gps} runs={s.runs} selected={selected} onSelect={setSelected} /> : null}
      <Text style={st.osm}>© contributeurs OpenStreetMap</Text>
      {run ? (
        <View style={st.sheet}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={st.num}>
              <Text style={st.numText}>{run.index + 1}</Text>
            </View>
            <Text style={st.runName} numberOfLines={1}>
              {(dayRun && runLabel(dayRun)) ?? `Descente ${run.index + 1}`}
            </Text>
            <PisteDiamond color={PISTE[dayRun?.color ?? 'inconnue']} size={12} />
            <Text style={st.muted}>{hhmm(run.start)}</Text>
          </View>
          <Text style={st.runStats}>
            {fmtNum(run.distanceKm, 1)} km · {fmtDuration(run.durationS)} · max {Math.round(run.speedMaxKmh)} km/h
            {run.missingMotion ? '' : ` · ${run.carvedPct} % carvé`}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/descente/[id]/[run]', params: { id: s.id, run: String(run.index) } })}
            style={st.cta}
          >
            <Text style={st.ctaText}>Voir l’analyse des virages</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ dir, disabled, onPress }: { dir: 'prev' | 'next'; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 'prev' ? 'Journée précédente' : 'Journée suivante'}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[st.round, disabled && { opacity: 0.35 }]}
    >
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
        <Path d={dir === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} stroke={C.text} strokeWidth={2.2} strokeLinecap="round" />
      </Svg>
    </Pressable>
  );
}

function Stat({ value, label, color = C.text }: { value: string; label: string; color?: string }) {
  return (
    <View style={st.stat}>
      <Text style={[st.statValue, { color }]}>{value}</Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg, paddingHorizontal: 20, gap: 16 },
  top: { paddingHorizontal: 20, paddingBottom: 12, gap: 12 },
  h1: { fontFamily: F.display, fontSize: 28, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  cardTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', backgroundColor: C.card, borderRadius: 22, padding: 4, height: 44 },
  segBtn: { flex: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.accent },
  segText: { fontFamily: F.semibold, fontSize: 14, color: C.muted },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.accentDeep, borderRadius: 16, paddingHorizontal: 14, minHeight: 44, paddingVertical: 8 },
  statusText: { fontFamily: F.medium, fontSize: 13, lineHeight: 18, color: C.textSoft },
  retry: { fontFamily: F.bold, fontSize: 13, color: C.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { width: '47%', flexGrow: 1, backgroundColor: C.card, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14 },
  statValue: { fontFamily: F.display, fontSize: 26 },
  statLabel: { fontFamily: F.regular, fontSize: 12, color: C.muted, marginTop: 2 },
  time: { width: 44, paddingTop: 14, fontFamily: F.semibold, fontSize: 13, color: C.textSoft, textAlign: 'right' },
  rail: { width: 2, backgroundColor: '#1C2D4A' },
  runCard: { flex: 1, backgroundColor: C.card, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, gap: 6 },
  runName: { flex: 1, fontFamily: F.semibold, fontSize: 16, color: C.text },
  runStats: { fontFamily: F.regular, fontSize: 12, color: C.muted },
  badge: { fontFamily: F.bold, fontSize: 11, color: C.good, backgroundColor: '#12361F', borderRadius: 11, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  liftText: { flex: 1, fontFamily: F.regular, fontSize: 13, color: C.muted },
  osm: { position: 'absolute', right: 8, top: 6, fontFamily: F.regular, fontSize: 10, color: '#334155' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#0B1626', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingHorizontal: 20, gap: 10 },
  num: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#FF9F43', alignItems: 'center', justifyContent: 'center' },
  numText: { fontFamily: F.bold, fontSize: 13, color: C.bg },
  cta: { height: 44, borderRadius: 22, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: F.bold, fontSize: 15, color: C.bg },
});
