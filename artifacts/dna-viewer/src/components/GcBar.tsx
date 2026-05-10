import { useMemo } from "react";
import { Color, Vector3 } from "three";
import { Line, Text } from "@react-three/drei";
import { ChromosomeGeometry, gcColor } from "@/lib/bdna";

interface Props {
  chr: ChromosomeGeometry;
  visible: boolean;
}

const N_TICKS = 24;

export function GcBar({ chr, visible }: Props) {
  const { barPts, barColors, tickData, barX, labelPos } = useMemo(() => {
    const n = chr.strand1.length / 3;
    let minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < n; k++) {
      const y = chr.strand1[k * 3 + 1];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    const barX = chr.offsetX + 20;
    const mz = chr.strand1[2];

    const barPts: [number, number, number][] = [];
    const barColors: Color[] = [];
    for (let ti = 0; ti <= N_TICKS; ti++) {
      const gcFrac = ti / N_TICKS;
      const yPos = minY + (maxY - minY) * ti / N_TICKS;
      barPts.push([barX, yPos, mz]);
      barColors.push(new Color(...gcColor(gcFrac)));
    }

    const tickData = [
      { pct: 0,   label: "0%",   y: minY },
      { pct: 0.5, label: "50%",  y: minY + (maxY - minY) * 0.5 },
      { pct: 1,   label: "100%", y: maxY },
    ].map((t) => ({ ...t, pos: new Vector3(barX + 12, t.y, mz) }));

    const labelPos = new Vector3(barX, maxY + 18, mz);

    return { barPts, barColors, tickData, barX, labelPos };
  }, [chr]);

  if (!visible) return null;

  return (
    <group>
      <Line points={barPts} vertexColors={barColors} lineWidth={6} />
      <Text position={labelPos} fontSize={7} color="#8899cc" anchorX="center">
        GC%
      </Text>
      {tickData.map((t) => (
        <Text
          key={t.pct}
          position={t.pos}
          fontSize={6}
          color="#6677aa"
          anchorX="left"
          anchorY="middle"
        >
          {t.label}
        </Text>
      ))}
    </group>
  );
}
