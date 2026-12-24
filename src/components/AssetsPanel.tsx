import { Box, Check, Copy, Image as ImageIcon, Music, Play, Square, Trash2, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  BUILTIN_SOUND_CATALOG,
  BUILTIN_TEXTURE_NUMERIC_IDS,
  resolveSoundByInput,
  resolveTextureByInput,
} from '../engine/assetIds.ts';
import { createId } from '../engine/coreKernel.ts';
import { playBuiltinPreset } from '../engine/soundEngine.ts';
import { getTexturePreviewDataUrl, TEXTURE_LIBRARY, type BuiltinTextureId } from '../engine/textureLibrary.ts';
import type { SceneObject } from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { STUDIO_TEXTURE_LABEL_KEYS } from '../i18n/translations.ts';
import {
  deleteImportedAsset,
  formatAssetBytes,
  getAssetObjectUrl,
  listImportedAssets,
  saveImportedAsset,
  type ImportedAssetKind,
  type ImportedAssetSummary,
} from '../storage/assetStore.ts';

interface AssetsPanelProps {
  selectedObject: SceneObject | null;
  customJumpAudioId?: string;
  ambientAudioId?: string;
  onApplyTextureToSelected: (patch: Partial<SceneObject>) => void;
  onInsertObjects: (items: SceneObject[]) => void;
  onAssignJumpAudio: (assetId?: string) => void;
  onAssignAmbientAudio: (assetId?: string) => void;
  onToast: (text: string) => void;
}

type AssetFilter = 'all' | 'image' | 'audio' | 'model';

export function AssetsPanel({
  selectedObject,
  customJumpAudioId,
  ambientAudioId,
  onApplyTextureToSelected,
  onInsertObjects,
  onAssignJumpAudio,
  onAssignAmbientAudio,
  onToast,
}: AssetsPanelProps) {
  const { t } = useI18n();
  const [assets, setAssets] = useState<ImportedAssetSummary[]>([]);
  const [previews, setPreviews] = useState<Map<string, string>>(() => new Map());
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [quickAssetIdInput, setQuickAssetIdInput] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const modelInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = async () => {
    const list = await listImportedAssets();
    setAssets(list);
    const nextPrev = new Map<string, string>();
    for (const a of list) {
      if (a.kind === 'image') {
        const url = await getAssetObjectUrl(a.id);
        if (url) nextPrev.set(a.id, url);
      }
    }
    setPreviews(nextPrev);
  };

  useEffect(() => {
    refresh();
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const copyNumericId = (idText: string) => {
    navigator.clipboard?.writeText(idText).catch(() => {});
    setCopiedId(idText);
    onToast(`คัดลอก Asset ID #${idText} แล้ว`);
    window.setTimeout(() => setCopiedId((cur) => (cur === idText ? null : cur)), 1400);
  };

  const handleImportFiles = async (files: FileList | null, expectedKind: ImportedAssetKind) => {
    if (!files || files.length === 0) return;
    let added = 0;
    for (const file of Array.from(files)) {
      const res = await saveImportedAsset(file, expectedKind);
      if (res.ok) {
        added += 1;
      } else {
        onToast(res.error || t('studio.importFailure'));
      }
    }
    if (added > 0) {
      await refresh();
      onToast(`${t('studio.importSuccess')} (${added})`);
    }
  };

  const handleDelete = async (asset: ImportedAssetSummary) => {
    if (playingAudioId === asset.id) {
      audioRef.current?.pause();
      setPlayingAudioId(null);
    }
    await deleteImportedAsset(asset.id);
    if (customJumpAudioId === asset.id) onAssignJumpAudio(undefined);
    if (ambientAudioId === asset.id) onAssignAmbientAudio(undefined);
    await refresh();
    onToast(`${t('studio.deletedAsset')}: "${asset.name}"`);
  };

  const togglePlayAudio = async (asset: ImportedAssetSummary) => {
    if (playingAudioId === asset.id) {
      audioRef.current?.pause();
      setPlayingAudioId(null);
      return;
    }
    const url = await getAssetObjectUrl(asset.id);
    if (!url) return;
    audioRef.current?.pause();
    const audio = new Audio(url);
    audio.volume = 0.7;
    audio.addEventListener('ended', () => setPlayingAudioId(null));
    audioRef.current = audio;
    setPlayingAudioId(asset.id);
    audio.play().catch(() => {
      setPlayingAudioId(null);
      onToast(t('studio.audioPlaybackError'));
    });
  };

  const insertTexturedBlock = (asset: ImportedAssetSummary) => {
    const obj: SceneObject = {
      id: createId('block'),
      name: asset.name.slice(0, 32) || 'ImageBlock',
      type: 'block',
      position: [0, 2, 0],
      rotation: [0, 0, 0],
      scale: [3, 3, 0.5],
      material: { color: '#ffffff', roughness: 0.6, metalness: 0.05, opacity: 1 },
      anchored: true,
      collidable: true,
      visible: true,
      locked: false,
      customTextureAssetId: asset.id,
      textureRepeat: [1, 1],
    };
    onInsertObjects([obj]);
  };

  const insertModelObject = (asset: ImportedAssetSummary) => {
    const lower = asset.fileName.toLowerCase();
    const fmt: 'glb' | 'gltf' | 'obj' = lower.endsWith('.obj')
      ? 'obj'
      : lower.endsWith('.gltf')
      ? 'gltf'
      : 'glb';
    const obj: SceneObject = {
      id: createId('model'),
      name: asset.name.slice(0, 32) || 'Model3D',
      type: 'model',
      position: [0, 1.5, 0],
      rotation: [0, 0, 0],
      scale: [2.5, 2.5, 2.5],
      material: { color: '#e2e8f0', roughness: 0.55, metalness: 0.1, opacity: 1 },
      anchored: true,
      collidable: true,
      visible: true,
      locked: false,
      customModelAssetId: asset.id,
      customModelFormat: fmt,
    };
    onInsertObjects([obj]);
  };

  const applyBuiltinTexture = (texId: BuiltinTextureId) => {
    const def = TEXTURE_LIBRARY.find((t) => t.id === texId);
    if (!def) return;
    if (selectedObject) {
      onApplyTextureToSelected({
        textureId: texId,
        customTextureAssetId: undefined,
        material: {
          ...selectedObject.material,
          roughness: def.defaultRoughness,
          metalness: def.defaultMetalness,
          opacity: def.defaultOpacity ?? selectedObject.material.opacity,
        },
      });
      onToast(`${t('studio.textureApplied')}: "${t(STUDIO_TEXTURE_LABEL_KEYS[texId])}" → ${selectedObject.name}`);
    } else {
      const obj: SceneObject = {
        id: createId('block'),
        name: `Block_${t(STUDIO_TEXTURE_LABEL_KEYS[texId])}`,
        type: 'block',
        position: [0, 1, 0],
        rotation: [0, 0, 0],
        scale: [4, 1, 4],
        material: {
          color: '#ffffff',
          roughness: def.defaultRoughness,
          metalness: def.defaultMetalness,
          opacity: def.defaultOpacity ?? 1,
        },
        anchored: true,
        collidable: true,
        visible: true,
        locked: false,
        textureId: texId,
      };
      onInsertObjects([obj]);
    }
  };

  const handleApplyByNumericId = () => {
    const raw = quickAssetIdInput.trim();
    if (!raw) return;
    const tex = resolveTextureByInput(raw);
    if (tex) {
      if (tex.builtinTextureId) {
        applyBuiltinTexture(tex.builtinTextureId);
      } else if (tex.customAssetId) {
        if (selectedObject) {
          onApplyTextureToSelected({ customTextureAssetId: tex.customAssetId, textureId: undefined });
          onToast(`ใช้ Asset ID #${raw} กับ ${selectedObject.name} แล้ว`);
        } else {
          onToast('กรุณาเลือกพาร์ทในฉากก่อนใส่เทกเจอร์');
        }
      }
      setQuickAssetIdInput('');
      return;
    }

    const snd = resolveSoundByInput(raw);
    if (snd) {
      if (selectedObject) {
        const nextSounds = [
          ...(selectedObject.sounds || []),
          {
            id: `snd_${Date.now().toString(36)}`,
            name: snd.label,
            soundId: snd.presetId || snd.customAssetId || raw,
            numericId: snd.numericId,
            volume: 0.7,
            pitch: 1,
            loop: false,
            playOnStart: true,
          },
        ];
        onApplyTextureToSelected({ sounds: nextSounds });
        onToast(`เพิ่มเสียง "${snd.label}" (#${snd.numericId}) ลงใน ${selectedObject.name} แล้ว`);
      } else {
        if (snd.presetId) playBuiltinPreset(snd.presetId, { volume: 0.7 });
      }
      setQuickAssetIdInput('');
      return;
    }

    onToast(`ไม่พบ Asset ID "${raw}" (ลอง 100001–100012, 101001–101012 หรือ ID ที่นำเข้า 200001+)`);
  };

  const filtered = filter === 'all' ? assets : assets.filter((a) => a.kind === filter);

  return (
    <aside className="flex flex-col h-full bg-[#181b22] w-full shrink-0 select-none">
      <div className="px-3.5 py-2.5 border-b border-[#282e3a] flex items-center justify-between">
        <h2 className="text-xs font-semibold text-slate-100">{t('studio.assets')}</h2>
        <span className="text-[11px] font-mono-num text-slate-500">{assets.length}</span>
      </div>

      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          handleImportFiles(e.target.files, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handleImportFiles(e.target.files, 'audio');
          e.target.value = '';
        }}
      />
      <input
        ref={modelInputRef}
        type="file"
        accept=".glb,.gltf,.obj"
        multiple
        className="hidden"
        onChange={(e) => {
          handleImportFiles(e.target.files, 'model');
          e.target.value = '';
        }}
      />

      {/* Quick Apply by Numeric Asset ID */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleApplyByNumericId();
        }}
        className="px-2.5 py-2 border-b border-[#282e3a] bg-[#14171d] flex gap-1.5"
      >
        <input
          type="text"
          value={quickAssetIdInput}
          onChange={(e) => setQuickAssetIdInput(e.target.value)}
          placeholder="ใส่ Asset ID (เช่น 100011, 101001, 200001)"
          className="flex-1 min-w-0 bg-[#0e1117] border border-[#282e3a] focus:border-sky-500 rounded px-2 py-1 text-[11px] font-mono-num text-slate-100 placeholder:text-slate-500 outline-none"
        />
        <button
          type="submit"
          className="px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-semibold text-white shrink-0 cursor-pointer"
        >
          ใช้ ID
        </button>
      </form>

      {/* Import Buttons */}
      <div className="p-2.5 border-b border-[#282e3a] grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded bg-[#20242d] hover:bg-blue-600/20 hover:text-blue-200 text-slate-200 text-[10px] cursor-pointer"
          title={`${t('studio.importImage')} (PNG/JPG/WebP)`}
        >
          <ImageIcon className="w-3.5 h-3.5 text-sky-400" />
          <span>{t('studio.importImage')}</span>
        </button>
        <button
          type="button"
          onClick={() => audioInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded bg-[#20242d] hover:bg-emerald-600/20 hover:text-emerald-200 text-slate-200 text-[10px] cursor-pointer"
          title={`${t('studio.importAudio')} (MP3/WAV/OGG)`}
        >
          <Music className="w-3.5 h-3.5 text-emerald-400" />
          <span>{t('studio.importAudio')}</span>
        </button>
        <button
          type="button"
          onClick={() => modelInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded bg-[#20242d] hover:bg-amber-600/20 hover:text-amber-200 text-slate-200 text-[10px] cursor-pointer"
          title={`${t('studio.model3d')} (.glb/.gltf/.obj)`}
        >
          <Box className="w-3.5 h-3.5 text-amber-400" />
          <span>{t('studio.model3d')}</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 px-2.5 py-1.5 border-b border-[#282e3a] text-[10px]">
        {(
          [
            { id: 'all', labelKey: 'studio.filterAll' },
            { id: 'image', labelKey: 'studio.filterImage' },
            { id: 'audio', labelKey: 'studio.filterAudio' },
            { id: 'model', labelKey: 'studio.filterModel' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2 py-1 rounded cursor-pointer ${
              filter === tab.id ? 'bg-blue-600/25 text-blue-200' : 'text-slate-400 hover:bg-[#20242d]'
            }`}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        {/* Imported User Assets */}
        <section className="space-y-2">
          <div className="text-[10px] font-semibold text-slate-400 flex items-center justify-between">
            <span>{t('studio.importedFiles')}</span>
            <Upload className="w-3 h-3 text-slate-500" />
          </div>
          {filtered.length === 0 ? (
            <div className="rounded border border-dashed border-[#282e3a] p-3 text-center text-[10px] text-slate-500 leading-relaxed">
              {t('studio.assetEmpty')}
            </div>
          ) : (
            <div className="space-y-1.5">
              {filtered.map((asset) => {
                const numIdStr = asset.numericId ? String(asset.numericId) : '';
                return (
                  <div
                    key={asset.id}
                    className="p-2 rounded bg-[#12151c] border border-[#282e3a] space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      {asset.kind === 'image' && previews.get(asset.id) ? (
                        <img
                          src={previews.get(asset.id)}
                          alt={asset.name}
                          className="w-8 h-8 rounded object-cover border border-[#282e3a] shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-[#1e232e] flex items-center justify-center shrink-0">
                          {asset.kind === 'audio' ? (
                            <Music className="w-4 h-4 text-emerald-400" />
                          ) : (
                            <Box className="w-4 h-4 text-amber-400" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] font-medium text-slate-200 truncate">{asset.name}</div>
                        <div className="flex items-center gap-1.5 text-[9px] text-slate-500 font-mono-num">
                          <span>{formatAssetBytes(asset.sizeBytes)}</span>
                          {numIdStr && (
                            <button
                              type="button"
                              onClick={() => copyNumericId(numIdStr)}
                              className="inline-flex items-center gap-0.5 text-sky-300 hover:text-sky-200 bg-[#1c2230] px-1 rounded-[3px] cursor-pointer"
                              title="คัดลอก Asset ID ตัวเลข"
                            >
                              {copiedId === numIdStr ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                              <span>#{numIdStr}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDelete(asset)}
                        className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
                        title={t('studio.deleteAsset')}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    {asset.kind === 'image' && (
                      <div className="grid grid-cols-2 gap-1 text-[10px]">
                        <button
                          type="button"
                          disabled={!selectedObject}
                          onClick={() =>
                            selectedObject &&
                            onApplyTextureToSelected({
                              customTextureAssetId: asset.id,
                              textureId: undefined,
                              textureRepeat: [1, 1],
                            })
                          }
                          className="py-1 rounded bg-[#20242d] hover:bg-blue-600/25 disabled:opacity-40 text-slate-200 cursor-pointer"
                        >
                          {t('studio.applyToSelectedPart')}
                        </button>
                        <button
                          type="button"
                          onClick={() => insertTexturedBlock(asset)}
                          className="py-1 rounded bg-[#20242d] hover:bg-blue-600/25 text-slate-200 cursor-pointer"
                        >
                          {t('studio.placeAsBlock')}
                        </button>
                      </div>
                    )}

                    {asset.kind === 'audio' && (
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        <button
                          type="button"
                          onClick={() => togglePlayAudio(asset)}
                          className="flex items-center gap-1 px-2 py-1 rounded bg-[#20242d] hover:bg-[#2a303c] text-slate-200 cursor-pointer"
                        >
                          {playingAudioId === asset.id ? (
                            <Square className="w-2.5 h-2.5 fill-current text-rose-400" />
                          ) : (
                            <Play className="w-2.5 h-2.5 fill-current text-emerald-400" />
                          )}
                          <span>{playingAudioId === asset.id ? t('studio.stopAudio') : t('studio.playAudio')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onAssignJumpAudio(customJumpAudioId === asset.id ? undefined : asset.id);
                            onToast(
                              customJumpAudioId === asset.id
                                ? t('studio.resetJumpSound')
                                : `${t('studio.setJumpSound')}: "${asset.name}"`
                            );
                          }}
                          className={`px-1.5 py-1 rounded cursor-pointer ${
                            customJumpAudioId === asset.id
                              ? 'bg-emerald-600/30 text-emerald-200 border border-emerald-500/40'
                              : 'bg-[#20242d] hover:bg-[#2a303c] text-slate-300'
                          }`}
                        >
                          {t('studio.jumpSound')}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onAssignAmbientAudio(ambientAudioId === asset.id ? undefined : asset.id);
                            onToast(
                              ambientAudioId === asset.id
                                ? t('studio.disableBackgroundMusic')
                                : `${t('studio.setBackgroundMusic')}: "${asset.name}"`
                            );
                          }}
                          className={`px-1.5 py-1 rounded cursor-pointer ${
                            ambientAudioId === asset.id
                              ? 'bg-sky-600/30 text-sky-200 border border-sky-500/40'
                              : 'bg-[#20242d] hover:bg-[#2a303c] text-slate-300'
                          }`}
                        >
                          {t('studio.backgroundMusic')}
                        </button>
                      </div>
                    )}

                    {asset.kind === 'model' && (
                      <button
                        type="button"
                        onClick={() => insertModelObject(asset)}
                        className="w-full py-1 rounded bg-amber-600/25 hover:bg-amber-600/35 border border-amber-500/35 text-[10px] text-amber-200 font-medium cursor-pointer"
                      >
                        {t('studio.placeModelInScene')}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Built-in Procedural Textures Grid */}
        <section className="space-y-2 pt-3 border-t border-[#282e3a]">
          <div className="text-[10px] font-semibold text-slate-400">
            {t('studio.builtinTextures')} ({selectedObject ? `${t('studio.applyTexture')} ${selectedObject.name}` : t('studio.selectTextureTarget')})
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TEXTURE_LIBRARY.filter((tex) => tex.id !== 'none').map((tex) => {
              const thumb = getTexturePreviewDataUrl(tex.id);
              const active = selectedObject?.textureId === tex.id && !selectedObject?.customTextureAssetId;
              const numId = BUILTIN_TEXTURE_NUMERIC_IDS[tex.id];
              return (
                <div
                  key={tex.id}
                  className={`flex flex-col gap-1 p-1 rounded border transition-colors ${
                    active
                      ? 'bg-blue-600/25 border-blue-500/60 text-blue-200'
                      : 'bg-[#12151c] border-[#282e3a] hover:border-slate-500 text-slate-300'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => applyBuiltinTexture(tex.id)}
                    className="flex flex-col items-center gap-1 cursor-pointer w-full"
                  >
                    {thumb ? (
                      <img src={thumb} alt={t(STUDIO_TEXTURE_LABEL_KEYS[tex.id])} className="w-full h-9 rounded-sm object-cover" />
                    ) : (
                      <div
                        className="w-full h-9 rounded-sm"
                        style={{ backgroundColor: tex.swatchColor }}
                      />
                    )}
                    <span className="text-[9px] truncate max-w-full">{t(STUDIO_TEXTURE_LABEL_KEYS[tex.id])}</span>
                  </button>
                  {numId && (
                    <button
                      type="button"
                      onClick={() => copyNumericId(String(numId))}
                      className="text-[8px] font-mono-num text-slate-400 hover:text-sky-300 text-center cursor-pointer"
                      title="คลิกคัดลอก Asset ID"
                    >
                      #{numId}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Built-in SFX Sound Catalog (101001–101012) */}
        <section className="space-y-2 pt-3 border-t border-[#282e3a]">
          <div className="text-[10px] font-semibold text-slate-400 flex items-center justify-between">
            <span>คลังเสียงเอฟเฟคในตัว (SFX IDs)</span>
            <Music className="w-3 h-3 text-emerald-400" />
          </div>
          <div className="space-y-1">
            {BUILTIN_SOUND_CATALOG.map((snd) => {
              const idStr = String(snd.numericId);
              return (
                <div
                  key={snd.id}
                  className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded bg-[#12151c] border border-[#282e3a] text-[10px]"
                >
                  <button
                    type="button"
                    onClick={() => playBuiltinPreset(snd.id, { volume: 0.7 })}
                    className="p-1 rounded bg-[#1e2430] hover:bg-emerald-600/25 text-emerald-300 cursor-pointer shrink-0"
                    title="ฟังเสียง"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-slate-200 truncate font-medium">{snd.label}</div>
                    <div className="text-[9px] font-mono-num text-slate-500">#{idStr} · {snd.id}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyNumericId(idStr)}
                    className="px-1.5 py-0.5 rounded bg-[#1d222d] hover:bg-[#283040] text-slate-300 font-mono-num text-[9px] cursor-pointer shrink-0"
                    title="คัดลอก ID"
                  >
                    {copiedId === idStr ? 'OK' : 'ID'}
                  </button>
                  {selectedObject && (
                    <button
                      type="button"
                      onClick={() => {
                        onApplyTextureToSelected({
                          sounds: [
                            ...(selectedObject.sounds || []),
                            {
                              id: `snd_${Date.now().toString(36)}`,
                              name: snd.label,
                              soundId: snd.id,
                              numericId: snd.numericId,
                              volume: 0.7,
                              pitch: 1,
                              loop: false,
                              playOnStart: true,
                            },
                          ],
                        });
                        onToast(`ติดเสียง "${snd.label}" ให้ ${selectedObject.name} แล้ว`);
                      }}
                      className="px-1.5 py-0.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/35 text-emerald-200 text-[9px] cursor-pointer shrink-0"
                    >
                      ติดพาร์ท
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </aside>
  );
}
