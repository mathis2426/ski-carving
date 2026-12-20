import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { BackButton, Card, Label } from '../components/ui';
import { SkyIcon } from '../components/weather';
import { useConditions } from '../conditions/useConditions';
import { stationLabel } from '../stations/skiradar';
import { useSessions } from '../storage/useSessions';
import { C, F } from '../theme';
import { fmtTemp, skyLabel, skyOf } from '../weather/openMeteo';

const hour = (t: number) => `${new Date(t * 1000).getHours()} h`;
const dayName = (t: number, i: number) => {
  if (i === 0) return 'Aujourd’hui';
  const d = new Date(t * 1000).toLocaleDateString('fr-FR', { weekday: 'long' });
  return d.charAt(0).toUpperCase() + d.slice(1);
};
const ago = (t: number) => {
  const m = Math.round((Date.now() / 1000 - t) / 60);
  return m < 1 ? 'à l’instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`;
};
const uvLabel = (uv: number) => (uv < 3 ? 'Faible' : uv < 6 ? 'Modéré' : uv < 8 ? 'Fort' : 'Très fort');

/** Météo de la station : pied et sommet, heure par heure, bulletin de la station, 3 prochains jours. */
export default function Meteo() {
  const insets = useSafeAreaInsets();
  const sessions = useSessions();
  const cond = useConditions(sessions?.[0]?.day?.center ?? null, sessions !== null);
  const [refreshing, setRefreshing] = useState(false);
  const station = cond.station;
  const w = cond.weather;
  const b = cond.bulletin;
  const today = w?.days[0];

  const refresh = async () => {
    setRefreshing(true);
    await cond.refresh();
    setRefreshing(false);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: C.bg }}
      contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 32, paddingHorizontal: 20, gap: 14 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={C.accent} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton />
        <View style={{ flex: 1 }}>
          <Text style={st.h1} numberOfLines={1}>
            Météo{station ? ` · ${stationLabel(station)}` : ''}
          </Text>
          {w ? <Text style={st.muted}>Mis à jour {ago(w.fetchedAt)}</Text> : null}
        </View>
      </View>

      {cond.status === 'loading' ? <ActivityIndicator color={C.accent} style={{ marginTop: 40 }} /> : null}
      {cond.status === 'no-location' ? (
        <Card>
          <Text style={st.soft}>Autorise la localisation pour voir la météo de ta station.</Text>
        </Card>
      ) : null}
      {cond.status === 'no-station' ? (
        <Card>
          <Text style={st.soft}>Aucune station de ski à moins de 12 km de toi.</Text>
        </Card>
      ) : null}
      {cond.status === 'ok' && !w ? (
        <Pressable accessibilityRole="button" onPress={refresh} style={st.retryCard}>
          <Text style={st.soft}>Météo indisponible (pas de réseau ?).</Text>
          <Text style={st.retry}>Réessayer</Text>
        </Pressable>
      ) : null}

      {w ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 4 }} accessible accessibilityLabel={`${fmtTemp(w.base.now.temp)}, ${skyLabel(w.base.now.code)}`}>
            <SkyIcon sky={skyOf(w.base.now.code)} size={72} />
            <View style={{ flex: 1 }}>
              <Text style={st.hero}>{fmtTemp(w.base.now.temp)}</Text>
              <Text style={st.soft}>
                {skyLabel(w.base.now.code)}
                {w.base.now.feels != null ? ` · ressenti ${fmtTemp(w.base.now.feels)}` : ''}
              </Text>
            </View>
          </View>

          <Card>
            <Label>{w.top ? 'Pied et sommet' : 'Au pied des pistes'}</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Spot title={`Pied · ${Math.round(w.base.elevation)} m`} temp={w.base.now.temp} wind={w.base.now.wind} gusts={w.base.now.gusts} />
              {w.top ? (
                <>
                  <Svg width={60} height={70} viewBox="0 0 70 90">
                    <Path d="M2 88 L35 8 L68 88 Z" fill={C.ridgeFront} />
                    <Path d="M35 8 L25 32 L31 29 L35 34 L40 29 L45 32 Z" fill={C.snowBright} />
                  </Svg>
                  <Spot title={`Sommet · ${Math.round(w.top.elevation)} m`} temp={w.top.now.temp} wind={w.top.now.wind} gusts={w.top.now.gusts} right />
                </>
              ) : null}
            </View>
          </Card>

          <View style={st.grid}>
            <Chip label="Isotherme 0 °C" value={w.freezingM != null ? `${Math.round(w.freezingM / 50) * 50} m` : '–'} />
            <Chip label="Neige fraîche 24 h" value={w.snow24Cm != null ? `${w.snow24Cm} cm` : '–'} />
            <Chip label="Nuages" value={w.base.now.cloud != null ? `${Math.round(w.base.now.cloud)} %` : '–'} />
            <Chip label="Indice UV" value={today?.uv != null ? `${uvLabel(today.uv)} · ${Math.round(today.uv)}` : '–'} />
          </View>

          {w.hours.length ? (
            <Card>
              <Label>Heure par heure</Label>
              <View style={{ flexDirection: 'row' }}>
                {w.hours.slice(0, 6).map((h) => (
                  <View key={h.t} style={{ flex: 1, alignItems: 'center', gap: 6 }} accessible accessibilityLabel={`${hour(h.t)} : ${fmtTemp(h.temp)}, ${skyLabel(h.code)}`}>
                    <Text style={st.muted}>{hour(h.t)}</Text>
                    <SkyIcon sky={skyOf(h.code)} size={24} />
                    <Text style={st.hourTemp}>{fmtTemp(h.temp)}</Text>
                  </View>
                ))}
              </View>
            </Card>
          ) : null}
        </>
      ) : null}

      {b ? (
        <Card style={{ gap: 12 }}>
          <Label>Bulletin de la station</Label>
          {b.basCm != null || b.hautCm != null ? (
            <View style={{ flexDirection: 'row', gap: 28 }}>
              {b.basCm != null ? <Big label="Neige en bas" value={`${b.basCm} cm`} /> : null}
              {b.hautCm != null ? <Big label="Neige en haut" value={`${b.hautCm} cm`} /> : null}
            </View>
          ) : null}
          {b.pistesOuvertes != null ? <Gauge label="Pistes ouvertes" open={b.pistesOuvertes} total={b.pistesTotal} /> : null}
          {b.remonteesOuvertes != null ? <Gauge label="Remontées ouvertes" open={b.remonteesOuvertes} total={b.remonteesTotal} /> : null}
          {b.releveLe && Number.isFinite(Date.parse(b.releveLe)) ? <Text style={st.small}>Relevé de la station : {new Date(b.releveLe).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}</Text> : null}
        </Card>
      ) : cond.status === 'ok' ? (
        <Card>
          <Label>Bulletin de la station</Label>
          <Text style={st.muted}>Pas de bulletin publié aujourd’hui pour cette station.</Text>
        </Card>
      ) : null}

      {w && w.days.length > 1 ? (
        <Card style={{ gap: 4 }}>
          <Label>Prochains jours</Label>
          {w.days.slice(0, 4).map((d, i) => (
            <View key={d.t} style={st.dayRow} accessible accessibilityLabel={`${dayName(d.t, i)} : ${fmtTemp(d.min)} à ${fmtTemp(d.max)}, ${skyLabel(d.code)}`}>
              <Text style={st.dayName}>{dayName(d.t, i)}</Text>
              <SkyIcon sky={skyOf(d.code)} size={28} />
              <Text style={st.dayTemp}>
                {fmtTemp(d.min)} / {fmtTemp(d.max)}
              </Text>
              <Text style={st.daySnow}>{d.snowCm != null && d.snowCm >= 1 ? `+${Math.round(d.snowCm)} cm` : ''}</Text>
            </View>
          ))}
        </Card>
      ) : null}

      <Text style={st.small}>Prévisions Météo-France et autres modèles via Open-Meteo (CC BY 4.0) · bulletins skiradar.fr · tire vers le bas pour actualiser</Text>
    </ScrollView>
  );
}

function Spot({ title, temp, wind, gusts, right }: { title: string; temp: number; wind: number | null; gusts: number | null; right?: boolean }) {
  const windy = gusts != null && gusts >= 50;
  return (
    <View style={{ alignItems: right ? 'flex-end' : 'flex-start', flexShrink: 1 }}>
      <Text style={st.muted}>{title}</Text>
      <Text style={st.spotTemp}>{fmtTemp(temp)}</Text>
      {wind != null ? (
        <Text style={[st.muted, windy && { color: '#FF9F43', fontFamily: F.semibold }]}>
          vent {Math.round(wind)}
          {gusts != null ? ` · rafales ${Math.round(gusts)}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.chip}>
      <Text style={st.muted}>{label}</Text>
      <Text style={st.chipValue}>{value}</Text>
    </View>
  );
}

function Big({ label, value }: { label: string; value: string }) {
  return (
    <View>
      <Text style={st.muted}>{label}</Text>
      <Text style={st.big}>{value}</Text>
    </View>
  );
}

function Gauge({ label, open, total }: { label: string; open: number; total: number | null }) {
  const pct = total ? Math.max(0, Math.min(1, open / total)) : null;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${label} : ${open}${total ? ` sur ${total}` : ''}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={st.soft}>{label}</Text>
        <Text style={st.gaugeValue}>{total ? `${open} / ${total}` : open}</Text>
      </View>
      {pct != null ? (
        <View style={st.track}>
          <View style={[st.fill, { width: `${pct * 100}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  h1: { fontFamily: F.display, fontSize: 22, color: C.text },
  hero: { fontFamily: F.display, fontSize: 56, lineHeight: 60, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  soft: { fontFamily: F.regular, fontSize: 15, color: C.textSoft },
  small: { fontFamily: F.regular, fontSize: 11, lineHeight: 16, color: C.label },
  spotTemp: { fontFamily: F.display, fontSize: 30, color: C.text, marginVertical: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { width: '47%', flexGrow: 1, backgroundColor: C.card, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 14, gap: 4 },
  chipValue: { fontFamily: F.display, fontSize: 22, color: C.text },
  hourTemp: { fontFamily: F.bold, fontSize: 15, color: C.text },
  big: { fontFamily: F.display, fontSize: 24, color: C.text, marginTop: 2 },
  gaugeValue: { fontFamily: F.bold, fontSize: 15, color: C.text },
  track: { height: 8, borderRadius: 4, backgroundColor: C.cardDeep, overflow: 'hidden' },
  fill: { height: 8, backgroundColor: C.accent },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  dayName: { width: 110, fontFamily: F.semibold, fontSize: 15, color: C.text },
  dayTemp: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.textSoft },
  daySnow: { fontFamily: F.bold, fontSize: 14, color: C.accent },
  retryCard: { backgroundColor: C.card, borderRadius: 22, padding: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  retry: { fontFamily: F.bold, fontSize: 14, color: C.accent },
});
