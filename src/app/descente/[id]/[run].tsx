import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Line, Path, Rect } from 'react-native-svg';

import { RunAnalysis } from '../../../analysis/types';
import { runLabel } from '../../../pistes/match';
import { PisteTrace, SkiAngle } from '../../../components/illustrations';
import { BackButton, Card, Chevron, Label, Tile } from '../../../components/ui';
import { useRecorder } from '../../../recording/useRecorder';
import { useSession } from '../../../storage/useSessions';
import { runShareText } from '../../../shareText';
import { C, F, fmtDate, fmtDuration, fmtNum, fmtTime } from '../../../theme';

export default function RunScreen() {
  const { id, run } = useLocalSearchParams<{ id: string; run: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const rec = useRecorder();
  const live = id === 'live';
  const session = useSession(live ? undefined : id);
  const runs: RunAnalysis[] = live ? rec.runs : session?.runs ?? [];
  const idx = Math.max(0, Math.min(runs.length - 1, Number(run) || 0));
  const r = runs[idx];

  if (!r) {
    return (
      <View style={[st.center, { paddingTop: insets.top, paddingHorizontal: 32 }]}>
        {session === undefined && !live ? (
          <Text style={st.muted}>Chargement…</Text>
        ) : (
          <>
            <Text style={st.emptyTitle}>Descente introuvable</Text>
            <Text style={[st.muted, { textAlign: 'center', lineHeight: 19 }]}>
              {live ? 'Aucune descente terminée pour l’instant dans cette session.' : 'Cette sortie a peut-être été supprimée.'}
            </Text>
            <BackButton />
          </>
        )}
      </View>
    );
  }

  const share = () => Share.share({ message: runShareText(r, session?.place, idx + 1) }).catch(() => undefined);
  const go = (i: number) => router.setParams({ run: String(i) });
  const avgAll = runs.length ? runs.reduce((s, x) => s + x.score, 0) / runs.length : r.score;
  const delta = Math.round(r.score - avgAll);
  const carved = r.turns.filter((t) => t.carved).length;
  const gap = Math.round(Math.abs(r.edgeRight - r.edgeLeft));
  const weak = r.edgeLeft < r.edgeRight ? 'gauche' : 'droite';
  const mapW = width - 40;
  const mapH = Math.max(320, Math.min(520, 120 + r.turns.length * 14));
  const dayRun = live ? null : session?.day?.runs.find((d) => d.run === r.index) ?? null;
  const piste = dayRun ? runLabel(dayRun) : null;
  const subtitle = [piste ?? session?.day?.station ?? session?.place, fmtDate(r.start), fmtTime(r.start), fmtDuration(r.durationS)].filter(Boolean).join(' · ');

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <View style={{ flex: 1 }}>
          <Text style={st.h1}>Descente {idx + 1}</Text>
          <Text style={st.muted} numberOfLines={1}>{subtitle}</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Descente précédente" disabled={idx === 0} onPress={() => go(idx - 1)} style={[st.navBtn, idx === 0 && { opacity: 0.3 }]}>
            <View style={{ transform: [{ rotate: '180deg' }] }}>
              <Chevron color={C.text} />
            </View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Descente suivante" disabled={idx >= runs.length - 1} onPress={() => go(idx + 1)} style={[st.navBtn, idx >= runs.length - 1 && { opacity: 0.3 }]}>
            <Chevron color={C.text} />
          </Pressable>
        </View>
      </View>

      <View style={[st.map, { height: mapH }]}>
        <PisteTrace turns={r.turns} width={mapW} height={mapH} />
        {r.turnCount === 0 ? (
          <View style={st.mapEmpty}>
            <Text style={st.mapEmptyText}>
              {r.missingMotion ? 'Pas de données de l’AirPod sur cette descente.' : 'Aucun virage détecté sur cette descente.'}
            </Text>
          </View>
        ) : null}
        <View style={st.scoreBox}>
          <Text style={st.scoreLabel}>Score carving</Text>
          <Text style={st.scoreValue}>{r.score}</Text>
          {runs.length > 1 ? (
            <Text style={[st.scoreDelta, delta < 0 && { color: C.danger }]}>
              {delta >= 0 ? '+' : ''}
              {delta} vs ta journée
            </Text>
          ) : null}
        </View>
        <View style={st.legend}>
          <View style={st.legendRow}>
            <Svg width={18} height={6}><Line x1={1} y1={3} x2={17} y2={3} stroke={C.traceCarved} strokeWidth={4} strokeLinecap="round" /></Svg>
            <Text style={st.legendText}>Carvé · {carved}</Text>
          </View>
          <View style={st.legendRow}>
            <Svg width={18} height={6}><Line x1={1} y1={3} x2={17} y2={3} stroke={C.traceSkid} strokeWidth={4} strokeLinecap="round" strokeDasharray="2 5" /></Svg>
            <Text style={st.legendText}>Dérapé · {r.turnCount - carved}</Text>
          </View>
        </View>
      </View>

      <Card>
        <Label>Prise de carre</Label>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          <View style={{ alignItems: 'center' }}>
            <SkiAngle angle={-r.edgeLeft} color={C.snow} />
            <Text style={st.angle}>{Math.round(r.edgeLeft)}°</Text>
            <Text style={st.muted}>virages à gauche</Text>
          </View>
          <View style={{ alignItems: 'center' }}>
            <SkiAngle angle={r.edgeRight} color={C.accent} />
            <Text style={[st.angle, { color: C.accent }]}>{Math.round(r.edgeRight)}°</Text>
            <Text style={st.muted}>virages à droite</Text>
          </View>
        </View>
        {gap >= 2 ? (
          <View style={st.gapRow}>
            <Text style={st.gapText}>Écart {gap}°</Text>
            <Svg width={100} height={6}>
              <Rect width={100} height={6} rx={3} fill={C.cardDeep} />
              <Rect width={100 - Math.min(60, gap * 3)} height={6} rx={3} fill={C.snow} />
            </Svg>
            <Text style={st.muted}>à {weak}</Text>
          </View>
        ) : null}
      </Card>

      <Card>
        <Label>Le conseil du moniteur</Label>
        {r.advice.map((a, i) => (
          <Text key={i} style={st.body}>{a}</Text>
        ))}
      </Card>

      <Pressable accessibilityRole="button" accessibilityLabel="Partager le résumé de la descente" onPress={share} style={({ pressed }) => [st.share, pressed && { opacity: 0.85 }]}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
          <Path d="M12 15V3 M7 8l5-5 5 5" stroke={C.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" stroke={C.accent} strokeWidth={2} strokeLinecap="round" />
        </Svg>
        <Text style={st.shareText}>Partager</Text>
      </Pressable>

      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tile label="Vitesse max" value={String(r.speedMaxKmh)} unit="km/h" />
          <Tile label="Dénivelé" value={r.dropM > 0 ? `−${r.dropM}` : '0'} unit="m" />
          <Tile label="Rythme" value={fmtNum(r.rhythm, 0)} unit="vir./min" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tile label="Distance" value={fmtNum(r.distanceKm, 1)} unit="km" />
          <Tile label="Fluidité" value={fmtNum(r.fluidity, 1)} unit="/10" />
          <Tile label="Sauts" value={String(r.jumps)} unit={r.jumps ? `${fmtNum(r.maxAirtimeS, 1)} s` : undefined} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Tile label="Carre moy." value={`${Math.round(r.edgeAvg)}°`} />
          <Tile label="Carre max" value={`${Math.round(r.edgeMax)}°`} />
          <Tile label="Vitesse moy." value={String(r.speedAvgKmh)} unit="km/h" />
        </View>
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', gap: 16 },
  h1: { fontFamily: F.display, fontSize: 22, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  navBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  map: { borderRadius: 24, overflow: 'hidden', backgroundColor: C.snow },
  scoreBox: { position: 'absolute', left: 14, top: 14, backgroundColor: C.bg, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14 },
  scoreLabel: { fontFamily: F.semibold, fontSize: 11, color: C.label, letterSpacing: 0.7, textTransform: 'uppercase' },
  scoreValue: { fontFamily: F.display, fontSize: 34, color: C.accent, lineHeight: 38 },
  scoreDelta: { fontFamily: F.semibold, fontSize: 12, color: C.good },
  legend: { position: 'absolute', right: 14, top: 14, backgroundColor: C.bg, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12, gap: 4 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendText: { fontFamily: F.regular, fontSize: 12, color: C.text },
  angle: { fontFamily: F.display, fontSize: 26, color: C.text, marginTop: 4 },
  gapRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.ridgeBack },
  gapText: { fontFamily: F.semibold, fontSize: 15, color: C.text },
  share: { minHeight: 52, borderRadius: 26, backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  shareText: { fontFamily: F.semibold, fontSize: 16, color: C.accent },
  emptyTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  mapEmpty: { position: 'absolute', left: 20, right: 20, top: '45%', backgroundColor: C.bg, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16 },
  mapEmptyText: { fontFamily: F.medium, fontSize: 14, lineHeight: 20, color: C.textSoft, textAlign: 'center' },
  body: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text },
});
