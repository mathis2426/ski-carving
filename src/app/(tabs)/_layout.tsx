import { Tabs } from 'expo-router/js-tabs';
import { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { C, F } from '../../theme';

const icon = (d: string, extra?: (color: ColorValue) => React.ReactNode) =>
  function TabIcon({ color }: { color: ColorValue }) {
    return (
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
        <Path d={d} stroke={color as string} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        {extra?.(color)}
      </Svg>
    );
  };

const HomeIcon = icon('M3 11 L12 4 L21 11 V20 H14 V14 H10 V20 H3 Z');
const DayIcon = icon('M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z', (c) => <Circle cx={12} cy={9.5} r={2.5} stroke={c as string} strokeWidth={2} />);
const TechIcon = icon('M12 2 C 4 6, 20 10, 12 14 S 4 20, 12 22');
const SeasonIcon = icon('M2 20 L9 9 L13 15 L16 11 L22 20 Z');

/** Les 4 onglets : Accueil · Journée · Technique · Saison. */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: C.bg },
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.label,
        tabBarStyle: { backgroundColor: '#0B1626', borderTopColor: '#1C2D4A' },
        tabBarLabelStyle: { fontFamily: F.semibold, fontSize: 11 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: HomeIcon }} />
      <Tabs.Screen name="journee" options={{ title: 'Journée', tabBarIcon: DayIcon }} />
      <Tabs.Screen name="technique" options={{ title: 'Technique', tabBarIcon: TechIcon }} />
      <Tabs.Screen name="saison" options={{ title: 'Saison', tabBarIcon: SeasonIcon }} />
    </Tabs>
  );
}
