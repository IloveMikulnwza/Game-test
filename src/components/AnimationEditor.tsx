import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pause, Play, Plus, Trash2 } from 'lucide-react';
import { createDefaultHumanoid, createId } from '../engine/coreKernel.ts';
import { buildHumanoidBoneRig, disposeObjectGroup } from '../engine/proceduralAssets.ts';
import type { AnimationClip, SceneObject, Vec3 } from '../engine/types.ts';

interface AnimationEditorProps {
  objects: SceneObject[];
  animations: AnimationClip[];
  readOnly: boolean;
  onChangeAnimations: (next: AnimationClip[]) => void;
  onToast: (msg: string) => void;
}

function interpolateBone(clip: AnimationClip, boneId: string, time: number): Vec3 {
  const kfs = clip.keyframes
    .filter((k) => k.boneId === boneId)
    .sort((a, b) => a.time - b.time);
  if (kfs.length === 0) return [0, 0, 0];
  let prev = kfs[0];
  let next = kfs[kfs.length - 1];
  for (let i = 0; i < kfs.length; i += 1) {
    if (kfs[i].time <= time) prev = kfs[i];
    if (kfs[i].time >= time) {
      next = kfs[i];
      break;
    }
  }
  const span = next.time - prev.time;
  const alpha = span > 0.0001 ? Math.max(0, Math.min(1, (time - prev.time) / span)) : 0;
  return [
    THREE.MathUtils.lerp(prev.rotation[0], next.rotation[0], alpha),
    THREE.MathUtils.lerp(prev.rotation[1], next.rotation[1], alpha),
    THREE.MathUtils.lerp(prev.rotation[2], next.rotation[2], alpha),
  ];
}

export function AnimationEditor({
  objects,
  animations,
  readOnly,
  onChangeAnimations,
  onToast,
}: AnimationEditorProps) {
  const humanoidObjects = objects.filter((o) => o.humanoid?.enabled);
  const [selectedRigId, setSelectedRigId] = useState<string>(humanoidObjects[0]?.id || '');
  const [selectedClipId, setSelectedClipId] = useState<string>(animations[0]?.id || '');
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  const selectedObj = humanoidObjects.find((o) => o.id === selectedRigId) || humanoidObjects[0];
  const rigConfig = selectedObj?.humanoid || createDefaultHumanoid('ตัวอย่าง R6');
  const activeClip = animations.find((c) => c.id === selectedClipId) || animations[0] || null;
  const [selectedBoneId, setSelectedBoneId] = useState<string>(rigConfig.bones[0]?.id || 'bone_rarm');

  const activeBone = rigConfig.bones.find((b) => b.id === selectedBoneId) || rigConfig.bones[0];
  const currentRot: Vec3 =
    activeClip && activeBone ? interpolateBone(activeClip, activeBone.id, currentTime) : [0, 0, 0];

  const mountRef = useRef<HTMLDivElement | null>(null);
  const boneMapRef = useRef<Map<string, THREE.Object3D>>(new Map());
  const previewClipRef = useRef(activeClip);
  const timeRef = useRef(currentTime);
  const playingRef = useRef(playing);
  const rigConfigRef = useRef(rigConfig);

  previewClipRef.current = activeClip;
  timeRef.current = currentTime;
  playingRef.current = playing;
  rigConfigRef.current = rigConfig;

  // Dedicated lightweight 3D preview canvas for bone animation scrubbing
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(container.clientWidth || 400, container.clientHeight || 280);
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141821');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTex.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      45,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      60
    );
    camera.position.set(0, 2.2, 5.2);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.target.set(0, 1.5, 0);
    orbit.enableDamping = false;
    orbit.update();

    scene.add(new THREE.HemisphereLight('#bfdbfe', '#334155', 0.9));
    const key = new THREE.DirectionalLight('#ffffff', 1.8);
    key.position.set(5, 8, 6);
    scene.add(key);

    const grid = new THREE.GridHelper(10, 10, '#475569', '#252b38');
    scene.add(grid);

    const rig = buildHumanoidBoneRig(rigConfigRef.current, 'preview');
    scene.add(rig.group);
    boneMapRef.current = rig.bones;

    let rafId = 0;
    let lastTs = performance.now();

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const clip = previewClipRef.current;
      let t = timeRef.current;
      if (playingRef.current && clip) {
        t = (t + dt) % Math.max(0.1, clip.duration);
        timeRef.current = t;
        setCurrentTime(Number(t.toFixed(2)));
      }

      if (clip) {
        for (const [bId, bObj] of boneMapRef.current.entries()) {
          const rot = interpolateBone(clip, bId, t);
          bObj.rotation.set(rot[0], rot[1], rot[2]);
        }
      }

      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      orbit.dispose();
      disposeObjectGroup(rig.group);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [selectedObj?.id, rigConfig.bones.length]);

  const handleCreateClip = () => {
    if (readOnly) return;
    const clip: AnimationClip = {
      id: createId('anim'),
      name: `Anim_${animations.length + 1}`,
      duration: 1.6,
      loop: true,
      keyframes: [
        { time: 0, boneId: activeBone?.id || 'bone_rarm', rotation: [0, 0, 0] },
        { time: 0.8, boneId: activeBone?.id || 'bone_rarm', rotation: [0, 0, -2.2] },
        { time: 1.6, boneId: activeBone?.id || 'bone_rarm', rotation: [0, 0, 0] },
      ],
    };
    onChangeAnimations([...animations, clip]);
    setSelectedClipId(clip.id);
    onToast(`สร้างอนิเมชั่น "${clip.name}" แล้ว`);
  };

  const updateClip = (patch: Partial<AnimationClip>) => {
    if (!activeClip || readOnly) return;
    onChangeAnimations(animations.map((c) => (c.id === activeClip.id ? { ...c, ...patch } : c)));
  };

  const setBoneKeyframe = (axis: 0 | 1 | 2, rad: number) => {
    if (!activeClip || !activeBone || readOnly) return;
    const snapped = Number(currentTime.toFixed(2));
    const nextRot: Vec3 = [...currentRot];
    nextRot[axis] = Number(rad.toFixed(2));
    const idx = activeClip.keyframes.findIndex(
      (k) => k.boneId === activeBone.id && Math.abs(k.time - snapped) < 0.06
    );
    const nextKfs = [...activeClip.keyframes];
    if (idx >= 0) {
      nextKfs[idx] = { ...nextKfs[idx], rotation: nextRot };
    } else {
      nextKfs.push({ time: snapped, boneId: activeBone.id, rotation: nextRot });
    }
    updateClip({ keyframes: nextKfs });
  };

  const deleteKeyframeAtNow = () => {
    if (!activeClip || !activeBone || readOnly) return;
    const nextKfs = activeClip.keyframes.filter(
      (k) => !(k.boneId === activeBone.id && Math.abs(k.time - currentTime) < 0.08)
    );
    updateClip({ keyframes: nextKfs });
  };

  return (
    <div className="flex h-full flex-col lg:flex-row bg-[#101319] text-slate-100 overflow-hidden">
      {/* Left: Clips list */}
      <aside className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-[#242a37] bg-[#14171f] p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200">คลิปอนิเมชั่น ({animations.length})</span>
          <button
            type="button"
            disabled={readOnly}
            onClick={handleCreateClip}
            className="flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-blue-500 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" /> สร้างใหม่
          </button>
        </div>

        <label className="block space-y-1 text-[11px]">
          <span className="text-slate-400">เป้าหมาย Humanoid</span>
          <select
            value={selectedObj?.id || ''}
            onChange={(e) => setSelectedRigId(e.target.value)}
            className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1.5 text-xs text-slate-200"
          >
            {humanoidObjects.length === 0 ? (
              <option value="">(แสดงตัวอย่าง R6 มาตรฐาน)</option>
            ) : (
              humanoidObjects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))
            )}
          </select>
        </label>

        <div className="flex-1 overflow-y-auto space-y-1">
          {animations.map((clip) => (
            <button
              key={clip.id}
              type="button"
              onClick={() => {
                setSelectedClipId(clip.id);
                setCurrentTime(0);
              }}
              className={`w-full rounded-md px-2.5 py-2 text-left text-xs ${
                activeClip?.id === clip.id
                  ? 'bg-blue-600/25 border border-blue-500/40 text-blue-200'
                  : 'border border-transparent text-slate-300 hover:bg-[#1e2330]'
              }`}
            >
              <div className="font-medium">{clip.name}</div>
              <div className="text-[10px] text-slate-400">
                {clip.duration.toFixed(1)}s · {clip.keyframes.length} คีย์เฟรม
              </div>
            </button>
          ))}
        </div>

        {activeClip && !readOnly && (
          <div className="space-y-2 border-t border-[#242a37] pt-3 text-xs">
            <input
              type="text"
              value={activeClip.name}
              onChange={(e) => updateClip({ name: e.target.value })}
              className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1 text-xs text-white"
            />
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400">ความยาว (วินาที)</span>
              <input
                type="number"
                min={0.2}
                max={15}
                step={0.1}
                value={activeClip.duration}
                onChange={(e) => updateClip({ duration: Math.max(0.2, Number(e.target.value) || 1) })}
                className="w-16 rounded border border-[#2c3342] bg-[#0e1117] px-1.5 py-0.5 text-right"
              />
            </div>
            <label className="flex items-center justify-between text-[11px] text-slate-300">
              <span>เล่นวนซ้ำ (Loop)</span>
              <input
                type="checkbox"
                checked={activeClip.loop}
                onChange={(e) => updateClip({ loop: e.target.checked })}
                className="accent-blue-500"
              />
            </label>
            <button
              type="button"
              onClick={() => {
                onChangeAnimations(animations.filter((c) => c.id !== activeClip.id));
                setSelectedClipId(animations.find((c) => c.id !== activeClip.id)?.id || '');
              }}
              className="flex w-full items-center justify-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 py-1.5 text-[11px] text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3 w-3" /> ลบคลิปนี้
            </button>
          </div>
        )}
      </aside>

      {/* Center: Live 3D Rig Preview + Timeline Scrubber */}
      <div className="flex flex-1 flex-col min-w-0">
        <div ref={mountRef} className="relative flex-1 min-h-[240px]" />
        <div className="border-t border-[#242a37] bg-[#14171f] p-3 space-y-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'หยุด' : 'เล่นตัวอย่าง'}
            </button>
            <input
              type="range"
              min={0}
              max={activeClip?.duration || 1.6}
              step={0.05}
              value={Math.min(currentTime, activeClip?.duration || 1.6)}
              onChange={(e) => {
                setPlaying(false);
                setCurrentTime(Number(e.target.value));
              }}
              className="flex-1 accent-blue-500"
            />
            <span className="w-16 text-right font-mono text-xs text-slate-300">
              {currentTime.toFixed(2)}s
            </span>
          </div>
          {activeClip && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-400">
              <span>คีย์เฟรม:</span>
              {activeClip.keyframes
                .filter((k) => k.boneId === activeBone?.id)
                .sort((a, b) => a.time - b.time)
                .map((k, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setCurrentTime(k.time);
                    }}
                    className="rounded bg-[#222836] px-1.5 py-0.5 text-slate-200 hover:bg-blue-600"
                  >
                    {k.time.toFixed(2)}s
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Bone rotation inspector */}
      <aside className="w-full lg:w-64 shrink-0 border-t lg:border-t-0 lg:border-l border-[#242a37] bg-[#14171f] p-3 space-y-3 text-xs">
        <div className="font-semibold text-slate-200">เลือกกระดูกและมุมหมุน</div>
        <select
          value={activeBone?.id || ''}
          onChange={(e) => setSelectedBoneId(e.target.value)}
          className="w-full rounded border border-[#2c3342] bg-[#0e1117] px-2 py-1.5 text-xs text-white"
        >
          {rigConfig.bones.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} {b.parentBoneId ? `(ลูกของ ${b.parentBoneId})` : '(กระดูกหลัก)'}
            </option>
          ))}
        </select>

        {(['X (ก้ม/เงย)', 'Y (หันซ้าย/ขวา)', 'Z (เอียง/แกว่ง)'] as const).map((label, axisIdx) => (
          <label key={label} className="block space-y-1">
            <div className="flex justify-between text-[11px] text-slate-300">
              <span>{label}</span>
              <span className="font-mono text-blue-400">
                {Math.round((currentRot[axisIdx as 0 | 1 | 2] * 180) / Math.PI)}°
              </span>
            </div>
            <input
              type="range"
              disabled={readOnly || !activeClip}
              min={-3.14}
              max={3.14}
              step={0.05}
              value={currentRot[axisIdx as 0 | 1 | 2]}
              onChange={(e) => setBoneKeyframe(axisIdx as 0 | 1 | 2, Number(e.target.value))}
              className="w-full accent-blue-500 disabled:opacity-40"
            />
          </label>
        ))}

        {activeClip && !readOnly && (
          <button
            type="button"
            onClick={deleteKeyframeAtNow}
            className="w-full rounded border border-[#3a4254] bg-[#1e2330] py-1.5 text-[11px] text-slate-300 hover:bg-[#2a3142]"
          >
            ลบคีย์เฟรมที่เวลานี้
          </button>
        )}

        <div className="rounded-md bg-[#0e1117] p-2.5 text-[11px] leading-relaxed text-slate-400">
          เรียกเล่นจากโค้ดได้ด้วยคำสั่ง:
          <code className="mt-1 block text-blue-300">
            Humanoid.playAnimation(&apos;{selectedObj?.name || 'GuideNPC'}&apos;, &apos;{activeClip?.name || 'Wave'}&apos;)
          </code>
        </div>
      </aside>
    </div>
  );
}
