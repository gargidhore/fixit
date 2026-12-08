'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const noRaycast = () => null;

/* -------------------------------------------------------------------------- */
/*  Shared: spark burst                                                       */
/* -------------------------------------------------------------------------- */

function SparkBurst({
  count = 24,
  radius = 0.9,
  color = '#ff7a4d',
  size = 0.06,
}: {
  count?: number;
  radius?: number;
  color?: string;
  size?: number;
}) {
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
      const v = 0.6 + Math.random() * 1.2;
      positions[i * 3] = dir.x * radius;
      positions[i * 3 + 1] = dir.y * radius;
      positions[i * 3 + 2] = dir.z * radius;
      velocities[i * 3] = dir.x * v;
      velocities[i * 3 + 1] = dir.y * v + 0.2;
      velocities[i * 3 + 2] = dir.z * v;
    };

    for (let i = 0; i < count; i += 1) {
      spawn(i);
      life[i] = Math.random();
      speed[i] = 0.9 + Math.random() * 1.0;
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
        color={color}
        size={size}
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
/*  NodeCrystal3D                                                             */
/* -------------------------------------------------------------------------- */

/** Deterministic hash of a position so duplicated vertices move identically. */
function hash3(x: number, y: number, z: number): number {
  const rx = Math.round(x * 1000) / 1000;
  const ry = Math.round(y * 1000) / 1000;
  const rz = Math.round(z * 1000) / 1000;
  const s = Math.sin(rx * 127.1 + ry * 311.7 + rz * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

function makeJaggedIcosahedron(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.fromBufferAttribute(pos, i);
    const k = 0.68 + hash3(v.x, v.y, v.z) * 0.62;
    v.normalize().multiplyScalar(k);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function CrystalScene({ isBroken }: { isBroken: boolean }) {
  const brokenGroup = useRef<THREE.Group>(null);
  const fixedGroup = useRef<THREE.Group>(null);
  const brokenMesh = useRef<THREE.Mesh>(null);
  const ringA = useRef<THREE.Mesh>(null);
  const ringB = useRef<THREE.Mesh>(null);
  const redLight = useRef<THREE.PointLight>(null);
  const greenLight = useRef<THREE.PointLight>(null);

  // 0 = broken, 1 = fixed. Starts at the correct end so there is no initial morph.
  const mix = useRef(isBroken ? 0 : 1);

  const jagged = useMemo(() => makeJaggedIcosahedron(), []);
  useEffect(() => () => jagged.dispose(), [jagged]);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    mix.current = THREE.MathUtils.damp(mix.current, isBroken ? 0 : 1, 3.5, dt);
    const m = mix.current;

    const bScale = THREE.MathUtils.clamp(1 - m * 1.25, 0, 1);
    const fRaw = THREE.MathUtils.clamp((m - 0.2) / 0.8, 0, 1);
    const fScale = fRaw * fRaw * (3 - 2 * fRaw); // smoothstep

    const bg = brokenGroup.current;
    if (bg) {
      bg.visible = bScale > 0.01;
      bg.scale.setScalar(Math.max(bScale, 0.0001));
      // Violent jitter.
      bg.position.set(
        Math.sin(t * 57) * 0.025,
        Math.sin(t * 49 + 1) * 0.025,
        Math.cos(t * 43) * 0.025,
      );
      bg.rotation.y = t * 0.9;
      bg.rotation.x = Math.sin(t * 1.3) * 0.4;
    }
    if (brokenMesh.current) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 8);
      (brokenMesh.current.material as THREE.MeshStandardMaterial).emissiveIntensity =
        0.8 + pulse * 1.8;
    }

    const fg = fixedGroup.current;
    if (fg) {
      fg.visible = fScale > 0.01;
      fg.scale.setScalar(Math.max(fScale, 0.0001));
      fg.rotation.y = t * 0.5;
      fg.rotation.x = Math.sin(t * 0.6) * 0.15;
      fg.position.y = Math.sin(t * 1.2) * 0.05;
    }
    if (ringA.current) ringA.current.rotation.z = t * 0.9;
    if (ringB.current) ringB.current.rotation.z = -t * 0.65;

    if (redLight.current) {
      redLight.current.intensity = bScale * (6 + Math.sin(t * 40) * Math.sin(t * 23) * 4);
    }
    if (greenLight.current) {
      greenLight.current.intensity = fScale * 6;
    }
  });

  return (
    <>
      <ambientLight intensity={0.4} />
      <pointLight ref={redLight} position={[2, 2, 3]} color="#ff2d3f" intensity={6} />
      <pointLight ref={greenLight} position={[-2, 1, 3]} color="#10f5a0" intensity={0} />

      {/* Broken state */}
      <group ref={brokenGroup}>
        <mesh ref={brokenMesh} geometry={jagged}>
          <meshStandardMaterial
            color="#ff2d3f"
            emissive="#ff2d3f"
            emissiveIntensity={1.4}
            roughness={0.35}
            metalness={0.4}
            flatShading
          />
        </mesh>
        <mesh geometry={jagged} scale={1.02} raycast={noRaycast}>
          <meshBasicMaterial color="#ffb199" wireframe transparent opacity={0.35} toneMapped={false} />
        </mesh>
        <SparkBurst radius={0.9} />
      </group>

      {/* Fixed state */}
      <group ref={fixedGroup}>
        <mesh>
          <torusKnotGeometry args={[0.6, 0.2, 160, 20, 2, 3]} />
          <meshStandardMaterial
            color="#10f5a0"
            emissive="#10f5a0"
            emissiveIntensity={0.9}
            roughness={0.2}
            metalness={0.55}
          />
        </mesh>
        <group rotation={[Math.PI / 2.4, 0.2, 0]}>
          <mesh ref={ringA} raycast={noRaycast}>
            <torusGeometry args={[1.15, 0.014, 8, 96]} />
            <meshBasicMaterial color="#7dffd0" transparent opacity={0.85} toneMapped={false} />
          </mesh>
        </group>
        <group rotation={[Math.PI / 3.2, 1.1, 0.4]}>
          <mesh ref={ringB} raycast={noRaycast}>
            <torusGeometry args={[1.35, 0.01, 8, 96]} />
            <meshBasicMaterial color="#10f5a0" transparent opacity={0.55} toneMapped={false} />
          </mesh>
        </group>
      </group>
    </>
  );
}

export interface NodeCrystal3DProps {
  isBroken: boolean;
  className?: string;
}

export function NodeCrystal3D({ isBroken, className = 'h-44 w-44' }: NodeCrystal3DProps) {
  return (
    <div
      className={className}
      role="img"
      aria-label={isBroken ? 'Broken node: jagged red crystal' : 'Fixed node: calm green torus knot'}
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 4.2], fov: 45 }}
        gl={{ alpha: true, antialias: true }}
      >
        <CrystalScene isBroken={isBroken} />
      </Canvas>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  TutorBot3D                                                                */
/* -------------------------------------------------------------------------- */

const IDLE_COLOR = new THREE.Color('#38e8ff');
const THINK_COLOR = new THREE.Color('#b58cff');
const WHITE = new THREE.Color('#ffffff');

function BotScene({ isThinking }: { isThinking: boolean }) {
  const root = useRef<THREE.Group>(null);
  const shell = useRef<THREE.MeshStandardMaterial>(null);
  const wire = useRef<THREE.MeshBasicMaterial>(null);
  const wireGroup = useRef<THREE.Group>(null);
  const eyeMatL = useRef<THREE.MeshBasicMaterial>(null);
  const eyeMatR = useRef<THREE.MeshBasicMaterial>(null);
  const eyes = useRef<THREE.Group>(null);
  const eyeL = useRef<THREE.Mesh>(null);
  const eyeR = useRef<THREE.Mesh>(null);
  const mouth = useRef<THREE.Mesh>(null);
  const tipMat = useRef<THREE.MeshBasicMaterial>(null);
  const tip = useRef<THREE.Mesh>(null);
  const earMat = useRef<THREE.MeshBasicMaterial>(null);
  const beamMat = useRef<THREE.MeshBasicMaterial>(null);
  const baseMat = useRef<THREE.MeshBasicMaterial>(null);
  const baseRing = useRef<THREE.Mesh>(null);
  const orbit = useRef<THREE.Group>(null);
  const light = useRef<THREE.PointLight>(null);

  const think = useRef(isThinking ? 1 : 0);
  const tint = useMemo(() => new THREE.Color(), []);
  const nextBlink = useRef(2);
  const blinkStart = useRef(-10);

  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.elapsedTime;
    think.current = THREE.MathUtils.damp(think.current, isThinking ? 1 : 0, 4, dt);
    const k = think.current;
    tint.copy(IDLE_COLOR).lerp(THINK_COLOR, k);

    // Bobbing and gentle sway.
    if (root.current) {
      root.current.position.y = Math.sin(t * 1.7) * 0.1 + 0.1;
      root.current.rotation.y = Math.sin(t * 0.8) * 0.35;
      root.current.rotation.z = Math.sin(t * 1.1) * 0.05;
    }

    // Colour tint.
    if (shell.current) {
      shell.current.color.copy(tint);
      shell.current.emissive.copy(tint);
      shell.current.emissiveIntensity = 0.35 + k * 0.25;
    }
    wire.current?.color.copy(tint);
    eyeMatL.current?.color.copy(tint).lerp(WHITE, 0.6);
    eyeMatR.current?.color.copy(tint).lerp(WHITE, 0.6);
    tipMat.current?.color.copy(tint);
    earMat.current?.color.copy(tint);
    beamMat.current?.color.copy(tint);
    baseMat.current?.color.copy(tint);
    light.current?.color.copy(tint);

    // Inner wireframe spins faster while thinking.
    if (wireGroup.current) {
      wireGroup.current.rotation.y += dt * (0.5 + k * 3);
      wireGroup.current.rotation.x += dt * (0.2 + k * 1.5);
    }

    // Blinking (idle) / scanning eyes (thinking).
    if (t > nextBlink.current) {
      blinkStart.current = t;
      nextBlink.current = t + 2.5 + Math.random() * 2.5;
    }
    const blinkT = t - blinkStart.current;
    const blink = blinkT >= 0 && blinkT < 0.16 ? Math.abs(Math.sin((blinkT / 0.16) * Math.PI)) : 0;
    const eyeScaleY = Math.max(0.1, 1 - blink * 0.9 - k * 0.45);
    if (eyes.current) eyes.current.position.x = Math.sin(t * 5) * 0.09 * k;
    eyeL.current?.scale.set(1, eyeScaleY, 1);
    eyeR.current?.scale.set(1, eyeScaleY, 1);
    if (mouth.current) {
      mouth.current.scale.set(1 - k * 0.5, Math.max(0.15, 1 - k * 0.85), 1);
    }

    // Antenna tip pulse.
    if (tip.current) {
      tip.current.scale.setScalar(1 + Math.sin(t * (3 + k * 9)) * 0.25);
    }

    // Thinking orbit dots.
    if (orbit.current) {
      orbit.current.visible = k > 0.02;
      orbit.current.scale.setScalar(Math.max(k, 0.0001));
      orbit.current.rotation.y = t * 3;
    }

    // Hologram base.
    if (baseRing.current) {
      baseRing.current.scale.setScalar(1 + Math.sin(t * 2) * 0.05);
    }
    if (beamMat.current) {
      beamMat.current.opacity = 0.1 + Math.sin(t * 3) * 0.03 + k * 0.05;
    }
    if (light.current) {
      light.current.intensity = 5 + k * 3;
    }
  });

  return (
    <>
      <ambientLight intensity={0.5} />
      <pointLight ref={light} position={[1.5, 2, 3]} intensity={5} color="#38e8ff" />

      {/* Hologram base + beam (static relative to the camera, doesn't bob) */}
      <group position={[0, -1.35, 0]}>
        <mesh ref={baseRing} rotation={[Math.PI / 2, 0, 0]} raycast={noRaycast}>
          <torusGeometry args={[0.7, 0.02, 8, 64]} />
          <meshBasicMaterial ref={baseMat} color="#38e8ff" transparent opacity={0.8} toneMapped={false} />
        </mesh>
        <mesh position={[0, 0.5, 0]} raycast={noRaycast}>
          <coneGeometry args={[0.7, 1, 32, 1, true]} />
          <meshBasicMaterial
            ref={beamMat}
            color="#38e8ff"
            transparent
            opacity={0.1}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* The bobbing bot */}
      <group ref={root}>
        {/* Holographic shell */}
        <mesh raycast={noRaycast}>
          <sphereGeometry args={[0.85, 40, 40]} />
          <meshStandardMaterial
            ref={shell}
            color="#38e8ff"
            emissive="#38e8ff"
            emissiveIntensity={0.35}
            transparent
            opacity={0.28}
            roughness={0.1}
            metalness={0.2}
            depthWrite={false}
          />
        </mesh>

        {/* Inner wireframe core */}
        <group ref={wireGroup}>
          <mesh raycast={noRaycast}>
            <icosahedronGeometry args={[0.55, 1]} />
            <meshBasicMaterial ref={wire} color="#38e8ff" wireframe transparent opacity={0.55} toneMapped={false} />
          </mesh>
        </group>

        {/* Face */}
        <group ref={eyes} position={[0, 0.1, 0]}>
          <mesh ref={eyeL} position={[-0.26, 0, 0.7]} raycast={noRaycast}>
            <sphereGeometry args={[0.1, 16, 16]} />
            <meshBasicMaterial ref={eyeMatL} color="#e6fbff" toneMapped={false} />
          </mesh>
          <mesh ref={eyeR} position={[0.26, 0, 0.7]} raycast={noRaycast}>
            <sphereGeometry args={[0.1, 16, 16]} />
            <meshBasicMaterial ref={eyeMatR} color="#e6fbff" toneMapped={false} />
          </mesh>
        </group>
        {/* Smile: lower half of a torus */}
        <mesh ref={mouth} position={[0, -0.18, 0.74]} rotation={[0, 0, Math.PI]} raycast={noRaycast}>
          <torusGeometry args={[0.14, 0.018, 8, 24, Math.PI]} />
          <meshBasicMaterial color="#e6fbff" toneMapped={false} />
        </mesh>

        {/* Antenna */}
        <mesh position={[0, 1.0, 0]} raycast={noRaycast}>
          <cylinderGeometry args={[0.02, 0.02, 0.3, 8]} />
          <meshBasicMaterial color="#9fdff0" toneMapped={false} />
        </mesh>
        <mesh ref={tip} position={[0, 1.2, 0]} raycast={noRaycast}>
          <sphereGeometry args={[0.07, 16, 16]} />
          <meshBasicMaterial ref={tipMat} color="#38e8ff" toneMapped={false} />
        </mesh>

        {/* Ear rings */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.92, 0, 0]} rotation={[0, Math.PI / 2, 0]} raycast={noRaycast}>
            <torusGeometry args={[0.2, 0.025, 8, 32]} />
            <meshBasicMaterial
              ref={side === 1 ? earMat : undefined}
              color="#38e8ff"
              toneMapped={false}
            />
          </mesh>
        ))}

        {/* Thinking dots */}
        <group ref={orbit}>
          {[0, 1, 2].map((i) => {
            const a = (i / 3) * Math.PI * 2;
            return (
              <mesh key={i} position={[Math.cos(a) * 1.15, 0.45, Math.sin(a) * 1.15]} raycast={noRaycast}>
                <sphereGeometry args={[0.06, 12, 12]} />
                <meshBasicMaterial color="#e3d2ff" toneMapped={false} />
              </mesh>
            );
          })}
        </group>
      </group>
    </>
  );
}

export interface TutorBot3DProps {
  isThinking: boolean;
  className?: string;
}

export function TutorBot3D({ isThinking, className = 'h-16 w-16' }: TutorBot3DProps) {
  return (
    <div
      className={className}
      role="img"
      aria-label={isThinking ? 'AI tutor is thinking' : 'AI tutor is ready'}
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0.1, 4.6], fov: 40 }}
        gl={{ alpha: true, antialias: true }}
      >
        <BotScene isThinking={isThinking} />
      </Canvas>
    </div>
  );
}
