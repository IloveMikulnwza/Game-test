import { Check, Copy, Shirt, UserMinus, UserPlus, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { DEFAULT_OUTFIT } from '../engine/outfitCatalog.ts';
import { createPlayerAvatar } from '../engine/proceduralAssets.ts';
import type { AvatarOutfitConfig, LeaderboardEntry } from '../engine/types.ts';
import { useI18n } from '../i18n/I18nContext.tsx';
import { AvatarThumbnail } from './AvatarThumbnail.tsx';

interface PlayerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: LeaderboardEntry | null;
  currentUserId: string;
  isFriend: boolean;
  onAddFriend: (userId: string, username: string, outfit?: AvatarOutfitConfig) => void;
  onRemoveFriend: (userId: string) => void;
  onCustomizeAvatar?: () => void;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  isOpen,
  onClose,
  player,
  currentUserId,
  isFriend,
  onAddFriend,
  onRemoveFriend,
  onCustomizeAvatar,
}) => {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragYawRef = useRef<number>(0);
  const draggingRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!isOpen || !player || !canvasRef.current || !stageRef.current) return;

    dragYawRef.current = 0;
    const width = Math.max(260, stageRef.current.clientWidth || 380);
    const height = 250;

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0.32, 1.48, -3.95);
    camera.lookAt(0, 1.32, 0);

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      alpha: true,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x94a3b8, 1.0);
    const dir = new THREE.DirectionalLight(0xffffff, 1.25);
    dir.position.set(2, 4, -3);
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.5);
    rim.position.set(-2.5, 2.5, 2.5);
    scene.add(hemi, dir, rim);

    // Subtle soft studio ground shadow disc beneath feet
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 32),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.25 })
    );
    disc.rotation.x = -Math.PI * 0.5;
    disc.position.y = 0.01;
    scene.add(disc);

    const outfit: AvatarOutfitConfig = {
      ...DEFAULT_OUTFIT,
      ...(player.outfit || {}),
    };

    const rig = createPlayerAvatar(outfit);
    const avatarGroup = rig.root;
    avatarGroup.position.set(0, 0, 0);
    scene.add(avatarGroup);

    let animationId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const tSec = clock.getElapsedTime();
      if (!draggingRef.current.active) {
        dragYawRef.current += 0.004;
      }
      avatarGroup.rotation.y = Math.sin(tSec * 0.45) * 0.22 + dragYawRef.current;
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      avatarGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && typeof m.dispose === 'function') m.dispose();
          }
        }
      });
      renderer.dispose();
    };
  }, [isOpen, player]);

  if (!isOpen || !player) return null;

  const isMe = player.userId === currentUserId;
  const isOnline = player.status === 'online' || player.status === 'ingame';

  const handleCopyId = () => {
    navigator.clipboard?.writeText(player.userId).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="bg-[#0d0f14] border border-[#202633] rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[92dvh] overflow-y-auto shadow-2xl text-white flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-[3px] w-full brand-split-bar shrink-0" />

        {/* Roblox-style 3D Avatar Showcase Header Stage */}
        <div
          ref={stageRef}
          onPointerDown={(e) => {
            draggingRef.current = { active: true, lastX: e.clientX };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!draggingRef.current.active) return;
            const dx = e.clientX - draggingRef.current.lastX;
            draggingRef.current.lastX = e.clientX;
            dragYawRef.current += dx * 0.014;
          }}
          onPointerUp={(e) => {
            draggingRef.current.active = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          onPointerCancel={() => {
            draggingRef.current.active = false;
          }}
          className="relative w-full h-[250px] bg-gradient-to-b from-[#e8ecf2] via-[#dce1ea] to-[#cbd2df] cursor-grab active:cursor-grabbing touch-none select-none shrink-0"
        >
          <div className="w-10 h-1 rounded-full bg-slate-500/45 mx-auto mt-2.5 sm:hidden absolute top-0 left-1/2 -translate-x-1/2 z-10" />
          <canvas ref={canvasRef} className="block w-full h-full" />

          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 z-10 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-full bg-black/45 hover:bg-[#ff2a3c] text-white transition-colors cursor-pointer"
            aria-label={t('social.close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Identity + Bust Portrait + Metrics */}
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-3.5">
            <div className="relative shrink-0">
              <AvatarThumbnail
                outfit={player.outfit}
                username={player.username}
                variant="bust"
                className="w-16 h-16 rounded-full border-2 border-[#202633]"
              />
              {isOnline && (
                <span
                  className={`absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-[#0d0f14] ${
                    player.status === 'ingame' ? 'bg-[#00a2ff]' : 'bg-emerald-500'
                  }`}
                />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <h4 className="text-xl font-extrabold text-white truncate">{player.username}</h4>
                {isMe && (
                  <span className="text-xs font-semibold text-[#00a2ff] shrink-0">
                    · {t('social.youBadge')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white font-mono-num mt-0.5 cursor-pointer"
              >
                <span className="truncate max-w-[200px]">@{player.userId}</span>
                {copiedId ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Copy className="w-3 h-3 shrink-0" />
                )}
              </button>
            </div>
          </div>

          {/* Clean unboxed stats row */}
          <div className="grid grid-cols-4 gap-2 py-2.5 px-3 rounded-xl bg-[#141821] border border-[#202633] text-center font-mono-num">
            <div>
              <div className="text-[11px] text-slate-400">{t('social.level')}</div>
              <div className="text-sm font-bold text-white">{player.level}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">{t('social.score')}</div>
              <div className="text-sm font-bold text-amber-400">{player.score.toLocaleString()}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">{t('social.winsKills')}</div>
              <div className="text-sm font-bold text-[#00a2ff]">{player.kills || 0}</div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">{t('social.ping')}</div>
              <div className="text-sm font-bold text-emerald-400">{player.ping} ms</div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2.5 pt-1">
            {isMe ? (
              onCustomizeAvatar && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCustomizeAvatar();
                  }}
                  className="flex-1 py-2.5 px-4 bg-[#00a2ff] hover:bg-[#1ab0ff] text-white font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Shirt className="w-4 h-4" />
                  <span>{t('social.customizeAvatar')}</span>
                </button>
              )
            ) : isFriend ? (
              <button
                type="button"
                onClick={() => onRemoveFriend(player.userId)}
                className="flex-1 py-2.5 px-4 bg-[#ff2a3c]/15 hover:bg-[#ff2a3c]/25 border border-[#ff2a3c]/40 text-[#ff6b78] font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <UserMinus className="w-4 h-4" />
                <span>{t('social.removeFriendBtn')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAddFriend(player.userId, player.username, player.outfit)}
                className="flex-1 py-2.5 px-4 bg-[#00a2ff] hover:bg-[#1ab0ff] text-white font-bold rounded-xl transition-colors text-sm flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-[#00a2ff]/20"
              >
                <UserPlus className="w-4 h-4" />
                <span>{t('social.addFriendBtn')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 bg-[#141821] hover:bg-[#1d2230] border border-[#202633] text-slate-200 font-semibold rounded-xl transition-colors text-sm cursor-pointer"
            >
              {t('social.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
