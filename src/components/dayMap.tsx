import { useMemo } from 'react';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import { GpsPoint } from '../analysis/types';
import { projector } from '../pistes/match';
import { LatLon, SkiMap } from '../pistes/types';
import { C, PISTE_ON_SNOW } from '../theme';

type RunRef = { index: number; start: number; end: number };

/**
 * Carte de la journée : pistes et remontées d'OpenStreetMap, et ton tracé GPS par-dessus.
 * Le cadrage suit ton tracé (avec une marge) ; les descentes sont numérotées.
 */
export function DayMap({
  width,
  height,
  map,
  gps,
  runs,
  selected,
  onSelect,
}: {
  width: number;
  height: number;
  map: SkiMap | null;
  gps: GpsPoint[];
  runs: RunRef[];
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  const drawn = useMemo(() => {
    const pts = gps.filter((p) => p.acc == null || p.acc <= 50);
    const lat0 = pts[0]?.lat ?? map?.center.lat ?? 45;
    const lon0 = pts[0]?.lon ?? map?.center.lon ?? 6;
    const proj = projector(lat0, lon0);
    const xy = pts.map((p) => proj([p.lat, p.lon]));
    let minX = -800;
    let maxX = 800;
    let minY = -800;
    let maxY = 800;
    if (xy.length) {
      // Boucle plutôt que Math.min(...xy) : une journée fait des dizaines de milliers de points.
      minX = minY = Infinity;
      maxX = maxY = -Infinity;
      for (const [x, y] of xy) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      minX -= 200;
      maxX += 200;
      minY -= 200;
      maxY += 200;
    }
    // Même échelle en x et en y, centré.
    const k = Math.min(width / (maxX - minX), height / (maxY - minY));
    const ox = (width - k * (maxX - minX)) / 2;
    const oy = (height - k * (maxY - minY)) / 2;
    const toScreen = ([x, y]: [number, number]): [number, number] => [ox + k * (x - minX), oy + k * (maxY - y)];
    // Visible si la boîte englobante du tracé croise le cadre (même une piste qui le traverse sans point dedans).
    const visible = (line: LatLon[]) => {
      let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
      for (const p of line) {
        const [x, y] = proj(p);
        if (x < a) a = x;
        if (x > b) b = x;
        if (y < c) c = y;
        if (y > d) d = y;
      }
      return b >= minX && a <= maxX && d >= minY && c <= maxY;
    };
    // On saute les points à moins de 1,5 px du précédent : invisible à l'œil, beaucoup moins de travail pour le SVG.
    const pathOf = (line: [number, number][]) => {
      let out = '';
      let lx = 0;
      let ly = 0;
      for (let i = 0; i < line.length; i++) {
        const [x, y] = line[i];
        const last = i === line.length - 1;
        if (i && !last && Math.abs(x - lx) < 1.5 && Math.abs(y - ly) < 1.5) continue;
        out += `${out ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
        lx = x;
        ly = y;
      }
      return out;
    };
    const geo = (line: LatLon[]) => pathOf(line.map((p) => toScreen(proj(p))));

    const pistes = (map?.pistes ?? []).filter((p) => visible(p.line)).map((p) => ({ id: p.id, d: geo(p.line), color: PISTE_ON_SNOW[p.color], area: p.area }));
    const lifts = (map?.lifts ?? [])
      .filter((l) => visible(l.line))
      .map((l) => {
        const a = toScreen(proj(l.line[0]));
        const b = toScreen(proj(l.line[l.line.length - 1]));
        return { id: l.id, a, b };
      });
    const screen = xy.map(toScreen);
    const full = pathOf(screen);
    const runPaths = runs.map((r) => {
      const line: [number, number][] = [];
      // Les points sont dans l'ordre du temps : on s'arrête dès qu'on dépasse la fin.
      for (let i = 0; i < pts.length && pts[i].t <= r.end; i++) if (pts[i].t >= r.start) line.push(screen[i]);
      return { index: r.index, d: pathOf(line), start: line[0] ?? null };
    });
    return { pistes, lifts, full, runPaths };
  }, [gps, map, runs, width, height]);

  return (
    <Svg width={width} height={height} accessibilityLabel={`Carte de ta journée : ${runs.length} descentes`}>
      <Rect width={width} height={height} fill={C.snow} />
      <G>
        {drawn.pistes.map((p) =>
          p.area ? (
            <Path key={p.id} d={p.d} fill={p.color} fillOpacity={0.12} stroke={p.color} strokeOpacity={0.4} strokeWidth={1} />
          ) : (
            <Path key={p.id} d={p.d} fill="none" stroke={p.color} strokeWidth={2.5} strokeLinecap="round" strokeOpacity={0.75} />
          ),
        )}
        {drawn.lifts.map((l) => (
          <G key={l.id}>
            <Line x1={l.a[0]} y1={l.a[1]} x2={l.b[0]} y2={l.b[1]} stroke="#1F2937" strokeWidth={1.5} />
            <Circle cx={l.a[0]} cy={l.a[1]} r={3} fill="#1F2937" />
            <Circle cx={l.b[0]} cy={l.b[1]} r={3} fill="#1F2937" />
          </G>
        ))}
      </G>
      {drawn.full ? <Path d={drawn.full} fill="none" stroke="#475569" strokeWidth={1.5} strokeDasharray="2 4" strokeOpacity={0.6} /> : null}
      {drawn.runPaths.map((r) =>
        r.index === selected ? null : <Path key={`r${r.index}`} d={r.d} fill="none" stroke={C.traceCarved} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" strokeOpacity={0.85} />,
      )}
      {drawn.runPaths
        .filter((r) => r.index === selected)
        .map((r) => (
          <G key="sel">
            <Path d={r.d} fill="none" stroke="#FFFFFF" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
            <Path d={r.d} fill="none" stroke={C.traceSkid} strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
          </G>
        ))}
      {drawn.runPaths.map((r) =>
        r.start ? (
          <G key={`m${r.index}`} onPress={() => onSelect(r.index)}>
            <Circle cx={r.start[0]} cy={r.start[1]} r={16} fill="transparent" />
            <Circle cx={r.start[0]} cy={r.start[1]} r={11} fill={r.index === selected ? '#FF9F43' : C.traceCarved} stroke="#FFFFFF" strokeWidth={2.5} />
            <SvgText x={r.start[0]} y={r.start[1] + 4.5} textAnchor="middle" fontSize={12} fontWeight="700" fill="#FFFFFF">
              {String(r.index + 1)}
            </SvgText>
          </G>
        ) : null,
      )}
    </Svg>
  );
}
