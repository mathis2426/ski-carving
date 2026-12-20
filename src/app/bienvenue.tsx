import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BootAirPod, LocationPin, SkiAngle } from '../components/illustrations';
import { BackButton, Label } from '../components/ui';
import { markOnboardingSeen } from '../storage/onboarding';
import { C, F } from '../theme';

type Perm = 'unknown' | 'always' | 'whenInUse' | 'denied';

/** Premier lancement : fixer l'AirPod, autoriser la localisation « Toujours », calibrer (à plat, puis penché à droite). */
export default function Bienvenue() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [perm, setPerm] = useState<Perm>('unknown');
  const illuW = Math.min(width - 40, 340);
  const illuH = illuW * 0.7;

  // Déjà autorisé (réinstallation) : on l'affiche directement.
  useEffect(() => {
    Location.getBackgroundPermissionsAsync()
      .then((bg) => bg.granted && setPerm('always'))
      .catch(() => undefined);
  }, []);

  const finish = () => {
    markOnboardingSeen();
    router.replace('/');
  };

  const askLocation = async () => {
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (!fg.granted) return setPerm('denied');
      const bg = await Location.requestBackgroundPermissionsAsync();
      setPerm(bg.granted ? 'always' : 'whenInUse');
    } catch {
      setPerm('denied');
    }
  };

  const steps = [
    {
      label: 'Étape 1 sur 3',
      title: 'Fixe ton AirPod sur la chaussure',
      illu: <BootAirPod width={illuW} height={illuH} />,
      text: [
        'Un seul écouteur suffit. Sors-le de son boîtier, puis plaque-le sur la coque extérieure de ta chaussure, au-dessus de la boucle du bas.',
        'Serre-le avec une sangle ou un scratch : il ne doit pas bouger quand tu tapes du pied. Le sens n’a pas d’importance, l’app s’adapte.',
      ],
    },
    {
      label: 'Étape 2 sur 3',
      title: 'Autorise la localisation « Toujours »',
      illu: <LocationPin width={illuW} height={illuH} />,
      text: [
        'Le GPS découpe tes descentes et mesure ta vitesse.',
        'Choisis « Toujours » : l’enregistrement continue quand ton iPhone est verrouillé dans ta poche.',
      ],
    },
    {
      label: 'Étape 3 sur 3',
      title: 'Calibre, skis à plat',
      illu: (
        <View style={{ width: illuW, height: illuH, alignItems: 'center', justifyContent: 'center' }}>
          <SkiAngle angle={0} color={C.accent} />
        </View>
      ),
      text: [
        'Au départ de chaque session : reste immobile 2 secondes, skis à plat. Une petite vibration te dit que c’est bon.',
        'Puis penche le pied vers la DROITE et tiens 1 seconde : l’app sait alors quel côté est la droite. Une deuxième vibration confirme.',
        'Si l’AirPod a bougé sur la chaussure, appuie sur « Recalibrer » et refais les deux gestes.',
      ],
    },
  ];
  const cur = steps[step];
  const last = step === steps.length - 1;

  const permText: Record<Perm, string> = {
    unknown: '',
    always: 'Localisation « Toujours » activée.',
    whenInUse: 'Localisation autorisée seulement pendant l’utilisation. Passe à « Toujours » dans Réglages › Ski Carving › Position.',
    denied: 'Localisation refusée. Active-la dans Réglages › Ski Carving › Position pour mesurer tes descentes.',
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 180 + insets.bottom, paddingHorizontal: 20, gap: 14 }}>
        <View style={st.top}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {step > 0 ? <BackButton onPress={() => setStep(step - 1)} /> : null}
            <Label>{cur.label}</Label>
          </View>
          {!last ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Passer la présentation" onPress={finish} style={st.skip}>
              <Text style={st.skipText}>Passer</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={[st.illu, { minHeight: illuH }]}>{cur.illu}</View>
        <Text style={st.h1}>{cur.title}</Text>
        {cur.text.map((t, i) => (
          <Text key={i} style={st.body}>
            {t}
          </Text>
        ))}
        {step === 1 && perm !== 'unknown' ? (
          <Text style={[st.body, { color: perm === 'always' ? C.good : C.danger }]}>{permText[perm]}</Text>
        ) : null}
      </ScrollView>

      <View style={[st.bottom, { paddingBottom: insets.bottom + 20 }]}>
        <View style={st.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {steps.map((_, i) => (
            <View key={i} style={[st.dot, i === step && st.dotOn]} />
          ))}
        </View>
        {step === 1 && perm !== 'always' ? (
          <Pressable accessibilityRole="button" onPress={askLocation} style={({ pressed }) => [st.primary, pressed && { opacity: 0.85 }]}>
            <Text style={st.primaryText}>Autoriser la localisation</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => (last ? finish() : setStep(step + 1))}
          style={({ pressed }) => [step === 1 && perm !== 'always' ? st.secondary : st.primary, pressed && { opacity: 0.85 }]}
        >
          <Text style={step === 1 && perm !== 'always' ? st.secondaryText : st.primaryText}>{last ? 'C’est parti' : step === 1 && perm === 'unknown' ? 'Plus tard' : 'Continuer'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 },
  skip: { minHeight: 44, minWidth: 44, paddingHorizontal: 12, justifyContent: 'center', alignItems: 'center' },
  skipText: { fontFamily: F.semibold, fontSize: 15, color: C.accent },
  illu: { backgroundColor: C.card, borderRadius: 24, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  h1: { fontFamily: F.display, fontSize: 28, lineHeight: 34, color: C.text, marginTop: 6 },
  body: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.textSoft },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 12, gap: 10, backgroundColor: C.bg },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginBottom: 4 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.line },
  dotOn: { width: 24, backgroundColor: C.accent },
  primary: { height: 60, borderRadius: 30, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: F.bold, fontSize: 18, color: C.bg },
  secondary: { height: 52, borderRadius: 26, backgroundColor: C.ridgeBack, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: F.semibold, fontSize: 16, color: C.text },
});
