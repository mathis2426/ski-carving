import type { ReactElement } from 'react';
import Svg, { Circle, G, Line, Path, Polygon, Polyline, Rect, Text as SvgText } from 'react-native-svg';

import { Turn } from '../analysis/types';
import { C } from '../theme';

/** Montagnes de nuit de l'écran d'accueil. */
export function HomeMountains({ width = 390, height = 470 }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 390 470" preserveAspectRatio="xMidYMax slice">
      <Rect width={390} height={470} fill={C.sky} />
      <Circle cx={290} cy={150} r={22} fill={C.snowBright} opacity={0.9} />
      <Circle cx={230} cy={60} r={1.5} fill={C.snowBright} />
      <Circle cx={340} cy={210} r={1} fill={C.snowBright} />
      <Circle cx={210} cy={110} r={1.2} fill={C.snowBright} />
      <G transform="translate(0 40)">
        <Path d="M0 300 L70 210 L120 250 L190 150 L250 230 L300 190 L390 270 L390 470 L0 470 Z" fill={C.ridgeBack} />
        <Path d="M190 150 L170 177 L182 172 L192 182 L203 170 L214 180 Z" fill={C.snowBright} />
        <Path d="M70 210 L57 227 L68 223 L76 230 L86 222 Z" fill={C.snowBright} />
        <Path d="M300 190 L288 202 L298 200 L306 207 L314 202 Z" fill={C.snowBright} />
        <Path d="M0 360 L90 280 L160 330 L240 260 L320 320 L390 290 L390 470 L0 470 Z" fill={C.ridgeFront} />
        <Path d="M240 260 L224 275 L236 272 L244 280 L256 272 Z" fill={C.snowBright} />
        <Path d="M0 470 L0 400 Q120 350 210 380 Q300 410 390 370 L390 470 Z" fill={C.snow} />
        <Path d="M244 278 C 210 310, 270 330, 230 352 S 190 380, 214 392" fill="none" stroke={C.accent} strokeWidth={3} strokeLinecap="round" strokeDasharray="1 7" />
      </G>
    </Svg>
  );
}

/** Silhouette de montagne en bas des écrans d'enregistrement. */
export function RidgeFooter({ width = 390 }: { width?: number }) {
  return (
    <Svg width={width} height={260} viewBox="0 0 390 260" preserveAspectRatio="xMidYMax slice">
      <Path d="M0 120 L80 50 L140 90 L210 20 L280 80 L330 50 L390 100 L390 260 L0 260 Z" fill={C.card} />
      <Path d="M210 20 L194 40 L206 36 L214 44 L226 36 Z" fill={C.ridgeHigh} />
    </Svg>
  );
}

/** Télésiège sur la montagne. */
export function Chairlift({ width = 390 }: { width?: number }) {
  return (
    <Svg width={width} height={300} viewBox="0 0 390 300" preserveAspectRatio="xMidYMax slice">
      <Path d="M0 230 L90 120 L150 170 L230 70 L300 150 L390 100 L390 300 L0 300 Z" fill={C.card} />
      <Path d="M230 70 L212 93 L225 89 L234 98 L247 88 Z" fill={C.ridgeHigh} />
      <Line x1={0} y1={262} x2={390} y2={140} stroke={C.label} strokeWidth={2} />
      <G transform="translate(200 199)">
        <Line x1={0} y1={0} x2={0} y2={26} stroke={C.label} strokeWidth={2} />
        <Path d="M-18 26 h30 v12 h-30 z M-18 26 v-14" fill="none" stroke={C.accent} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={-4} cy={14} r={5} fill={C.snow} />
        <Path d="M-6 38 l-10 10 M2 38 l-10 10" stroke={C.snow} strokeWidth={2.5} strokeLinecap="round" />
      </G>
    </Svg>
  );
}

/**
 * Schéma des virages vu du dessus : un arc par virage, amplitude selon l'angle de carre,
 * bleu si carvé, orange pointillé si dérapé, numéro sur les dérapés.
 */
export function PisteTrace({ turns, width, height, numbers = true, strokeWidth = 6, trees = true }: { turns: Turn[]; width: number; height: number; numbers?: boolean; strokeWidth?: number; trees?: boolean }) {
  const n = Math.max(turns.length, 1);
  const top = numbers ? 96 : 8;
  const bottom = height - (numbers ? 16 : 8);
  const per = (bottom - top) / n;
  const maxAmp = width / 2 - (trees ? 40 : 6);
  const segs: ReactElement[] = [];
  const badges: ReactElement[] = [];
  let side = 1;
  turns.forEach((turn, k) => {
    side = turn.side === 'right' ? 1 : -1;
    const amp = maxAmp * Math.min(1, 0.35 + turn.edge / 70);
    const pts: string[] = [];
    for (let i = 0; i <= 16; i++) {
      const ph = i / 16;
      const x = width / 2 + side * amp * Math.sin(Math.PI * ph);
      const y = top + (k + ph) * per;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    segs.push(
      <Polyline
        key={`t${k}`}
        points={pts.join(' ')}
        fill="none"
        stroke={turn.carved ? C.traceCarved : C.traceSkid}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={turn.carved ? undefined : '2 10'}
      />,
    );
    if (numbers && !turn.carved) {
      const x = width / 2 + side * (amp + 18);
      const y = top + (k + 0.5) * per;
      badges.push(
        <G key={`b${k}`}>
          <Circle cx={x} cy={y} r={11} fill={C.bg} />
          <SvgText x={x} y={y + 4} fontSize={11} fontWeight="600" fill={C.text} textAnchor="middle">
            {String(turn.index + 1)}
          </SvgText>
        </G>,
      );
    }
  });
  const treeEls: ReactElement[] = [];
  if (trees) {
    for (let i = 0; i < Math.floor(height / 31); i++) {
      for (const sx of [12 + ((i * 7) % 12), width - 12 - ((i * 5) % 12)]) {
        const y = 10 + i * 31;
        treeEls.push(<Path key={`tr${i}-${sx}`} d={`M${sx} ${y - 12} L${sx - 6} ${y + 5} L${sx + 6} ${y + 5} Z`} fill={C.tree} />);
      }
    }
  }
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Rect width={width} height={height} fill={C.snow} />
      {treeEls}
      {segs}
      {badges}
    </Svg>
  );
}

/** Jauge d'inclinaison en direct : chaussure et ski vus de face. */
export function EdgeGauge({ angle }: { angle: number }) {
  const a = Math.max(-60, Math.min(60, angle));
  const cx = 175;
  const cy = 200;
  const r = 150;
  const pt = (d: number, rr: number) => {
    const t = (d * Math.PI) / 180;
    return [cx + rr * Math.sin(t), cy - rr * Math.cos(t)];
  };
  const [x0, y0] = pt(0, r);
  const [x1, y1] = pt(a, r);
  const [lx, ly] = pt(-60, r);
  const [rx, ry] = pt(60, r);
  const ticks: ReactElement[] = [];
  for (let d = -60; d <= 60; d += 10) {
    const [ax, ay] = pt(d, r);
    const [bx, by] = pt(d, r - (d % 30 === 0 ? 16 : 9));
    ticks.push(<Line key={`k${d}`} x1={ax} y1={ay} x2={bx} y2={by} stroke={C.label} strokeWidth={2} />);
  }
  for (const d of [-60, -30, 30, 60]) {
    const [x, y] = pt(d, r - 32);
    ticks.push(
      <SvgText key={`l${d}`} x={x} y={y + 5} fontSize={12} fill={C.label} textAnchor="middle">
        {`${Math.abs(d)}°`}
      </SvgText>,
    );
  }
  return (
    <Svg width={350} height={230} viewBox="0 0 350 230">
      <Path d={`M${lx} ${ly} A${r} ${r} 0 0 1 ${rx} ${ry}`} fill="none" stroke={C.ridgeBack} strokeWidth={8} strokeLinecap="round" />
      {Math.abs(a) > 1 ? (
        <Path d={`M${x0} ${y0} A${r} ${r} 0 0 ${a > 0 ? 1 : 0} ${x1} ${y1}`} fill="none" stroke={C.accent} strokeWidth={8} strokeLinecap="round" />
      ) : null}
      {ticks}
      <G transform={`rotate(${a} ${cx} ${cy})`}>
        <Rect x={cx - 11} y={cy - 112} width={22} height={70} rx={11} fill={C.muted} />
        <Path d={`M${cx - 22} ${cy - 46} h40 a6 6 0 0 1 6 6 v26 h-50 v-26 a6 6 0 0 1 4 -6 z`} fill={C.snowBright} />
        <Rect x={cx - 34} y={cy - 14} width={68} height={12} rx={4} fill={C.accent} />
      </G>
    </Svg>
  );
}

/** Ski vu de face, incliné à son angle de carre moyen. */
export function SkiAngle({ angle, color }: { angle: number; color: string }) {
  const cx = 60;
  const cy = 92;
  return (
    <Svg width={120} height={110} viewBox="0 0 120 110">
      <Line x1={10} y1={93} x2={110} y2={93} stroke={C.line} strokeWidth={2} />
      <Line x1={cx} y1={cy} x2={cx} y2={cy - 80} stroke={C.line} strokeWidth={2} strokeDasharray="3 4" />
      <G transform={`rotate(${angle} ${cx} ${cy})`}>
        <Rect x={cx - 7} y={cy - 74} width={14} height={44} rx={7} fill={C.muted} />
        <Path d={`M${cx - 14} ${cy - 32} h26 a4 4 0 0 1 4 4 v18 h-34 v-18 a4 4 0 0 1 4 -4 z`} fill={C.snowBright} />
        <Rect x={cx - 24} y={cy - 10} width={48} height={8} rx={3} fill={color} />
      </G>
    </Svg>
  );
}

/** « Ta montagne » : un sommet par sortie, drapeau sur le record. */
export function MountainChart({ scores, width = 330, height = 170 }: { scores: number[]; width?: number; height?: number }) {
  if (scores.length === 0) return null;
  const lo = Math.min(...scores, 50) - 5;
  const hi = Math.max(...scores, lo + 20) + 8;
  const xs = scores.map((_, i) => (scores.length === 1 ? width / 2 : (i * width) / (scores.length - 1)));
  const ys = scores.map((s) => height - 14 - ((s - lo) / (hi - lo)) * (height - 50));
  const pts = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');
  const best = scores.indexOf(Math.max(...scores));
  const bx = xs[best];
  const by = ys[best];
  const label = (x: number, y: number, t: string, anchor: 'start' | 'middle' | 'end') => (
    <SvgText x={x} y={y} fontSize={12} fontWeight="600" fill={C.muted} textAnchor={anchor}>
      {t}
    </SvgText>
  );
  const last = scores.length - 1;
  return (
    <Svg width={width} height={height} viewBox={`-10 0 ${width + 20} ${height}`}>
      <Polygon points={`-10,${height} ${pts} ${width + 10},${height}`} fill={C.ridgeFront} />
      <Polyline points={pts} fill="none" stroke={C.snow} strokeWidth={3} strokeLinejoin="round" />
      {xs.map((x, i) => (
        <Circle key={i} cx={x} cy={ys[i]} r={3.5} fill={C.snow} />
      ))}
      <Line x1={bx} y1={by} x2={bx} y2={by - 30} stroke={C.snow} strokeWidth={2} />
      <Path d={`M${bx} ${by - 30} L${bx + 16} ${by - 25} L${bx} ${by - 20} Z`} fill={C.danger} />
      {label(bx - 8, by - 22, String(scores[best]), 'end')}
      {best !== 0 ? label(xs[0] + 4, ys[0] - 10, String(scores[0]), 'start') : null}
      {best !== last && last > 0 ? label(xs[last] - 2, ys[last] + 22, String(scores[last]), 'end') : null}
    </Svg>
  );
}

/** Chaussure de ski vue de côté, AirPod fixé sur la coque extérieure par une sangle. */
export function BootAirPod({ width = 300, height = 210 }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 300 210">
      <Path d="M0 190 Q150 165 300 190 L300 210 L0 210 Z" fill={C.ridgeBack} />
      {/* ski */}
      <Path d="M20 172 H262 Q284 172 290 158" fill="none" stroke={C.accent} strokeWidth={8} strokeLinecap="round" />
      {/* chaussure */}
      <Path d="M92 166 L92 64 Q92 40 116 40 L160 40 Q172 40 172 52 L172 96 L214 120 Q228 128 228 144 L228 166 Z" fill={C.muted} />
      <Path d="M84 166 H236" stroke={C.line} strokeWidth={8} strokeLinecap="round" />
      <Path d="M100 84 H170 M100 116 H186" stroke={C.ridgeFront} strokeWidth={5} strokeLinecap="round" />
      {/* sangle */}
      <Path d="M88 98 H176" stroke={C.ridgeHigh} strokeWidth={14} strokeLinecap="round" />
      {/* AirPod : écouteur et tige */}
      <G transform="translate(128 98) rotate(-20)">
        <Rect x={-4} y={-6} width={9} height={34} rx={4.5} fill={C.snowBright} />
        <Circle cx={0} cy={-10} r={11} fill={C.snowBright} />
        <Circle cx={-3} cy={-12} r={3} fill={C.line} />
      </G>
      {/* repères */}
      <Path d="M150 62 C 176 50, 196 54, 208 70" fill="none" stroke={C.accent} strokeWidth={2} strokeDasharray="2 5" strokeLinecap="round" />
      <Circle cx={208} cy={70} r={4} fill={C.accent} />
    </Svg>
  );
}

/** Épingle de localisation au-dessus d'une piste (autorisation « Toujours »). */
export function LocationPin({ width = 300, height = 210 }: { width?: number; height?: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 300 210">
      <Path d="M0 170 L70 100 L120 140 L190 60 L250 120 L300 90 L300 210 L0 210 Z" fill={C.ridgeFront} />
      <Path d="M190 60 L174 80 L186 76 L194 86 L206 76 Z" fill={C.snowBright} />
      <Path d="M0 210 L0 180 Q120 150 200 172 Q260 188 300 170 L300 210 Z" fill={C.snow} />
      <Path d="M186 92 C 160 120, 220 140, 170 170 S 130 196, 150 206" fill="none" stroke={C.accent} strokeWidth={3} strokeLinecap="round" strokeDasharray="1 7" />
      <G transform="translate(118 26)">
        <Path d="M32 96 C 32 96 64 62 64 36 A32 32 0 0 0 0 36 C 0 62 32 96 32 96 Z" fill={C.accent} />
        <Circle cx={32} cy={35} r={12} fill={C.bg} />
      </G>
    </Svg>
  );
}
