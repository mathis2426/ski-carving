import Svg, { Circle, Path } from 'react-native-svg';

import { Sky } from '../weather/openMeteo';
import { C } from '../theme';

const SUN = '#FFC24B';

/** Pictogramme du ciel (soleil, nuage, neige…). */
export function SkyIcon({ sky, size = 24 }: { sky: Sky; size?: number }) {
  const cloud = <Path d="M7 17h10a4 4 0 0 0 0-8 6 6 0 0 0-11.5 1.5A3.5 3.5 0 0 0 7 17z" fill={C.line} stroke={C.muted} strokeWidth={1.6} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {sky === 'sun' || sky === 'partly' ? (
        <>
          <Circle cx={sky === 'partly' ? 9 : 12} cy={sky === 'partly' ? 9 : 12} r={sky === 'partly' ? 3.5 : 4.5} fill={SUN} />
          <Path
            d={
              sky === 'partly'
                ? 'M9 2.5v1.5M2.5 9H4M4.4 4.4l1 1M13.6 4.4l-1 1'
                : 'M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4'
            }
            stroke={SUN}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </>
      ) : null}
      {sky !== 'sun' ? cloud : null}
      {sky === 'snow' ? <Path d="M8 20.5l-.8 1.5M12 20.5l-.8 1.5M16 20.5l-.8 1.5" stroke={C.snowBright} strokeWidth={2} strokeLinecap="round" /> : null}
      {sky === 'rain' ? <Path d="M8 20l-1 2M12 20l-1 2M16 20l-1 2" stroke={C.accent} strokeWidth={2} strokeLinecap="round" /> : null}
      {sky === 'storm' ? <Path d="M12 18l-2 3h3l-2 3" stroke={SUN} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /> : null}
      {sky === 'fog' ? <Path d="M5 20h14M7 22.5h10" stroke={C.muted} strokeWidth={1.6} strokeLinecap="round" /> : null}
    </Svg>
  );
}
