import { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { router } from 'expo-router';

import { C, F } from '../theme';

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Label({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[s.label, style]}>{children}</Text>;
}

export function Chevron({ color = C.label, size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={2.5} strokeLinecap="round" />
    </Svg>
  );
}

export function BackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Retour"
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      style={s.round}
      hitSlop={8}
    >
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
        <Path d="M15 5l-7 7 7 7" stroke={C.text} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </Pressable>
  );
}

export function Tile({ label, value, unit, delta }: { label: string; value: string; unit?: string; delta?: string }) {
  return (
    <View style={s.tile}>
      <Text style={s.tileLabel}>{label}</Text>
      <Text style={s.tileValue}>
        {value}
        {unit ? <Text style={s.tileUnit}> {unit}</Text> : null}
      </Text>
      {delta ? <Text style={s.delta}>{delta}</Text> : null}
    </View>
  );
}

export function PisteDiamond({ color, size = 14 }: { color: string; size?: number }) {
  // Losange noir sur fond sombre : un liseré clair le rend visible.
  const dark = color === '#0B0F14';
  return (
    <View
      style={{ width: size, height: size, borderRadius: 3, backgroundColor: color, transform: [{ rotate: '45deg' }], borderWidth: dark ? 1.5 : 0, borderColor: C.text }}
    />
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 22, padding: 16, gap: 10 },
  label: { fontFamily: F.semibold, fontSize: 12, color: C.label, letterSpacing: 0.7, textTransform: 'uppercase' },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  tile: { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 12 },
  tileLabel: { fontFamily: F.regular, fontSize: 12, color: C.muted },
  tileValue: { fontFamily: F.display, fontSize: 22, color: C.text, marginTop: 4 },
  tileUnit: { fontFamily: F.semibold, fontSize: 12, color: C.muted },
  delta: { fontFamily: F.bold, fontSize: 12, color: C.good, marginTop: 2 },
  body: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text },
  muted: { fontFamily: F.regular, fontSize: 13, color: C.muted },
  h1: { fontFamily: F.display, fontSize: 24, color: C.text },
});
