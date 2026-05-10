import { useMemo, useRef } from "react";
import {
  Vector3, CatmullRomCurve3, TubeGeometry,
  CylinderGeometry, Matrix4, Quaternion,
  Color, MeshStandardMaterial, InstancedMesh
} from "three";
import { Text } from "@react-three/drei";
import { ChromosomeGeometry } from "@/lib/bdna";

interface Props {
  chr: ChromosomeGeometry;
  colourMode: "gc" | "base" | "chain";
  chainIndex: number;
  visible: boolean;
}

// Backbone strand colors — matches classic DNA diagram
const STRAND1_COLOR = new Color("#1188ff"); // blue
const STRAND2_COLOR = new Color("#ff3322"); // red/orange

// Base-pair rung colors matching the reference image
const BASE_RUNG_COLORS: Record<string, Color> = {
  A: new Color("#f5cc00"), // yellow
  T: new Color("#22c040"), // green
  C: new Color("#22ccee"), // cyan
  G: new Color("#ee2277"), // pink/magenta
  N: new Color("#888899"), // grey
};

// Chain colours used in "Cromossomo" mode for the backbone
const CHAIN_PAIRS: [Color, Color][] = [
  [new Color("#1188ff"), new Color("#ff3322")],
  [new Color("#00cc88"), new Color("#ff8800")],
  [new Color("#9933ff"), new Color("#ff6633")],
  [new Color("#00aaff"), new Color("#ff44aa")],
  [new Color("#44ddaa"), new Color("#ffbb00")],
];

const TUBE_RADIUS   = 4.5;    // backbone tube radius (Å)
const RUNG_RADIUS   = 2.2;    // base-pair rung radius
const RUNG_SEGMENTS = 8;
const TUBE_SEGMENTS = 8;
const RUNG_EVERY    = 1;      // draw a rung at every node

// Build an InstancedMesh for one base type
function buildInstancedRungs(
  positions: { p1: Vector3; p2: Vector3 }[],
  color: Color,
): InstancedMesh | null {
  if (!positions.length) return null;
  const geo = new CylinderGeometry(RUNG_RADIUS, RUNG_RADIUS, 1, RUNG_SEGMENTS, 1);
  const mat = new MeshStandardMaterial({
    color,
    roughness: 0.30,
    metalness: 0.08,
  });
  const mesh = new InstancedMesh(geo, mat, positions.length);
  mesh.castShadow = false;

  const up    = new Vector3(0, 1, 0);
  const quat  = new Quaternion();
  const scale = new Vector3();
  const mtx   = new Matrix4();

  positions.forEach(({ p1, p2 }, i) => {
    const mid = new Vector3().addVectors(p1, p2).multiplyScalar(0.5);
    const dir = new Vector3().subVectors(p2, p1);
    const len = dir.length();
    dir.normalize();
    quat.setFromUnitVectors(up, dir);
    scale.set(1, len, 1);
    mtx.compose(mid, quat, scale);
    mesh.setMatrixAt(i, mtx);
  });
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

export function ChromosomeHelix({ chr, colourMode, chainIndex, visible }: Props) {
  const n = chr.strand1.length / 3;

  const {
    tube1Geo, tube2Geo,
    strand1Color, strand2Color,
    rungsByBase,
    topLabel, botLabel,
  } = useMemo(() => {
    // ── Pick backbone colours ──────────────────────────────────────────────
    let strand1Color: Color, strand2Color: Color;
    if (colourMode === "chain") {
      [strand1Color, strand2Color] = CHAIN_PAIRS[chainIndex % CHAIN_PAIRS.length];
    } else {
      strand1Color = STRAND1_COLOR;
      strand2Color = STRAND2_COLOR;
    }

    // ── Build backbone curves ──────────────────────────────────────────────
    const pts1: Vector3[] = [], pts2: Vector3[] = [];
    let minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < n; k++) {
      const x1 = chr.strand1[k*3], y1 = chr.strand1[k*3+1], z1 = chr.strand1[k*3+2];
      const x2 = chr.strand2[k*3], y2 = chr.strand2[k*3+1], z2 = chr.strand2[k*3+2];
      pts1.push(new Vector3(x1, y1, z1));
      pts2.push(new Vector3(x2, y2, z2));
      if (y1 < minY) minY = y1;
      if (y1 > maxY) maxY = y1;
    }

    const tubeSeg = n * 3;
    const tube1Geo = new TubeGeometry(new CatmullRomCurve3(pts1), tubeSeg, TUBE_RADIUS, TUBE_SEGMENTS, false);
    const tube2Geo = new TubeGeometry(new CatmullRomCurve3(pts2), tubeSeg, TUBE_RADIUS * 0.9, TUBE_SEGMENTS, false);

    // ── Rung data grouped by base type ─────────────────────────────────────
    const groups: Record<string, { p1: Vector3; p2: Vector3 }[]> = {
      A: [], T: [], G: [], C: [], N: [],
    };
    for (let k = 0; k < n; k += RUNG_EVERY) {
      const base = chr.domBase[k] ?? "N";
      const key  = base in groups ? base : "N";
      groups[key].push({ p1: pts1[k], p2: pts2[k] });
    }

    const cx = chr.offsetX;
    const mz = (chr.strand1[2] + chr.strand2[2]) / 2;
    const topLabel = new Vector3(cx, maxY + 18, mz);
    const botLabel = new Vector3(cx, minY - 22, mz);

    return { tube1Geo, tube2Geo, strand1Color, strand2Color, rungsByBase: groups, topLabel, botLabel };
  }, [chr, colourMode, chainIndex, n]);

  if (!visible) return null;

  const shortId = chr.id.replace("CHR_", "Chr ").replace(/_/g, " ");
  const gcPct   = (chr.gcMean * 100).toFixed(1);
  const bpLabel = `${chr.totalBp.toLocaleString()} bp  |  GC ${gcPct}%`;

  return (
    <group>
      {/* Backbone strand 1 — blue */}
      <mesh geometry={tube1Geo}>
        <meshStandardMaterial color={strand1Color} roughness={0.25} metalness={0.10} />
      </mesh>

      {/* Backbone strand 2 — red/orange */}
      <mesh geometry={tube2Geo}>
        <meshStandardMaterial color={strand2Color} roughness={0.25} metalness={0.10} />
      </mesh>

      {/* Rungs per base type */}
      {Object.entries(rungsByBase).map(([base, pairs]) => {
        const mesh = buildInstancedRungs(pairs, BASE_RUNG_COLORS[base] ?? BASE_RUNG_COLORS.N);
        if (!mesh) return null;
        return <primitive key={base} object={mesh} />;
      })}

      {/* Labels */}
      <Text position={topLabel} fontSize={14} color="#e8e8ff" anchorX="center" anchorY="bottom"
        outlineWidth={0.5} outlineColor="#000000">
        {shortId}
      </Text>
      <Text position={botLabel} fontSize={8} color="#8899cc" anchorX="center" anchorY="top"
        outlineWidth={0.3} outlineColor="#000000">
        {bpLabel}
      </Text>
    </group>
  );
}
