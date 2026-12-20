import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { LEVELS, levelOf } from '../analysis/session';
import { MountainChart } from '../components/illustrations';
import { BackButton, Card, Chevron, Label, Tile } from '../components/ui';
import { useSessions } from '../storage/useSessions';
import { C, F, fmtDate } from '../theme';

export default function Progression() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const sessions = useSessions();
  const scored = (sessions ?? []).filter((s) => s.score > 0);
  const chrono = [...scored].sort((a, b) => a.startedAt - b.startedAt);
  const first = chrono[0];
  const latest = chrono[chrono.length - 1];
  const lvl = levelOf(scored);
  const barW = width - 72;
  const cursor = Math.max(0, Math.min(1, lvl.average / 100)) * barW;
  const record = scored.length ? Math.max(...scored.map((s) => s.score)) : 0;
  const diff = (a: number, b: number, unit: string) => {
    const d = Math.round(a - b);
    return `${d >= 0 ? '+' : '−'}${Math.abs(d)}${unit}`;
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <Text style={st.h1}>Ta saison</Text>
      </View>

      {sessions && scored.length === 0 ? (
        <Card>
          <Text style={st.cardTitle}>Pas encore de sortie analysée</Text>
          <Text style={st.muted}>Ta montagne de progression se dessinera ici après ta première journée.</Text>
        </Card>
      ) : null}

      {scored.length > 0 ? (
        <>
          <View style={[st.card, { paddingHorizontal: 10, paddingBottom: 0, overflow: 'hidden' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6 }}>
              <Label>Ta montagne</Label>
              {chrono.length > 1 ? <Text style={st.delta}>{diff(latest.score, first.score, '')} depuis ta 1re sortie</Text> : null}
            </View>
            <Text style={[st.muted, { paddingHorizontal: 6 }]}>Chaque sommet est une sortie. Le drapeau, ton record : {record}.</Text>
            <View style={{ marginTop: 8 }}>
              <MountainChart scores={chrono.map((s) => s.score)} width={width - 60} />
            </View>
          </View>

          <Card>
            <Label>Ton niveau carving</Label>
            <View style={{ height: 54 }}>
              <View style={{ position: 'absolute', left: 0, right: 0, top: 30, flexDirection: 'row', gap: 3 }}>
                {LEVELS.map((l) => (
                  <View key={l.name} style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: l.color, borderWidth: l.name === 'Noire' ? 2 : 0, borderColor: C.snow }} />
                ))}
              </View>
              <View style={{ position: 'absolute', left: cursor - 36, width: 72, top: 0, alignItems: 'center' }}>
                <Text style={st.cursor}>Toi · {lvl.average}</Text>
                <Svg width={10} height={6}><Path d="M0 0 L10 0 L5 6 Z" fill={C.text} /></Svg>
              </View>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {LEVELS.map((l) => (
                <Text key={l.name} style={[st.levelName, l.name === lvl.level.name && { color: C.text, fontFamily: F.bold }]}>{l.name}</Text>
              ))}
            </View>
            <Text style={st.muted}>
              Moyenne de tes 3 dernières sorties : {lvl.average}.{' '}
              {lvl.next ? `Passe à ${lvl.next.min} pour atteindre le niveau piste ${lvl.next.name.toLowerCase()}.` : 'Tu es au niveau maximal, bravo.'}
            </Text>
          </Card>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Tile label="Carre moy." value={`${latest.edgeAvg}°`} delta={chrono.length > 1 ? diff(latest.edgeAvg, first.edgeAvg, '°') : undefined} />
            <Tile label="Carvé" value={`${latest.carvedPct} %`} delta={chrono.length > 1 ? diff(latest.carvedPct, first.carvedPct, ' pts') : undefined} />
            <Tile label="Écart G/D" value={`${latest.edgeGap}°`} delta={chrono.length > 1 ? diff(latest.edgeGap, first.edgeGap, '°') : undefined} />
          </View>
        </>
      ) : null}

      {sessions && sessions.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Label>Sorties</Label>
          {sessions.map((s) => {
            const best = s.runs.reduce((b, r, i) => (r.score > s.runs[b].score ? i : b), 0);
            return (
              <Link key={s.id} href={{ pathname: '/descente/[id]/[run]', params: { id: s.id, run: String(best) } }} asChild disabled={!s.runs.length}>
                <Pressable style={st.row}>
                  <View style={{ flex: 1 }}>
                    <Text style={st.rowTitle}>{[s.place, fmtDate(s.startedAt)].filter(Boolean).join(' · ')}</Text>
                    <Text style={st.muted}>
                      {s.runs.length} descente{s.runs.length > 1 ? 's' : ''}
                      {s.score === record && record > 0 ? ' · record' : ''}
                    </Text>
                  </View>
                  <Text style={st.rowScore}>{s.score || '–'}</Text>
                  <Chevron />
                </Pressable>
              </Link>
            );
          })}
        </View>
      ) : null}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  h1: { fontFamily: F.display, fontSize: 24, color: C.text },
  card: { backgroundColor: C.card, borderRadius: 24, padding: 16, gap: 4 },
  cardTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, lineHeight: 19, color: C.muted },
  delta: { fontFamily: F.bold, fontSize: 13, color: C.good },
  cursor: { fontFamily: F.bold, fontSize: 12, color: C.bg, backgroundColor: C.text, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 2 },
  levelName: { flex: 1, textAlign: 'center', fontFamily: F.regular, fontSize: 12, color: C.muted },
  row: { backgroundColor: C.card, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowTitle: { fontFamily: F.semibold, fontSize: 15, color: C.text },
  rowScore: { fontFamily: F.display, fontSize: 24, color: C.accent },
});
