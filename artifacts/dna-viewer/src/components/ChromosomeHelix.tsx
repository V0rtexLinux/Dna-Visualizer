import { useMemo } from "react";
import { Vector3, Color } from "three";
import { Line, Text, Sphere } from "@react-three/drei";
import { ChromosomeGeometry, gcColor, BASE_COLORS } from "@/lib/bdna";

interface Props {
  chr: ChromosomeGeometry;
  colourMode: "gc" | "base" | "chain";
  chainIndex: number;
  visible: boolean;
}

const CHAIN_COLOURS: [number, number, number][] = [
  [0.22, 0.60, 1.00],
  [0.15, 0.85, 0.55],
  [1.00, 0.45, 0.20],
  [0.85, 0.25, 0.75],
  [0.95, 0.85, 0.20],
];

const RUNG_EVERY = 4;

export function ChromosomeHelix({ chr, colourMode, chainIndex, visible }: Props) {
  const n = chr.strand1.length / 3;

  const { s1pts, s2pts, s1colors, s2colors, rungPairs, topLabel, botLabel } = useMemo(() => {
    const s1pts: [number, number, number][] = [];
    const s2pts: [number, number, number][] = [];
    const s1colors: Color[] = [];
    const s2colors: Color[] = [];

    function nodeColor(i: number): [number, number, number] {
      if (colourMode === "gc") return gcColor(chr.gcValues[i] ?? 0.5);
      if (colourMode === "base") {
        const b = chr.domBase[i] ?? "N";
        return BASE_COLORS[b] ?? BASE_COLORS["N"];
      }
      return CHAIN_COLOURS[chainIndex % CHAIN_COLOURS.length];
    }

    for (let k = 0; k < n; k++) {
      s1pts.push([chr.strand1[k * 3], chr.strand1[k * 3 + 1], chr.strand1[k * 3 + 2]]);
      s2pts.push([chr.strand2[k * 3], chr.strand2[k * 3 + 1], chr.strand2[k * 3 + 2]]);
      const c1 = nodeColor(k);
      const c2 = nodeColor(k).map((v) => v * 0.70) as [number, number, number];
      s1colors.push(new Color(...c1));
      s2colors.push(new Color(...c2));
    }

    const rungPairs: [[number, number, number], [number, number, number]][] = [];
    for (let k = 0; k < n; k += RUNG_EVERY) {
      rungPairs.push([s1pts[k], s2pts[k]]);
    }

    // bounding box for labels
    let minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < n; k++) {
      const y = chr.strand1[k * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const cx = chr.offsetX;
    const mz = (chr.strand1[2] + chr.strand2[2]) / 2;

    const topLabel = new Vector3(cx, maxY + 18, mz);
    const botLabel = new Vector3(cx, minY - 22, mz);

    return { s1pts, s2pts, s1colors, s2colors, rungPairs, topLabel, botLabel };
  }, [chr, colourMode, chainIndex, n]);

  if (!visible) return null;

  const shortId = chr.id.replace("CHR_", "Chr ").replace(/_/g, " ");
  const gcPct = (chr.gcMean * 100).toFixed(1);
  const bpLabel = `${chr.totalBp.toLocaleString()} bp  |  GC ${gcPct}%`;

  return (
    <group>
      {/* Strand 1 */}
      {s1pts.length >= 2 && (
        <Line points={s1pts} vertexColors={s1colors} lineWidth={3} />
      )}
      {/* Strand 2 */}
      {s2pts.length >= 2 && (
        <Line points={s2pts} vertexColors={s2colors} lineWidth={2.2} />
      )}
      {/* Base-pair rungs */}
      {rungPairs.map(([p1, p2], i) => (
        <Line
          key={i}
          points={[p1, p2]}
          color="#ccccdd"
          lineWidth={0.8}
          transparent
          opacity={0.30}
        />
      ))}

      {/* Chromosome label */}
      <Text
        position={topLabel}
        fontSize={14}
        color="#e8e8ff"
        anchorX="center"
        anchorY="bottom"
        font={undefined}
        outlineWidth={0.5}
        outlineColor="#000000"
      >
        {shortId}
      </Text>

      {/* bp + GC label */}
      <Text
        position={botLabel}
        fontSize={8}
        color="#8899cc"
        anchorX="center"
        anchorY="top"
        outlineWidth={0.3}
        outlineColor="#000000"
      >
        {bpLabel}
      </Text>
    </group>
  );
}
