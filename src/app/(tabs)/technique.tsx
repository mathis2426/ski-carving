import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Rect } from 'react-native-svg';

import { levelOf } from '../../analysis/session';
import { PisteTrace } from '../../components/illustrations';
import { Card, Chevron, Label, PisteDiamond } from '../../components/ui';
import { runLabel } from '../../pistes/match';
import { useSessions } from '../../storage/useSessions';
import { C, F, PISTE, fmtDate, sideFr } from '../../theme';

/** Module carving : niveau, objectif du moment et analyse de chaque descente. */
export default function Technique() {
  const insets = useSafeAreaInsets();
  const sessions = useSessions();
  const last = sessions?.find((s) => s.runs.length > 0);
  const level = sessions ? levelOf(sessions) : null;

  // Objectif : le côté le plus faible de la dernière sortie.
  const turns = last?.runs.flatMap((r) => r.turns) ?? [];
  const left = turns.filter((t) => t.side === 'left');
  const right = turns.filter((t) => t.side === 'right');
  const avg = (ts: typeof turns) => (ts.length ? ts.reduce((s, t) => s + t.edge, 0) / ts.length : 0);
  const l = avg(left);
  const r = avg(right);
  const weak = l < r ? 'left' : 'right';
  // Il faut des virages des deux côtés pour comparer (sinon « 0° » d'un côté n'a pas de sens).
  const showGoal = left.length >= 3 && right.length >= 3 && Math.abs(l - r) >= 4;
  const hasMotion = !!last?.runs.some((x) => !x.missingMotion);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 32, paddingHorizontal: 20, gap: 14 }}>
      <Text style={st.h1}>Technique</Text>

      {!last ? (
        <Card>
          <Text style={st.cardTitle}>Pas encore de descente analysée</Text>
          <Text style={st.muted}>Fixe ton AirPod sur la chaussure et lance une session : l’analyse de tes virages apparaîtra ici.</Text>
        </Card>
      ) : null}

      {last && !hasMotion ? (
        <Card>
          <Label>Dernière sortie · {fmtDate(last.startedAt)}</Label>
          <Text style={st.muted}>L’AirPod n’a pas envoyé de données pendant tes descentes : pas d’analyse des virages pour cette sortie.</Text>
        </Card>
      ) : null}

      {last && hasMotion ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Label>Dernière sortie · {fmtDate(last.startedAt)}</Label>
            <Text style={st.soft}>
              {last.turnCount} virages · {last.carvedPct} % carvés
            </Text>
            {level && level.average > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                <PisteDiamond color={level.level.color} size={11} />
                <Text style={st.levelText}>Niveau piste {level.level.name.toLowerCase()}</Text>
              </View>
            ) : null}
          </View>
          <View style={{ alignItems: 'center' }}>
            <Text style={st.score}>{last.score}</Text>
            <Text style={st.small}>score</Text>
          </View>
        </Card>
      ) : null}

      {showGoal ? (
        <View style={st.goal} accessible accessibilityLabel={`Objectif : égaliser tes virages à ${sideFr(weak)}`}>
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
        </View>
      ) : null}

      {last ? <Label style={{ marginTop: 4 }}>Tes descentes</Label> : null}
      {last?.runs.map((run) => {
        const d = last.day?.runs.find((x) => x.run === run.index) ?? null;
        const name = d ? runLabel(d) : null;
        return (
          <Pressable
            key={run.index}
            accessibilityRole="button"
            accessibilityLabel={`Descente ${run.index + 1}${name ? `, ${name}` : ''}, score ${run.score}`}
            onPress={() => router.push({ pathname: '/descente/[id]/[run]', params: { id: last.id, run: String(run.index) } })}
            style={st.run}
          >
            <View style={st.mini}>
              <PisteTrace turns={run.turns.slice(0, 6)} width={56} height={80} numbers={false} strokeWidth={3} trees={false} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {d ? <PisteDiamond color={PISTE[d.color]} size={10} /> : null}
                <Text style={st.runName} numberOfLines={1}>
                  {name ?? `Descente ${run.index + 1}`}
                </Text>
              </View>
              <Text style={st.muted}>{run.missingMotion ? 'AirPod sans données' : `${run.turnCount} virages · ${run.carvedPct} % carvés`}</Text>
            </View>
            <Text style={st.runScore}>{run.missingMotion ? '–' : run.score}</Text>
            <Chevron />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  h1: { fontFamily: F.display, fontSize: 28, color: C.text },
  cardTitle: { fontFamily: F.semibold, fontSize: 17, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, lineHeight: 18, color: C.muted },
  soft: { fontFamily: F.regular, fontSize: 14, color: C.textSoft },
  levelText: { fontFamily: F.semibold, fontSize: 13, color: C.text },
  score: { fontFamily: F.display, fontSize: 34, color: C.accent },
  small: { fontFamily: F.semibold, fontSize: 12, color: C.muted },
  goal: { backgroundColor: C.card, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', gap: 12, alignItems: 'center' },
  goalText: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.textSoft },
  run: { backgroundColor: C.card, borderRadius: 18, padding: 10, paddingRight: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  mini: { width: 56, height: 80, borderRadius: 12, overflow: 'hidden' },
  runName: { flex: 1, fontFamily: F.semibold, fontSize: 15, color: C.text },
  runScore: { fontFamily: F.display, fontSize: 24, color: C.accent },
});
