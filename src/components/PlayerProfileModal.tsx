import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { LeaderboardEntry, AvatarOutfitConfig } from '../engine/types';
import { createPlayerAvatar } from '../engine/proceduralAssets';


interface PlayerProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  player: LeaderboardEntry | null;
  currentUserId: string;
  isFriend: boolean;
  onAddFriend: (userId: string, username: string, outfit?: AvatarOutfitConfig) => void;
  onRemoveFriend: (userId: string) => void;
}

export const PlayerProfileModal: React.FC<PlayerProfileModalProps> = ({
  isOpen,
  onClose,
  player,
  currentUserId,
  isFriend,
  onAddFriend,
  onRemoveFriend,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const avatarGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    if (!isOpen || !player || !canvasRef.current) return;

    const width = 240;
    const height = 280;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a24);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 1.4, 3.8);
    camera.lookAt(0, 1.1, 0);

    const renderer = new THREE.WebGLRenderer({
      canvas: canvasRef.current,
      antialias: true,
      alpha: false,
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    rendererRef.current = renderer;

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 1.2);
    dir.position.set(2, 4, 3);
    scene.add(dir);

    // Grid floor
    const grid = new THREE.GridHelper(6, 6, 0x4f46e5, 0x333344);
    grid.position.y = 0;
    scene.add(grid);

    // Create Avatar mesh
    const outfit: AvatarOutfitConfig = player.outfit || {
      name: 'Default',
      skinColor: '#fbcfe8',
      shirtPattern: 'hoodie',
      shirtColor: '#4f46e5',
      pantsColor: '#1e1b4b',
      faceStyle: 'classic',
      hatType: 'none',
      hatColor: '#000000',
      backAccessory: 'none',
      backColor: '#000000',
    };

    const rig = createPlayerAvatar(outfit);
    const avatarGroup = rig.root;
    avatarGroup.position.set(0, 0, 0);
    scene.add(avatarGroup);
    avatarGroupRef.current = avatarGroup;

    let animationId: number;
    let clock = new THREE.Clock();

    const animate = () => {
      animationId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      if (avatarGroupRef.current) {
        avatarGroupRef.current.rotation.y = t * 0.5;
      }
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      renderer.dispose();
    };
  }, [isOpen, player]);

  if (!isOpen || !player) return null;

  const isMe = player.userId === currentUserId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-neutral-900 border border-neutral-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-indigo-900/60 to-neutral-900 border-b border-neutral-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
            <h3 className="font-bold text-lg tracking-wide">Player Profile</h3>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-white p-1.5 rounded-lg hover:bg-neutral-800 transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Avatar Preview & Basic Info */}
          <div className="flex flex-col sm:flex-row items-center gap-6 bg-neutral-950/50 p-4 rounded-xl border border-neutral-800">
            <div className="relative rounded-xl overflow-hidden border border-neutral-700/80 bg-neutral-900 shadow-inner">
              <canvas ref={canvasRef} className="block" />
              <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/60 backdrop-blur-md rounded text-[10px] font-mono text-emerald-400">
                Lv. {player.level}
              </div>
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div>
                <h4 className="text-xl font-extrabold text-white flex items-center justify-center sm:justify-start space-x-2">
                  <span>{player.username}</span>
                  {isMe && (
                    <span className="text-xs bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded-full border border-indigo-500/30">
                      You
                    </span>
                  )}
                </h4>
                <p className="text-xs text-neutral-400 font-mono mt-0.5">ID: {player.userId}</p>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2">
                <div className="bg-neutral-900 p-2 rounded-lg border border-neutral-800">
                  <div className="text-[10px] text-neutral-400 uppercase tracking-wider">Score</div>
                  <div className="text-lg font-bold font-mono text-amber-400">{player.score.toLocaleString()}</div>
                </div>
                <div className="bg-neutral-900 p-2 rounded-lg border border-neutral-800">
                  <div className="text-[10px] text-neutral-400 uppercase tracking-wider">Ping</div>
                  <div className="text-lg font-bold font-mono text-emerald-400">{player.ping} ms</div>
                </div>
              </div>
            </div>
          </div>

          {/* Stats Details */}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="bg-neutral-950/40 p-3 rounded-xl border border-neutral-800 flex justify-between items-center">
              <span className="text-neutral-400">Kills / Wins</span>
              <span className="font-bold font-mono text-indigo-400">{player.kills || 0}</span>
            </div>
            <div className="bg-neutral-950/40 p-3 rounded-xl border border-neutral-800 flex justify-between items-center">
              <span className="text-neutral-400">Status</span>
              <span className="font-semibold text-emerald-400 capitalize">{player.status}</span>
            </div>
          </div>

          {/* Actions */}
          {!isMe && (
            <div className="flex space-x-3 pt-2">
              {isFriend ? (
                <button
                  onClick={() => onRemoveFriend(player.userId)}
                  className="flex-1 py-2.5 bg-red-600/20 hover:bg-red-600/30 border border-red-500/40 text-red-300 font-semibold rounded-xl transition-all text-sm flex items-center justify-center space-x-2"
                >
                  <span>👥 Remove Friend</span>
                </button>
              ) : (
                <button
                  onClick={() => onAddFriend(player.userId, player.username, player.outfit)}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-indigo-600/30 text-sm flex items-center justify-center space-x-2"
                >
                  <span>➕ Add Friend</span>
                </button>
              )}
              <button
                onClick={onClose}
                className="px-6 py-2.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-semibold rounded-xl transition-colors text-sm"
              >
                Close
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
