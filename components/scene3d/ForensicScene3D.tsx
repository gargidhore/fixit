'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, Line, OrbitControls, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { ForensicCase, ForensicNode } from '@/data/sampleCases';

/* -------------------------------------------------------------------------- */
/*  Public types                                                              */
/* -------------------------------------------------------------------------- */

export type CameraPreset = 'overview' | 'top' | 'side' | 'faults';

export interface ForensicScene3DProps {
  caseData: ForensicCase;
  /** Node the user clicked / is inspecting. Camera glides to it. */
  selectedNodeId?: string | null;
  /** Node the AI tutor is talking about. Camera glides to it. */
  tutorTargetId?: string | null;
  /** Guided camera preset. Bump `presetNonce` to replay the same preset. */
  cameraPreset?: CameraPreset | null;
  presetNonce?: number;
  onNodeSelect?: (nodeId: string) => void;
  onBackgroundClick?: () => void;
  /** Defaults to "fixed inset-0" (full screen). */
  className?: string;
}

/* -------------------------------------------------------------------------- */
/*  Constants & helpers                                                       */
/* -------------------------------------------------------------------------- */

const BG_COLOR = '#04060d';
const HEALTHY_COLOR = '#10f5a0';
const BROKEN_COLOR = '#ff2d3f';
const SPARK_COLOR = '#ff7a4d';
const TUTOR_COLOR = '#38e8ff';
const NODE_RADIUS = 0.55;

const OVERVIEW_POSITION: [number, number, number] = [0, 2.5, 15];

const noRaycast = () => null;

/** Stable pseudo-random number in [0, 1) from a string. */
function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 1000) / 1000;
}

interface CameraGoal {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

function goalForNode(node: ForensicNode): CameraGoal {
  const target = new THREE.Vector3(...node.position);
  const outward = target.clone();
  outward.y = 0;
  if (outward.lengthSq() < 0.01) outward.set(0, 0, 1);
  outward.normalize();
  const position = target
    .clone()
    .addScaledVector(outward, 3.6)
    .add(new THREE.Vector3(0, 1.1, 0));
  return { position, target };
}

function goalForPreset(preset: CameraPreset, nodes: ForensicNode[]): CameraGoal {
  switch (preset) {
    case 'top':
      return { position: new THREE.Vector3(0, 17, 0.01), target: new THREE.Vector3(0, 0, 0) };
    case 'side':
      return { position: new THREE.Vector3(15, 1.5, 0), target: new THREE.Vector3(0, 0, 0) };
    case 'faults': {
      const broken = nodes.filter((n) => n.isBroken);
      if (broken.length === 0) break;
      const centroid = new THREE.Vector3();
      broken.forEach((n) => centroid.add(new THREE.Vector3(...n.position)));
      centroid.divideScalar(broken.length);
      return {
        position: centroid.clone().add(new THREE.Vector3(0, 1.6, 8)),
        target: centroid,
      };
    }
    default:
      break;
  }
  return {
    position: new THREE.Vector3(...OVERVIEW_POSITION),
    target: new THREE.Vector3(0, 0, 0),
  };
}

/* -------------------------------------------------------------------------- */
/*  Camera rig                                                                */
/* -------------------------------------------------------------------------- */

interface CameraRigProps {
  caseId: string;
  nodes: ForensicNode[];
  selectedNodeId: string | null;
  tutorTargetId: string | null;
  cameraPreset: CameraPreset | null;
  presetNonce: number;
  interruptRef: MutableRefObject<boolean>;
}

interface OrbitLike {
  target: THREE.Vector3;
  update: () => void;
}

function CameraRig({
  caseId,
  nodes,
  selectedNodeId,
  tutorTargetId,
  cameraPreset,
  presetNonce,
  interruptRef,
}: CameraRigProps) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as unknown as OrbitLike | null;

  const goalRef = useRef<CameraGoal | null>(null);
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const setGoal = (goal: CameraGoal | null) => {
    interruptRef.current = false;
    goalRef.current = goal;
  };

  // New case: glide back to the overview.
  useEffect(() => {
    setGoal(goalForPreset('overview', nodesRef.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  // Clicked node.
  useEffect(() => {
    if (!selectedNodeId) return;
    const node = nodesRef.current.find((n) => n.id === selectedNodeId);
    if (node) setGoal(goalForNode(node));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNodeId]);

  // AI tutor target node.
  useEffect(() => {
    if (!tutorTargetId) return;
    const node = nodesRef.current.find((n) => n.id === tutorTargetId);
    if (node) setGoal(goalForNode(node));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tutorTargetId]);

  // Guided preset.
  useEffect(() => {
    if (!cameraPreset) return;
    setGoal(goalForPreset(cameraPreset, nodesRef.current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraPreset, presetNonce]);

  useFrame((_, delta) => {
    const goal = goalRef.current;
    if (!goal) return;

    // The user grabbed the controls: stop fighting them.
    if (interruptRef.current) {
      interruptRef.current = false;
      goalRef.current = null;
      return;
    }

    const k = 1 - Math.exp(-Math.min(delta, 0.05) * 3.2); // frame-rate independent smoothing
    camera.position.lerp(goal.position, k);

    if (controls) {
      controls.target.lerp(goal.target, k);
      controls.update();
    } else {
      camera.lookAt(goal.target);
    }

    const posDone = camera.position.distanceTo(goal.position) < 0.03;
    const targetDone = controls ? controls.target.distanceTo(goal.target) < 0.03 : true;
    if (posDone && targetDone) goalRef.current = null;
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/*  Spark particles (broken nodes)                                            */
/* -------------------------------------------------------------------------- */

function Sparks({ count = 28, radius = NODE_RADIUS }: { count?: number; radius?: number }) {
  const data = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const life = new Float32Array(count);
    const speed = new Float32Array(count);

    const spawn = (i: number) => {
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5,
      );
      if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0);
      dir.normalize();
      const v = 0.7 + Math.random() * 1.3;
      positions[i * 3] = dir.x * radius;
      positions[i * 3 + 1] = dir.y * radius;
      positions[i * 3 + 2] = dir.z * radius;
      velocities[i * 3] = dir.x * v;
      velocities[i * 3 + 1] = dir.y * v + 0.25; // slight upward drift
      velocities[i * 3 + 2] = dir.z * v;
    };

    for (let i = 0; i < count; i += 1) {
      spawn(i);
      life[i] = Math.random();
      speed[i] = 0.8 + Math.random() * 0.9;
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return { geometry, positions, velocities, life, speed, spawn };
  }, [count, radius]);

  useEffect(() => () => data.geometry.dispose(), [data]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const { positions, velocities, life, speed, spawn, geometry } = data;
    for (let i = 0; i < count; i += 1) {
      life[i] += dt * speed[i];
      if (life[i] >= 1) {
        life[i] = 0;
        spawn(i);
      } else {
        positions[i * 3] += velocities[i * 3] * dt;
        positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
        positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
      }
    }
    (geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  });

  return (
    <points geometry={data.geometry} frustumCulled={false} raycast={noRaycast}>
      <pointsMaterial
        color={SPARK_COLOR}
        size={0.09}
        sizeAttenuation
        transparent
        opacity={0.95}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}

/* -------------------------------------------------------------------------- */
/*  Glowing node                                                              */
/* -------------------------------------------------------------------------- */

interface GlowNodeProps {
  node: ForensicNode;
  isSelected: boolean;
  isTutorTarget: boolean;
  onSelect?: (nodeId: string) => void;
}

function GlowNode({ node, isSelected, isTutorTarget, onSelect }: GlowNodeProps) {
  const broken = node.isBroken;
  const color = broken ? BROKEN_COLOR : HEALTHY_COLOR;

  const base = useMemo(() => new THREE.Vector3(...node.position), [node.position]);
  const phase = useMemo(() => hashString(node.id) * Math.PI * 2, [node.id]);

  const groupRef = useRef<THREE.Group>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const spinA = useRef<THREE.Group>(null);
  const spinB = useRef<THREE.Group>(null);
  const spinC = useRef<THREE.Group>(null);
  const markerRef = useRef<THREE.Mesh>(null);

  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    document.body.style.cursor = hovered ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hovered]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime + phase;
    const hoverScale = hovered ? 1.08 : 1;
    const group = groupRef.current;
    const core = coreRef.current;
    const halo = haloRef.current;
    if (!group || !core || !halo) return;

    const coreMat = core.material as THREE.MeshStandardMaterial;
    const haloMat = halo.material as THREE.MeshBasicMaterial;

    if (broken) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 7);
      const flickerA = Math.sin(t * 53) * Math.sin(t * 31);
      group.position.set(
        base.x + flickerA * 0.035,
        base.y + Math.sin(t * 61) * 0.03,
        base.z + Math.cos(t * 47) * 0.035,
      );
      coreMat.emissiveIntensity = 1.0 + pulse * 2.2;
      core.scale.setScalar((1 + pulse * 0.08) * hoverScale);
      halo.scale.setScalar(1.55 + pulse * 0.45);
      haloMat.opacity = 0.1 + pulse * 0.2;
    } else {
      const breathe = Math.sin(t * 1.6);
      group.position.set(base.x, base.y + Math.sin(t * 0.9) * 0.08, base.z);
      coreMat.emissiveIntensity = 1.1 + breathe * 0.25;
      core.scale.setScalar(hoverScale);
      halo.scale.setScalar(1.6 + breathe * 0.06);
      haloMat.opacity = 0.14;
    }

    if (spinA.current) spinA.current.rotation.z = t * 0.7;
    if (spinB.current) spinB.current.rotation.z = -t * 0.5;
    if (spinC.current) spinC.current.rotation.z = t * 0.35;
    if (markerRef.current) markerRef.current.rotation.z = t * 1.2;
  });

  const markerColor = isTutorTarget ? TUTOR_COLOR : '#ffffff';

  return (
    <group ref={groupRef} position={node.position}>
      {/* Core sphere (the only thing that receives pointer events) */}
      <mesh
        ref={coreRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.(node.id);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[NODE_RADIUS, 40, 40]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={1.4}
          roughness={0.25}
          metalness={0.25}
        />
      </mesh>

      {/* Additive halo for the "glow" */}
      <mesh ref={haloRef} raycast={noRaycast}>
        <sphereGeometry args={[NODE_RADIUS, 24, 24]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.15}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>

      {/* Smooth orbital rings (healthy only) */}
      {!broken && (
        <>
          <group rotation={[Math.PI / 2.3, 0.2, 0]}>
            <group ref={spinA}>
              <mesh raycast={noRaycast}>
                <torusGeometry args={[0.95, 0.012, 8, 96]} />
                <meshBasicMaterial color={color} transparent opacity={0.8} toneMapped={false} />
              </mesh>
              <mesh position={[0.95, 0, 0]} raycast={noRaycast}>
                <sphereGeometry args={[0.06, 12, 12]} />
                <meshBasicMaterial color="#c9ffe9" toneMapped={false} />
              </mesh>
            </group>
          </group>
          <group rotation={[Math.PI / 3.1, 1.1, 0.4]}>
            <group ref={spinB}>
              <mesh raycast={noRaycast}>
                <torusGeometry args={[1.2, 0.01, 8, 96]} />
                <meshBasicMaterial color={color} transparent opacity={0.55} toneMapped={false} />
              </mesh>
              <mesh position={[1.2, 0, 0]} raycast={noRaycast}>
                <sphereGeometry args={[0.05, 12, 12]} />
                <meshBasicMaterial color="#c9ffe9" toneMapped={false} />
              </mesh>
            </group>
          </group>
          <group rotation={[0.3, -0.8, 1.2]}>
            <group ref={spinC}>
              <mesh raycast={noRaycast}>
                <torusGeometry args={[1.45, 0.008, 8, 96]} />
                <meshBasicMaterial color={color} transparent opacity={0.35} toneMapped={false} />
              </mesh>
            </group>
          </group>
        </>
      )}

      {/* Red sparks (broken only) */}
      {broken && <Sparks radius={NODE_RADIUS * 0.9} />}

      {/* Selection / tutor marker */}
      {(isSelected || isTutorTarget) && (
        <mesh ref={markerRef} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast}>
          <torusGeometry args={[1.12, 0.02, 8, 64]} />
          <meshBasicMaterial color={markerColor} toneMapped={false} />
        </mesh>
      )}

      {/* Label */}
      <Html center position={[0, -1.05, 0]} distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div
          className={[
            'select-none whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium backdrop-blur-sm transition-colors',
            broken
              ? 'border-red-500/60 bg-red-950/60 text-red-200'
              : 'border-emerald-400/50 bg-emerald-950/50 text-emerald-100',
            isSelected || isTutorTarget || hovered ? 'ring-1 ring-white/70' : '',
          ].join(' ')}
        >
          {node.label}
        </div>
      </Html>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Links & energy packets                                                    */
/* -------------------------------------------------------------------------- */

interface EnergyPacketProps {
  from: THREE.Vector3;
  to: THREE.Vector3;
  offset: number;
  speed: number;
  faulty: boolean;
  color: string;
}

function EnergyPacket({ from, to, offset, speed, faulty, color }: EnergyPacketProps) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    const g = groupRef.current;
    if (!g) return;
    const time = clock.elapsedTime;
    const p = (time * speed + offset) % 1;

    if (!faulty) {
      g.visible = true;
      g.position.lerpVectors(from, to, p);
      const edge = Math.min(p, 1 - p) * 6;
      g.scale.setScalar(Math.min(1, 0.35 + edge));
      return;
    }

    // Faulty link: the packet stutters and is dropped partway ("packet loss").
    if (p > 0.6) {
      g.visible = false;
      return;
    }
    g.visible = true;
    g.position.lerpVectors(from, to, (p / 0.6) * 0.55);
    g.position.x += Math.sin(time * 40 + offset * 10) * 0.03;
    g.position.y += Math.cos(time * 37 + offset * 10) * 0.03;
    const fade = p > 0.45 ? (0.6 - p) / 0.15 : 1;
    const flicker = 0.8 + 0.4 * Math.abs(Math.sin(time * 25 + offset * 7));
    g.scale.setScalar(Math.max(0.01, fade) * flicker);
  });

  return (
    <group ref={groupRef} position={from}>
      <mesh raycast={noRaycast}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </mesh>
      <mesh raycast={noRaycast}>
        <sphereGeometry args={[0.2, 12, 12]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.4}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

interface EnergyLinkProps {
  source: ForensicNode;
  target: ForensicNode;
  index: number;
}

function EnergyLink({ source, target, index }: EnergyLinkProps) {
  const from = useMemo(() => new THREE.Vector3(...source.position), [source.position]);
  const to = useMemo(() => new THREE.Vector3(...target.position), [target.position]);
  const points = useMemo(() => [from, to], [from, to]);

  const faulty = source.isBroken || target.isBroken;
  const color = faulty ? BROKEN_COLOR : '#35e6c0';
  const seed = hashString(`${source.id}>${target.id}`);

  const packets = useMemo(
    () =>
      [0, 1, 2].map((i) => ({
        offset: (i / 3 + seed) % 1,
        speed: 0.16 + ((index % 3) * 0.03) + i * 0.01,
      })),
    [index, seed],
  );

  return (
    <group>
      {/* Wide soft underlay + crisp core = luminous line */}
      <Line points={points} color={color} lineWidth={5} transparent opacity={0.1} />
      {faulty ? (
        <Line points={points} color={color} lineWidth={1.4} transparent opacity={0.8} dashed dashSize={0.28} gapSize={0.2} />
      ) : (
        <Line points={points} color={color} lineWidth={1.4} transparent opacity={0.7} />
      )}
      {packets.map((p, i) => (
        <EnergyPacket
          key={i}
          from={from}
          to={to}
          offset={p.offset}
          speed={p.speed}
          faulty={faulty}
          color={color}
        />
      ))}
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/*  Scene root                                                                */
/* -------------------------------------------------------------------------- */

export function ForensicScene3D({
  caseData,
  selectedNodeId = null,
  tutorTargetId = null,
  cameraPreset = null,
  presetNonce = 0,
  onNodeSelect,
  onBackgroundClick,
  className = 'fixed inset-0',
}: ForensicScene3DProps) {
  const interruptRef = useRef(false);

  const nodeMap = useMemo(
    () => new Map(caseData.nodes.map((n) => [n.id, n] as const)),
    [caseData.nodes],
  );

  return (
    <div className={className}>
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: OVERVIEW_POSITION, fov: 50, near: 0.1, far: 200 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        onPointerMissed={() => onBackgroundClick?.()}
      >
        <color attach="background" args={[BG_COLOR]} />
        <fog attach="fog" args={[BG_COLOR, 22, 60]} />

        <ambientLight intensity={0.35} />
        <pointLight position={[8, 10, 8]} intensity={40} color="#9bb8ff" />
        <pointLight position={[-8, -6, -6]} intensity={25} color="#ff6a8a" />

        <Stars radius={80} depth={40} count={3000} factor={3} saturation={0} fade speed={0.6} />

        {caseData.links.map((link, i) => {
          const source = nodeMap.get(link.source);
          const target = nodeMap.get(link.target);
          if (!source || !target) return null;
          return (
            <EnergyLink
              key={`${link.source}-${link.target}`}
              source={source}
              target={target}
              index={i}
            />
          );
        })}

        {caseData.nodes.map((node) => (
          <GlowNode
            key={node.id}
            node={node}
            isSelected={node.id === selectedNodeId}
            isTutorTarget={node.id === tutorTargetId}
            onSelect={onNodeSelect}
          />
        ))}

        <OrbitControls
          makeDefault
          enableDamping
          dampingFactor={0.08}
          minDistance={2}
          maxDistance={32}
          onStart={() => {
            interruptRef.current = true;
          }}
        />

        <CameraRig
          caseId={caseData.id}
          nodes={caseData.nodes}
          selectedNodeId={selectedNodeId}
          tutorTargetId={tutorTargetId}
          cameraPreset={cameraPreset}
          presetNonce={presetNonce}
          interruptRef={interruptRef}
        />
      </Canvas>
    </div>
  );
}

export default ForensicScene3D;
