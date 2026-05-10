import { useMemo, useCallback } from "react";
import {
  Vector3, CatmullRomCurve3, TubeGeometry,
  CylinderGeometry, Matrix4, Quaternion,
  Color, MeshStandardMaterial, InstancedMesh,
  MeshBasicMaterial, SphereGeometry
} from "three";
import { Text } from "@react-three/drei";
import { ThreeEvent } from "@react-three/fiber";
import { ChromosomeGeometry } from "@/lib/bdna";
import { HoverRegion } from "./HoverTooltip";

interface Props {
  chr: ChromosomeGeometry;
  colourMode: "gc" | "base" | "chain";
  chainIndex: number;
  visible: boolean;
  onHover: (info: HoverRegion | null) => void;
}

const STRAND1_COLOR = new Color("#1188ff");
const STRAND2_COLOR = new Color("#ff3322");

const BASE_RUNG_COLORS: Record<string, Color> = {
  A: new Color("#f5cc00"),
  T: new Color("#22c040"),
  C: new Color("#22ccee"),
  G: new Color("#ee2277"),
  N: new Color("#888899"),
};

const CHAIN_PAIRS: [Color, Color][] = [
  [new Color("#1188ff"), new Color("#ff3322")],
  [new Color("#00cc88"), new Color("#ff8800")],
  [new Color("#9933ff"), new Color("#ff6633")],
  [new Color("#00aaff"), new Color("#ff44aa")],
  [new Color("#44ddaa"), new Color("#ffbb00")],
];

const TUBE_RADIUS   = 4.5;
const RUNG_RADIUS   = 2.2;
const RUNG_SEGMENTS = 8;
const TUBE_SEGMENTS = 8;
const HITBOX_EVERY  = 3;   // place a hover hitbox every N nodes

// Reused geometry/material for hitboxes (shared across nodes)
const hitboxGeo = new SphereGeometry(18, 6, 6);
const hitboxMat = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

function buildInstancedRungs(
  positions: { p1: Vector3; p2: Vector3 }[],
  color: Color,
): InstancedMesh | null {
  if (!positions.length) return null;
  const geo = new CylinderGeometry(RUNG_RADIUS, RUNG_RADIUS, 1, RUNG_SEGMENTS, 1);
  const mat = new MeshStandardMaterial({ color, roughness: 0.30, metalness: 0.08 });
  const mesh = new InstancedMesh(geo, mat, positions.length);
  const up = new Vector3(0, 1, 0);
  const quat = new Quaternion();
  const scale = new Vector3();
  const mtx = new Matrix4();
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

export function ChromosomeHelix({ chr, colourMode, chainIndex, visible, onHover }: Props) {
  const n = chr.strand1.length / 3;

  const { tube1Geo, tube2Geo, strand1Color, strand2Color, rungsByBase, topLabel, botLabel, hitboxNodes } =
    useMemo(() => {
      let strand1Color: Color, strand2Color: Color;
      if (colourMode === "chain") {
        [strand1Color, strand2Color] = CHAIN_PAIRS[chainIndex % CHAIN_PAIRS.length];
      } else {
        strand1Color = STRAND1_COLOR;
        strand2Color = STRAND2_COLOR;
      }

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

      const groups: Record<string, { p1: Vector3; p2: Vector3 }[]> = { A: [], T: [], G: [], C: [], N: [] };
      for (let k = 0; k < n; k++) {
        const base = chr.domBase[k] ?? "N";
        const key = base in groups ? base : "N";
        groups[key].push({ p1: pts1[k], p2: pts2[k] });
      }

      // Hitbox nodes: midpoint between strands, one every HITBOX_EVERY nodes
      const hitboxNodes: { pos: Vector3; nodeIndex: number }[] = [];
      for (let k = 0; k < n; k += HITBOX_EVERY) {
        const mid = new Vector3().addVectors(pts1[k], pts2[k]).multiplyScalar(0.5);
        hitboxNodes.push({ pos: mid, nodeIndex: k });
      }

      const cx = chr.offsetX;
      const mz = (chr.strand1[2] + chr.strand2[2]) / 2;
      const topLabel = new Vector3(cx, maxY + 18, mz);
      const botLabel = new Vector3(cx, minY - 22, mz);

      return { tube1Geo, tube2Geo, strand1Color, strand2Color, rungsByBase: groups, topLabel, botLabel, hitboxNodes };
    }, [chr, colourMode, chainIndex, n]);

  const bpPerNode = chr.totalBp / Math.max(n, 1);

  const handlePointerOver = useCallback(
    (nodeIndex: number, e: ThreeEvent<PointerEvent>) => {
      if (typeof onHover !== "function") return;
      e.stopPropagation();
      const bpStart = Math.round(nodeIndex * bpPerNode);
      const bpEnd = Math.round(Math.min((nodeIndex + HITBOX_EVERY) * bpPerNode, chr.totalBp));
      onHover({
        chrId:      chr.id,
        nodeIndex,
        totalNodes: n,
        bpStart,
        bpEnd,
        gcContent:  chr.gcValues[nodeIndex] ?? chr.gcMean,
        domBase:    chr.domBase[nodeIndex] ?? "N",
        totalBp:    chr.totalBp,
        screenX:    e.nativeEvent.clientX,
        screenY:    e.nativeEvent.clientY,
      });
    },
    [chr, n, bpPerNode, onHover],
  );

  const handlePointerMove = useCallback(
    (nodeIndex: number, e: ThreeEvent<PointerEvent>) => {
      if (typeof onHover !== "function") return;
      e.stopPropagation();
      const bpStart = Math.round(nodeIndex * bpPerNode);
      const bpEnd = Math.round(Math.min((nodeIndex + HITBOX_EVERY) * bpPerNode, chr.totalBp));
      onHover({
        chrId:      chr.id,
        nodeIndex,
        totalNodes: n,
        bpStart,
        bpEnd,
        gcContent:  chr.gcValues[nodeIndex] ?? chr.gcMean,
        domBase:    chr.domBase[nodeIndex] ?? "N",
        totalBp:    chr.totalBp,
        screenX:    e.nativeEvent.clientX,
        screenY:    e.nativeEvent.clientY,
      });
    },
    [chr, n, bpPerNode, onHover],
  );

  if (!visible) return null;

  const shortId = chr.id.replace("CHR_", "Chr ").replace(/_/g, " ");
  const gcPct = (chr.gcMean * 100).toFixed(1);
  const bpLabel = `${chr.totalBp.toLocaleString()} bp  |  GC ${gcPct}%`;

  return (
    <group>
      {/* Backbone strand 1 */}
      <mesh geometry={tube1Geo}>
        <meshStandardMaterial color={strand1Color} roughness={0.25} metalness={0.10} />
      </mesh>

      {/* Backbone strand 2 */}
      <mesh geometry={tube2Geo}>
        <meshStandardMaterial color={strand2Color} roughness={0.25} metalness={0.10} />
      </mesh>

      {/* Base-pair rungs */}
      {Object.entries(rungsByBase).map(([base, pairs]) => {
        const mesh = buildInstancedRungs(pairs, BASE_RUNG_COLORS[base] ?? BASE_RUNG_COLORS.N);
        if (!mesh) return null;
        return <primitive key={base} object={mesh} />;
      })}

      {/* Invisible hover hitboxes — transparent spheres along the helix axis */}
      {hitboxNodes.map(({ pos, nodeIndex }) => (
        <mesh
          key={nodeIndex}
          position={pos}
          geometry={hitboxGeo}
          material={hitboxMat}
          onPointerOver={(e) => handlePointerOver(nodeIndex, e)}
          onPointerMove={(e) => handlePointerMove(nodeIndex, e)}
          onPointerOut={() => typeof onHover === "function" && onHover(null)}
        />
      ))}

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
