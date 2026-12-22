import { getAssetObjectUrl } from '../storage/assetStore.ts';
import type { SurfaceSoundType } from './textureLibrary.ts';

/**
 * Pure Web Audio API procedural sound synthesizer for footsteps (per surface texture),
 * jump, landing thuds, and optional user-imported audio assets. Works 100% offline.
 */
class KoraSoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.6;
  private activeCustomAudios = new Set<HTMLAudioElement>();
  private ambientAudio: HTMLAudioElement | null = null;
  private activeAmbientAssetId: string | null = null;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.6);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.ambientAudio) {
      this.ambientAudio.muted = muted;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ambientAudio) {
      this.ambientAudio.volume = Math.max(0, Math.min(1, this.volume * 0.45));
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public playFootstep(surface: SurfaceSoundType = 'default') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const jitter = 0.9 + Math.random() * 0.22;
    const baseGain = this.volume * 0.24;

    if (surface === 'grass') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150 * jitter, now);
      filter.Q.setValueAtTime(1.1, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(baseGain * 0.9, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(now, Math.random() * 0.2, 0.13);
    } else if (surface === 'wood') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(88 * jitter, now + 0.07);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain * 1.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);

      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(620 * jitter, now);
      bp.Q.setValueAtTime(3.2, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(baseGain * 0.55, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      src.connect(bp).connect(nGain).connect(ctx.destination);
      src.start(now, Math.random() * 0.2, 0.065);
    } else if (surface === 'metal') {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(520 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(240 * jitter, now + 0.065);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1850 * jitter, now);
      hp.Q.setValueAtTime(4.5, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain * 0.72, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(hp).connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.125);
    } else if (surface === 'sand') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2200 * jitter, now);
      bp.Q.setValueAtTime(0.9, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(baseGain * 0.7, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      src.connect(bp).connect(gain).connect(ctx.destination);
      src.start(now, Math.random() * 0.2, 0.14);
    } else if (surface === 'water') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.setValueAtTime(580 * jitter, now);
      lp.frequency.exponentialRampToValueAtTime(1450 * jitter, now + 0.12);
      lp.Q.setValueAtTime(2.0, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(baseGain * 0.85, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      src.connect(lp).connect(gain).connect(ctx.destination);
      src.start(now, Math.random() * 0.2, 0.18);
    } else if (surface === 'glass') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2200 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(1350 * jitter, now + 0.045);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain * 0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    } else if (surface === 'concrete' || surface === 'brick') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime((surface === 'brick' ? 980 : 820) * jitter, now);
      bp.Q.setValueAtTime(1.8, now);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain * 0.95, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      src.connect(bp).connect(gain).connect(ctx.destination);
      src.start(now, Math.random() * 0.2, 0.08);
    } else {
      // Classic clean light tap for studs / plastic / default
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(155 * jitter, now);
      osc.frequency.exponentialRampToValueAtTime(72 * jitter, now + 0.05);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(baseGain * 0.78, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }
  }

  public playJump(isDouble = false, customAudioAssetId?: string) {
    if (customAudioAssetId && !this.muted) {
      this.playCustomAsset(customAudioAssetId, 0.75);
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const baseFreq = isDouble ? 290 : 210;
    const endFreq = isDouble ? 620 : 440;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(this.volume * 0.26, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playLand(impactSpeed: number, surface: SurfaceSoundType = 'default') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const intensity = Math.max(0.25, Math.min(1.0, Math.abs(impactSpeed) / 18));
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(surface === 'metal' ? 220 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.1);
    const oGain = ctx.createGain();
    oGain.gain.setValueAtTime(this.volume * 0.28 * intensity, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(oGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);

    this.playFootstep(surface);
  }

  public async playCustomAsset(assetId: string, volumeScale = 0.8) {
    if (this.muted) return;
    const url = await getAssetObjectUrl(assetId);
    if (!url) return;
    try {
      const audio = new Audio(url);
      audio.volume = Math.max(0, Math.min(1, this.volume * volumeScale));
      this.activeCustomAudios.add(audio);
      const cleanup = () => this.activeCustomAudios.delete(audio);
      audio.addEventListener('ended', cleanup);
      audio.addEventListener('error', cleanup);
      await audio.play();
    } catch {
      // Autoplay or decoding blocked
    }
  }

  public async startAmbientAsset(assetId?: string) {
    if (!assetId) {
      this.stopAmbient();
      return;
    }
    if (this.activeAmbientAssetId === assetId && this.ambientAudio) return;
    this.stopAmbient();
    const url = await getAssetObjectUrl(assetId);
    if (!url) return;
    try {
      const audio = new Audio(url);
      audio.loop = true;
      audio.muted = this.muted;
      audio.volume = Math.max(0, Math.min(1, this.volume * 0.45));
      this.ambientAudio = audio;
      this.activeAmbientAssetId = assetId;
      await audio.play();
    } catch {
      // Ignore autoplay restriction until user gesture
    }
  }

  public stopAmbient() {
    if (this.ambientAudio) {
      this.ambientAudio.pause();
      this.ambientAudio.currentTime = 0;
      this.ambientAudio = null;
      this.activeAmbientAssetId = null;
    }
  }

  public stopAllCustomAudio() {
    this.stopAmbient();
    for (const a of this.activeCustomAudios) {
      a.pause();
      a.currentTime = 0;
    }
    this.activeCustomAudios.clear();
  }
}

export const soundEngine = new KoraSoundEngine();
