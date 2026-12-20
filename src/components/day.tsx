import { StyleSheet, Text, View } from 'react-native';

import { SessionSummary } from '../analysis/types';
import { newPistes } from '../pistes/match';
import { Couleur } from '../pistes/types';
import { C, F, PISTE, fmtNum } from '../theme';

const ORDER: Couleur[] = ['verte', 'bleue', 'rouge', 'noire', 'inconnue'];
const BAR: Record<Couleur, string> = { ...PISTE, noire: '#46607F', inconnue: '#2A3B57' };

/** Chiffres clés d'une journée : pistes différentes, nouvelles pistes de la saison, mètres reconnus. */
export function dayStats(s: SessionSummary, all: SessionSummary[]) {
  const day = s.day?.status === 'ok' ? s.day : null;
  const earlier = all.filter((x) => x.startedAt < s.startedAt).map((x) => x.day);
  const fresh = day ? newPistes(day, earlier) : null;
  const meters = day ? Object.values(day.metersByColor).reduce((a, b) => a + b, 0) : 0;
  const isToday = new Date(s.startedAt * 1000).toDateString() === new Date().toDateString();
  return { day, pistes: day ? day.pisteKeys.length : null, fresh: fresh ? fresh.size : null, freshKeys: fresh ?? new Set<string>(), meters, isToday };
}

/** Barre des kilomètres par couleur de piste, avec sa légende. */
export function ColorBar({ meters }: { meters: Record<Couleur, number> }) {
  const total = ORDER.reduce((s, c) => s + meters[c], 0);
  if (total <= 0) return null;
  const parts = ORDER.filter((c) => meters[c] > 0);
  const legend = parts
    .filter((c) => c !== 'inconnue')
    .map((c) => `${c === 'verte' ? 'vertes' : c === 'bleue' ? 'bleues' : c === 'rouge' ? 'rouges' : 'noires'} ${fmtNum(meters[c] / 1000, 1)}`)
    .join(' · ');
  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={`${fmtNum(total / 1000, 1)} kilomètres de pistes : ${legend}`}>
      <View style={st.bar}>
        {parts.map((c) => (
          <View key={c} style={{ flex: meters[c], backgroundColor: BAR[c] }} />
        ))}
      </View>
      <Text style={st.legend}>
        {fmtNum(total / 1000, 1)} km de pistes{legend ? ` · ${legend}` : ''}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2 },
  legend: { fontFamily: F.regular, fontSize: 12, color: C.muted },
});
