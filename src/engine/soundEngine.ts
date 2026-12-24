import { getAssetObjectUrl } from '../storage/assetStore.ts';
import { resolveSoundByInput, type BuiltinSoundPresetId } from './assetIds.ts';
import type { SurfaceSoundType } from './textureLibrary.ts';

/**
 * Pure Web Audio API procedural foley & spatial-style sound synthesizer.
 * Features a subtle stereo convolution reverb tail, an underwater low-pass filter
 * bus, multi-layered material-aware footsteps, landings, jump whoosh, climb grip,
 * water splashes/swim strokes, collectible chimes, and optional custom audio assets.
 * Works 100% offline with zero external audio files.
 */
class KoraSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private underwaterFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.65;
  private underwater = false;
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
      const ctx = new AudioCtor();
      this.ctx = ctx;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = this.underwater ? 430 : 20000;
      filter.Q.value = this.underwater ? 1.4 : 0.7;

      const master = ctx.createGain();
      master.gain.value = 1.0;

      // Subtle procedural outdoor/room impulse response for natural depth
      const irLen = Math.floor(ctx.sampleRate * 0.55);
      const irBuf = ctx.createBuffer(2, irLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = irBuf.getChannelData(ch);
        for (let i = 0; i < irLen; i++) {
          const decay = Math.pow(1 - i / irLen, 3.2);
          d[i] = (Math.random() * 2 - 1) * decay * 0.35;
        }
      }
      const reverb = ctx.createConvolver();
      reverb.buffer = irBuf;
      const reverbSend = ctx.createGain();
      reverbSend.gain.value = 0.14;

      filter.connect(master);
      master.connect(ctx.destination);
      filter.connect(reverbSend);
      reverbSend.connect(reverb);
      reverb.connect(master);

      this.underwaterFilter = filter;
      this.masterGain = master;
      this.reverbNode = reverb;
      this.reverbSend = reverbSend;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuffer && this.ctx) {
      const len = Math.floor(this.ctx.sampleRate * 0.8);
      const white = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const wData = white.getChannelData(0);
      const pink = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const pData = pink.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i += 1) {
        const wn = Math.random() * 2 - 1;
        wData[i] = wn;
        b0 = 0.99886 * b0 + wn * 0.0555179;
        b1 = 0.99332 * b1 + wn * 0.0750759;
        b2 = 0.96900 * b2 + wn * 0.1538520;
        b3 = 0.86650 * b3 + wn * 0.3104856;
        b4 = 0.55000 * b4 + wn * 0.5329522;
        b5 = -0.7616 * b5 - wn * 0.0168980;
        pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11));
        b6 = wn * 0.115926;
      }
      this.noiseBuffer = white;
      this.pinkNoiseBuffer = pink;
    }
    return this.ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.underwaterFilter || ctx.destination;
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
    this.volume = Math.max(0, Math.min(2, vol));
    if (this.ambientAudio) {
      this.ambientAudio.volume = Math.max(0, Math.min(1, this.volume * 0.42));
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setUnderwater(submerged: boolean) {
    if (this.underwater === submerged) return;
    this.underwater = submerged;
    if (this.ctx && this.underwaterFilter) {
      const now = this.ctx.currentTime;
      this.underwaterFilter.frequency.cancelScheduledValues(now);
      this.underwaterFilter.frequency.setTargetAtTime(submerged ? 430 : 20000, now, 0.08);
      this.underwaterFilter.Q.setTargetAtTime(submerged ? 1.6 : 0.7, now, 0.08);
      if (this.reverbSend) {
        this.reverbSend.gain.setTargetAtTime(submerged ? 0.34 : 0.14, now, 0.1);
      }
    }
  }

  private spawnNoiseBurst(
    ctx: AudioContext,
    buf: AudioBuffer,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    peakGain: number,
    attack: number,
    duration: number
  ) {
    const now = ctx.currentTime;
    const out = this.getOutputNode(ctx);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    if (Math.abs(freqEnd - freqStart) > 5) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    filter.Q.setValueAtTime(q, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + attack);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    src.connect(filter).connect(gain).connect(out);
    const offset = Math.random() * Math.max(0.05, buf.duration - duration - 0.05);
    src.start(now, offset, duration + 0.03);
  }

  private spawnBodyTone(
    ctx: AudioContext,
    type: OscillatorType,
    freqStart: number,
    freqEnd: number,
    peakGain: number,
    duration: number,
    delay = 0
  ) {
    const now = ctx.currentTime + delay;
    const out = this.getOutputNode(ctx);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), now + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(Math.max(0.001, peakGain), now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playFootstep(surface: SurfaceSoundType = 'default', intensity = 1.0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.pinkNoiseBuffer) return;

    const jitter = 0.88 + Math.random() * 0.24;
    const g = Math.min(1.5, this.volume) * 0.25 * Math.max(0.35, Math.min(1.4, intensity));

    if (surface === 'grass') {
      // Soft rustle + damp earth thump
      this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 1450 * jitter, 980 * jitter, 0.9, g * 0.85, 0.014, 0.13);
      this.spawnNoiseBurst(ctx, this.noiseBuffer, 'highpass', 3200 * jitter, 2400 * jitter, 0.7, g * 0.22, 0.012, 0.09);
      this.spawnBodyTone(ctx, 'sine', 95 * jitter, 46 * jitter, g * 0.42, 0.075);
    } else if (surface === 'wood') {
      // Hollow plank resonance + crisp heel tap
      this.spawnBodyTone(ctx, 'triangle', 215 * jitter, 82 * jitter, g * 0.95, 0.085);
      this.spawnBodyTone(ctx, 'sine', 420 * jitter, 185 * jitter, g * 0.35, 0.05);
      this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 880 * jitter, 520 * jitter, 2.8, g * 0.65, 0.006, 0.065);
    } else if (surface === 'metal') {
      // Metallic ring + bright impact transient
      this.spawnBodyTone(ctx, 'triangle', 580 * jitter, 310 * jitter, g * 0.45, 0.13);
      this.spawnBodyTone(ctx, 'sine', 1320 * jitter, 860 * jitter, g * 0.22, 0.16);
      this.spawnNoiseBurst(ctx, this.noiseBuffer, 'bandpass', 2400 * jitter, 1650 * jitter, 4.2, g * 0.65, 0.004, 0.085);
    } else if (surface === 'sand') {
      // Granular crunch
      this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 1950 * jitter, 1300 * jitter, 0.8, g * 0.75, 0.022, 0.16);
      this.spawnNoiseBurst(ctx, this.noiseBuffer, 'bandpass', 4200 * jitter, 3100 * jitter, 1.3, g * 0.26, 0.018, 0.12);
    } else if (surface === 'water') {
      this.playWaterSplash(0.42 * intensity);
    } else if (surface === 'glass') {
      // Crisp crystalline tap
      this.spawnBodyTone(ctx, 'sine', 2450 * jitter, 1480 * jitter, g * 0.28, 0.065);
      this.spawnBodyTone(ctx, 'sine', 3700 * jitter, 2600 * jitter, g * 0.15, 0.045);
      this.spawnNoiseBurst(ctx, this.noiseBuffer, 'highpass', 3800 * jitter, 3200 * jitter, 1.1, g * 0.25, 0.003, 0.035);
    } else if (surface === 'concrete' || surface === 'brick') {
      // Hard stone slap + subtle grit tail
      const f = surface === 'brick' ? 1120 : 860;
      this.spawnBodyTone(ctx, 'sine', 138 * jitter, 58 * jitter, g * 0.6, 0.06);
      this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', f * jitter, f * 0.6 * jitter, 1.9, g * 0.9, 0.004, 0.068);
      this.spawnNoiseBurst(ctx, this.noiseBuffer, 'highpass', 2600 * jitter, 1800 * jitter, 0.8, g * 0.2, 0.006, 0.055);
    } else {
      // Crisp plastic / stud block step with subtle heel & sole dual tap
      this.spawnBodyTone(ctx, 'sine', 175 * jitter, 68 * jitter, g * 0.72, 0.06);
      this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 1250 * jitter, 760 * jitter, 1.6, g * 0.36, 0.004, 0.048);
    }
  }

  public playClimbGrab() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const j = 0.9 + Math.random() * 0.22;
    const g = Math.min(1.5, this.volume) * 0.18;
    this.spawnNoiseBurst(ctx, this.noiseBuffer, 'bandpass', 1800 * j, 1200 * j, 3.0, g * 0.85, 0.004, 0.06);
    this.spawnBodyTone(ctx, 'triangle', 340 * j, 165 * j, g * 0.55, 0.055);
  }

  public playWaterSplash(intensity = 0.8) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || !this.pinkNoiseBuffer) return;
    const s = Math.max(0.25, Math.min(1.5, intensity));
    const g = Math.min(1.5, this.volume) * 0.32 * s;
    const j = 0.86 + Math.random() * 0.28;
    // Deep plunge thump + foaming burst + trailing bubbles
    this.spawnBodyTone(ctx, 'sine', 165 * j, 58, g * 0.7, 0.16);
    this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 540 * j, 1950 * j, 1.3, g * 1.15, 0.015, 0.32);
    this.spawnNoiseBurst(ctx, this.noiseBuffer, 'highpass', 1600 * j, 2800 * j, 0.8, g * 0.42, 0.02, 0.24);
    for (let i = 0; i < 3; i++) {
      const bf = (320 + Math.random() * 440) * j;
      this.spawnBodyTone(ctx, 'sine', bf, bf * 1.65, g * 0.14, 0.07, 0.05 + i * 0.055);
    }
  }

  public playSwimStroke() {
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkNoiseBuffer) return;
    const g = Math.min(1.5, this.volume) * 0.19;
    const j = 0.9 + Math.random() * 0.2;
    this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 380 * j, 860 * j, 1.4, g * 0.95, 0.06, 0.28);
    this.spawnBodyTone(ctx, 'sine', 240 * j, 410 * j, g * 0.12, 0.11, 0.05);
  }

  public playJump(isDouble = false, customAudioAssetId?: string) {
    if (customAudioAssetId && !this.muted) {
      this.playCustomAsset(customAudioAssetId, 0.75);
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const g = Math.min(1.5, this.volume) * 0.24;
    // Soft cloth/air whoosh + ground push-off thump (realistic, never a raw arcade beep)
    this.spawnNoiseBurst(
      ctx,
      this.pinkNoiseBuffer,
      'bandpass',
      isDouble ? 680 : 420,
      isDouble ? 1950 : 1280,
      1.1,
      g * 0.85,
      0.018,
      0.19
    );
    this.spawnBodyTone(ctx, 'sine', isDouble ? 185 : 138, isDouble ? 310 : 72, g * 0.55, 0.11);
    if (isDouble) {
      this.spawnBodyTone(ctx, 'triangle', 320, 480, g * 0.2, 0.09, 0.02);
    }
  }

  public playLand(impactSpeed: number, surface: SurfaceSoundType = 'default') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    const intensity = Math.max(0.28, Math.min(1.25, Math.abs(impactSpeed) / 16));
    const g = Math.min(1.5, this.volume) * 0.34 * intensity;

    // Low impact body weight + surface texture scuff
    if (surface === 'water') {
      this.playWaterSplash(intensity * 1.1);
      return;
    }
    this.spawnBodyTone(ctx, 'triangle', surface === 'metal' ? 240 : 118, 42, g * 0.9, 0.13);
    this.playFootstep(surface, intensity * 1.15);
  }

  public playCollect() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const g = Math.min(1.5, this.volume) * 0.18;
    this.spawnBodyTone(ctx, 'sine', 660, 660, g * 0.75, 0.14, 0);
    this.spawnBodyTone(ctx, 'sine', 990, 990, g * 0.85, 0.22, 0.055);
    this.spawnBodyTone(ctx, 'triangle', 1320, 1320, g * 0.32, 0.26, 0.11);
  }

  public playUiClick() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const g = Math.min(1.5, this.volume) * 0.08;
    this.spawnNoiseBurst(ctx, this.noiseBuffer, 'highpass', 2400, 1600, 1.0, g, 0.002, 0.025);
    this.spawnBodyTone(ctx, 'sine', 740, 520, g * 0.7, 0.03);
  }

  public playBuiltinPreset(preset: BuiltinSoundPresetId, volumeScale = 0.85, pitch = 1.0) {
    const prevVol = this.volume;
    const effVol = Math.max(0.05, Math.min(2, prevVol * volumeScale));
    const ctx = this.ensureContext();
    if (!ctx) return;

    const p = Math.max(0.35, Math.min(2.5, pitch));
    const g = effVol * 0.28;
    switch (preset) {
      case 'sfx_coin':
        this.spawnBodyTone(ctx, 'sine', 987 * p, 987 * p, g * 0.8, 0.08, 0);
        this.spawnBodyTone(ctx, 'sine', 1318 * p, 1318 * p, g * 0.9, 0.18, 0.06);
        break;
      case 'sfx_jump':
        this.playJump(false);
        break;
      case 'sfx_bounce':
        this.spawnBodyTone(ctx, 'sine', 160 * p, 540 * p, g * 0.95, 0.22);
        this.spawnBodyTone(ctx, 'triangle', 320 * p, 820 * p, g * 0.45, 0.18, 0.03);
        break;
      case 'sfx_splash':
        this.playWaterSplash(volumeScale);
        break;
      case 'sfx_win':
        this.spawnBodyTone(ctx, 'triangle', 523 * p, 523 * p, g * 0.7, 0.12, 0);
        this.spawnBodyTone(ctx, 'triangle', 659 * p, 659 * p, g * 0.75, 0.12, 0.09);
        this.spawnBodyTone(ctx, 'triangle', 784 * p, 784 * p, g * 0.8, 0.14, 0.18);
        this.spawnBodyTone(ctx, 'sine', 1046 * p, 1046 * p, g * 0.95, 0.34, 0.27);
        break;
      case 'sfx_laser':
        this.spawnBodyTone(ctx, 'sawtooth', 1480 * p, 240 * p, g * 0.65, 0.18);
        if (this.noiseBuffer) this.spawnNoiseBurst(ctx, this.noiseBuffer, 'bandpass', 2400, 600, 2.5, g * 0.35, 0.005, 0.12);
        break;
      case 'sfx_click':
        this.playUiClick();
        break;
      case 'sfx_fire':
        if (this.pinkNoiseBuffer) this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 420 * p, 920 * p, 1.2, g * 0.9, 0.04, 0.42);
        break;
      case 'sfx_wind':
        if (this.pinkNoiseBuffer) this.spawnNoiseBurst(ctx, this.pinkNoiseBuffer, 'bandpass', 260 * p, 640 * p, 2.0, g * 0.75, 0.08, 0.65);
        break;
      case 'sfx_step_metal':
        this.playFootstep('metal', volumeScale);
        break;
      case 'sfx_step_wood':
        this.playFootstep('wood', volumeScale);
        break;
      case 'sfx_step_grass':
        this.playFootstep('grass', volumeScale);
        break;
    }
  }

  public async playSoundByIdOrName(
    idOrName: string | number,
    opts?: { volume?: number; pitch?: number; loop?: boolean }
  ) {
    if (this.muted) return;
    const resolved = resolveSoundByInput(idOrName);
    const vol = opts?.volume ?? 0.85;
    const pitch = opts?.pitch ?? 1.0;
    if (!resolved) {
      // Fallback: if exact assetId passed directly
      if (typeof idOrName === 'string' && idOrName.startsWith('ast_audio_')) {
        await this.playCustomAsset(idOrName, vol, opts?.loop, pitch);
      }
      return;
    }
    if (resolved.builtinId) {
      this.playBuiltinPreset(resolved.builtinId, vol, pitch);
      return;
    }
    if (resolved.customAssetId) {
      await this.playCustomAsset(resolved.customAssetId, vol, opts?.loop, pitch);
    }
  }

  public stopSoundById(idOrName?: string | number) {
    if (!idOrName) {
      this.stopAllCustomAudio();
      return;
    }
    const raw = String(idOrName);
    for (const a of Array.from(this.activeCustomAudios)) {
      if (a.dataset.assetKey === raw || a.dataset.numericKey === raw) {
        a.pause();
        a.currentTime = 0;
        this.activeCustomAudios.delete(a);
      }
    }
  }

  public async playCustomAsset(assetId: string, volumeScale = 0.8, loop = false, pitch = 1.0) {
    if (this.muted) return;
    const url = await getAssetObjectUrl(assetId);
    if (!url) return;
    try {
      const audio = new Audio(url);
      audio.dataset.assetKey = assetId;
      audio.volume = Math.max(0, Math.min(1, this.volume * volumeScale));
      audio.loop = Boolean(loop);
      audio.playbackRate = Math.max(0.25, Math.min(3.0, pitch));
      this.activeCustomAudios.add(audio);
      const cleanup = () => this.activeCustomAudios.delete(audio);
      if (!loop) {
        audio.addEventListener('ended', cleanup);
      }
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
    const resolved = resolveSoundByInput(assetId);
    const targetAssetId = resolved?.customAssetId || assetId;
    const url = await getAssetObjectUrl(targetAssetId);
    if (!url) return;
    try {
      const audio = new Audio(url);
      audio.loop = true;
      audio.muted = this.muted;
      audio.volume = Math.max(0, Math.min(1, this.volume * 0.42));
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

export function playBuiltinPreset(
  preset: BuiltinSoundPresetId,
  opts?: { volume?: number; pitch?: number }
): void {
  soundEngine.playBuiltinPreset(preset, opts?.volume ?? 0.85, opts?.pitch ?? 1.0);
}

export function playSoundByIdOrName(
  idOrName: string | number,
  opts?: { volume?: number; pitch?: number; loop?: boolean }
): Promise<void> {
  return soundEngine.playSoundByIdOrName(idOrName, opts);
}
