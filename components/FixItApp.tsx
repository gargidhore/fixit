'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { sampleCases } from '@/data/sampleCases';
import type { CameraPreset } from '@/components/scene3d/ForensicScene3D';
import { NodeCrystal3D, TutorBot3D } from '@/components/scene3d/Mini3DWidgets';

// Three.js needs the browser, so the scene is client-only.
const ForensicScene3D = dynamic(() => import('@/components/scene3d/ForensicScene3D'), {
  ssr: false,
});

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'top', label: 'Top view' },
  { id: 'side', label: 'Side view' },
  { id: 'faults', label: 'Faults' },
];

export default function FixItApp() {
  const [caseIndex, setCaseIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tutorTarget, setTutorTarget] = useState<string | null>(null);
  const [preset, setPreset] = useState<CameraPreset | null>(null);
  const [nonce, setNonce] = useState(0);
  const [fixed, setFixed] = useState<Record<string, boolean>>({});
  const [answer, setAnswer] = useState<{ nodeId: string; index: number } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [tutorMsg, setTutorMsg] = useState('Click a glowing node to inspect it, or ask me for a hint.');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const base = sampleCases[caseIndex];

  // Nodes that were fixed turn healthy in the 3D scene.
  const caseData = useMemo(
    () => ({
      ...base,
      nodes: base.nodes.map((n) => (fixed[`${base.id}:${n.id}`] ? { ...n, isBroken: false } : n)),
    }),
    [base, fixed],
  );

  const selected = caseData.nodes.find((n) => n.id === selectedId) ?? null;
  const originalSelected = base.nodes.find((n) => n.id === selectedId) ?? null;
  const remaining = caseData.nodes.filter((n) => n.isBroken).length;

  const switchCase = (i: number) => {
    setCaseIndex(i);
    setSelectedId(null);
    setTutorTarget(null);
    setAnswer(null);
    setPreset(null);
    setTutorMsg('New case loaded. Click a node to inspect it.');
  };

  const selectNode = useCallback((id: string) => {
    setSelectedId(id);
    setAnswer(null);
  }, []);

  const goPreset = (p: CameraPreset) => {
    setPreset(p);
    setNonce((n) => n + 1);
  };

  const askTutor = () => {
    const target = caseData.nodes.find((n) => n.isBroken);
    setThinking(true);
    setTutorMsg('Scanning the system...');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setThinking(false);
      if (!target) {
        setTutorMsg('Every fault is fixed. Great forensic work!');
        return;
      }
      setTutorTarget(target.id);
      setSelectedId(target.id);
      setAnswer(null);
      setTutorMsg(`Look at "${target.label}". ${originalSelected ? '' : 'Something is off there.'}`);
    }, 1400);
  };

  const choose = (index: number) => {
    if (!originalSelected) return;
    setAnswer({ nodeId: originalSelected.id, index });
    if (originalSelected.isBroken && index === originalSelected.correctFixIndex) {
      setFixed((f) => ({ ...f, [`${base.id}:${originalSelected.id}`]: true }));
      setTutorMsg(`Nice fix on "${originalSelected.label}"!`);
    }
  };

  return (
    <main className="relative h-screen w-screen">
      <ForensicScene3D
        caseData={caseData}
        selectedNodeId={selectedId}
        tutorTargetId={tutorTarget}
        cameraPreset={preset}
        presetNonce={nonce}
        onNodeSelect={selectNode}
        onBackgroundClick={() => setSelectedId(null)}
      />

      {/* Top-left: case + camera controls */}
      <div className="pointer-events-none absolute left-4 top-4 flex max-w-md flex-col gap-3">
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-black/50 p-4 backdrop-blur">
          <h1 className="text-lg font-semibold">FixIt 3D</h1>
          <p className="mt-1 text-sm text-slate-300">{base.summary}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {sampleCases.map((c, i) => (
              <button
                key={c.id}
                onClick={() => switchCase(i)}
                className={`rounded-full border px-3 py-1 text-xs ${
                  i === caseIndex
                    ? 'border-emerald-400 bg-emerald-400/20 text-emerald-100'
                    : 'border-white/20 text-slate-300 hover:border-white/50'
                }`}
              >
                {c.subject}
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => goPreset(p.id)}
                className="rounded-md bg-white/10 px-2.5 py-1 text-xs hover:bg-white/20"
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className={`mt-3 text-sm font-medium ${remaining ? 'text-red-300' : 'text-emerald-300'}`}>
            {remaining ? `${remaining} fault${remaining > 1 ? 's' : ''} remaining` : 'All faults fixed!'}
          </p>
        </div>
      </div>

      {/* Right: tutor + inspector */}
      <div className="absolute bottom-4 right-4 top-4 flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-3 overflow-y-auto">
        <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-black/50 p-3 backdrop-blur">
          <TutorBot3D isThinking={thinking} className="h-16 w-16 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">AI Tutor</p>
            <p className="text-xs text-slate-300">{tutorMsg}</p>
          </div>
          <button
            onClick={askTutor}
            disabled={thinking}
            className="rounded-md bg-violet-500/30 px-2.5 py-1 text-xs hover:bg-violet-500/50 disabled:opacity-50"
          >
            Hint
          </button>
        </div>

        {selected && originalSelected ? (
          <div className="rounded-2xl border border-white/10 bg-black/60 p-4 backdrop-blur">
            <div className="flex items-center gap-3">
              <NodeCrystal3D isBroken={selected.isBroken} className="h-24 w-24 shrink-0" />
              <div>
                <h2 className="font-semibold">{selected.label}</h2>
                <p className={`text-xs ${selected.isBroken ? 'text-red-300' : 'text-emerald-300'}`}>
                  {selected.isBroken ? 'Fault detected' : originalSelected.isBroken ? 'Fixed' : 'Healthy'}
                </p>
              </div>
            </div>

            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="font-medium text-slate-100">Symptom</dt>
                <dd className="text-slate-300">{originalSelected.faultSymptom}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-100">Simple analogy</dt>
                <dd className="text-slate-300">{originalSelected.simpleAnalogy}</dd>
              </div>
              <div>
                <dt className="font-medium text-slate-100">Exam notes</dt>
                <dd className="text-slate-300">{originalSelected.examNotes}</dd>
              </div>
            </dl>

            <p className="mt-4 text-sm font-medium">Choose the fix</p>
            <div className="mt-2 flex flex-col gap-2">
              {originalSelected.fixOptions.map((opt, i) => {
                const picked = answer?.nodeId === originalSelected.id && answer.index === i;
                const right = i === originalSelected.correctFixIndex;
                return (
                  <button
                    key={opt}
                    onClick={() => choose(i)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs ${
                      picked
                        ? right
                          ? 'border-emerald-400 bg-emerald-400/20'
                          : 'border-red-400 bg-red-400/20'
                        : 'border-white/15 hover:border-white/40'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            {answer?.nodeId === originalSelected.id && (
              <p className="mt-2 text-xs text-slate-300">
                {answer.index === originalSelected.correctFixIndex
                  ? originalSelected.isBroken
                    ? 'Correct! The node is repaired.'
                    : 'Correct! No change was needed here.'
                  : 'Not quite. Re-read the symptom and try again.'}
              </p>
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-black/40 p-4 text-sm text-slate-300 backdrop-blur">
            Select a node in the 3D lab to see its symptom, analogy and exam notes. Drag to orbit, scroll to zoom.
          </div>
        )}
      </div>
    </main>
  );
}
