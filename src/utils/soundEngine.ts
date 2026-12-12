// Studio-recorded 29-key mechanical keyboard & typewriter sprite audio engine.
// Uses three distinct MIT-licensed real physical keycap packs (Cherry MX Blue PBT for
// "olympia", Topre Purple Hybrid PBT for "ivory", Cherry MX Black PBT for "brass"),
// giving every letter (A-Z + full Arabic keyboard layout), Space, Backspace, and Enter
// its own authentic physical key sound with natural left-to-right stereo placement
// and zero synthetic white-noise puffs or sine-drop thumps.

import type { SoundProfile } from '../types';
import {
  computeKeyAcousticProfile,
  resolveSoundKeySlot,
  type KeyAcousticProfile,
} from './typewriter';

type PackName = SoundProfile; // 'olympia' | 'ivory' | 'brass'
type AuxName = 'bell' | 'return';
type AssetName = PackName | AuxName;
type FallbackName = 'key1' | 'key2' | 'key3' | 'space' | 'tick1' | 'bell' | 'return';

const ASSET_URLS: Record<AssetName, string> = {
  olympia: '/sounds/pack-olympia.mp3',
  ivory: '/sounds/pack-ivory.mp3',
  brass: '/sounds/pack-brass.mp3',
  bell: '/sounds/bell.mp3',
  return: '/sounds/return.mp3',
};

const FALLBACK_URLS: Record<FallbackName, string> = {
  key1: '/sounds/key1.mp3',
  key2: '/sounds/key2.mp3',
  key3: '/sounds/key3.mp3',
  space: '/sounds/space.mp3',
  tick1: '/sounds/tick1.mp3',
  bell: '/sounds/bell.mp3',
  return: '/sounds/return.mp3',
};

const ALL_ASSETS: readonly AssetName[] = ['olympia', 'ivory', 'brass', 'bell', 'return'];

// Uniform 29-slot sprite pack layout:
// 0..25 = KeyA..KeyZ, 26 = Space, 27 = Backspace (soft/warm), 28 = Enter
const STRIDE_SEC = 0.125;
const SLICE_LEN_SEC = 0.112;
const SPACE_SLOT = 26;
const BACKSPACE_SLOT = 27;
const ENTER_SLOT = 28;

const DEFAULT_ACOUSTIC: KeyAcousticProfile = {
  pitch: 1,
  brightness: 1,
  pan: 0,
  variant: 0,
  slot: 6,
};

const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function calibrateSpriteBaseOffset(decoded: AudioBuffer): number {
  const sr = decoded.sampleRate;
  const scanLimit = Math.min(decoded.length, Math.floor(sr * 0.045));
  if (scanLimit <= 0 || decoded.numberOfChannels <= 0) return 0;

  const data = decoded.getChannelData(0);
  for (let i = 0; i < scanLimit; i++) {
    if (Math.abs(data[i]) >= 0.04) {
      return Math.max(0, i / sr - 0.0012);
    }
  }
  return 0;
}

function trimAuxLeadingSilence(
  ctx: AudioContext,
  decoded: AudioBuffer,
  maxTailSec: number
): AudioBuffer {
  const numChannels = decoded.numberOfChannels;
  const len = decoded.length;
  const sr = decoded.sampleRate;
  if (len <= 0 || numChannels <= 0) return decoded;

  let peak = 0;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = decoded.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  if (peak < 0.0005) return decoded;

  const threshold = peak * 0.2;
  let firstHit = len;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = decoded.getChannelData(ch);
    for (let i = 0; i < firstHit; i++) {
      if (Math.abs(data[i]) >= threshold) {
        firstHit = i;
        break;
      }
    }
  }

  const leadPad = Math.floor(sr * 0.0012);
  const startIdx = Math.max(0, firstHit - leadPad);
  const maxSamples = Math.floor(sr * maxTailSec);
  const outLen = Math.max(1, Math.min(len - startIdx, maxSamples));

  const trimmed = ctx.createBuffer(numChannels, outLen, sr);
  const fadeInSamples = Math.min(outLen, Math.max(1, Math.floor(sr * 0.0006)));
  const fadeOutSamples = Math.min(outLen, Math.max(1, Math.floor(sr * 0.008)));

  for (let ch = 0; ch < numChannels; ch++) {
    const src = decoded.getChannelData(ch);
    const dst = trimmed.getChannelData(ch);
    for (let i = 0; i < outLen; i++) {
      let s = src[startIdx + i];
      if (i < fadeInSamples) {
        s *= i / fadeInSamples;
      }
      const tailRemaining = outLen - 1 - i;
      if (tailRemaining < fadeOutSamples) {
        s *= tailRemaining / fadeOutSamples;
      }
      dst[i] = s;
    }
  }
  return trimmed;
}

type WebKitAudioState = AudioContextState | 'interrupted';

function getCtxState(ctx: AudioContext | null): WebKitAudioState | 'none' {
  if (!ctx) return 'none';
  return ctx.state as WebKitAudioState;
}

class TypewriterSoundEngine {
  private ctx: AudioContext | null = null;
  private outNode: AudioNode | null = null;
  private rawBytes = new Map<AssetName, ArrayBuffer>();
  private buffers = new Map<AssetName, AudioBuffer>();
  private spriteBaseOffsets = new Map<PackName, number>();
  private loadingStarted = false;
  private fetchPromise: Promise<void> | null = null;
  private decodePromise: Promise<void> | null = null;
  private resumePromise: Promise<boolean> | null = null;
  private htmlUnlocked = false;
  private silentAudioEl: HTMLAudioElement | null = null;
  private audioSessionWatched = false;
  private needsRecovery = false;
  private contextGeneration = 0;
  private livenessTimer: number | null = null;
  private livenessCtx: AudioContext | null = null;
  private livenessStartAudioTime = 0;
  private livenessStartedAt = 0;
  private tickCount = 0;
  private testTimers: number[] = [];
  private profile: SoundProfile = 'olympia';

  public setProfile(profile: SoundProfile): void {
    this.profile = profile;
    if (this.ctx && this.ctx.state !== 'closed' && !this.buffers.has(profile)) {
      void this.decodeCachedRawBytes();
    }
  }

  public getProfile(): SoundProfile {
    return this.profile;
  }

  private configureAudioSession(forceReset = false): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as Navigator & {
        audioSession?: {
          type: string;
          state?: string;
          addEventListener?: (type: string, listener: () => void) => void;
        };
      };
      const session = nav.audioSession;
      if (!session) return;

      if (!this.audioSessionWatched && typeof session.addEventListener === 'function') {
        this.audioSessionWatched = true;
        session.addEventListener('statechange', () => {
          const st = session.state;
          if (st === 'interrupted' || st === 'inactive') {
            this.needsRecovery = true;
            this.htmlUnlocked = false;
          }
        });
      }

      if (forceReset) {
        // Cycling ambient -> playback forces WebKit's AudioSessionManager to re-claim AVAudioSession after another app used audio
        try {
          session.type = 'ambient';
        } catch {
          // ignore
        }
      }
      if (session.type !== 'playback') {
        session.type = 'playback';
      }
    } catch {
      // Ignore browsers without AudioSession API
    }
  }

  private clearLivenessCheck(): void {
    if (this.livenessTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.livenessTimer);
    }
    this.livenessTimer = null;
    this.livenessCtx = null;
    this.livenessStartAudioTime = 0;
    this.livenessStartedAt = 0;
  }

  private resetDeadContext(): void {
    const oldCtx = this.ctx;
    this.contextGeneration += 1;
    this.clearLivenessCheck();
    this.ctx = null;
    this.outNode = null;
    this.buffers.clear();
    this.spriteBaseOffsets.clear();
    this.loadingStarted = false;
    this.decodePromise = null;
    this.resumePromise = null;
    if (oldCtx && oldCtx.state !== 'closed') {
      try {
        void oldCtx.close().catch(() => {});
      } catch {
        // ignore close failure
      }
    }
  }

  private recycleContext(): AudioContext | null {
    this.resetDeadContext();
    this.htmlUnlocked = false;
    this.configureAudioSession(true);
    this.kickSilentHtmlAudio(true);
    const freshCtx = this.createGraphContext();
    if (freshCtx) {
      this.kickWebAudioSilentNode(freshCtx);
      if (freshCtx.state !== 'running') {
        void this.resumeContext();
      }
      if (this.rawBytes.size > 0) {
        void this.decodeCachedRawBytes();
      }
      if (!this.loadingStarted) {
        this.loadingStarted = true;
        void this.preloadBuffers();
      }
      this.scheduleLivenessCheck(freshCtx);
    }
    return freshCtx;
  }

  private scheduleLivenessCheck(ctx: AudioContext): void {
    if (typeof window === 'undefined') return;
    if (this.livenessCtx === ctx && this.livenessTimer !== null) return;
    this.clearLivenessCheck();
    this.livenessCtx = ctx;
    this.livenessStartAudioTime = ctx.currentTime;
    this.livenessStartedAt = performance.now();

    const generation = this.contextGeneration;
    this.livenessTimer = window.setTimeout(() => {
      this.livenessTimer = null;
      if (this.contextGeneration !== generation || this.ctx !== ctx) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;

      const state = getCtxState(ctx);
      const advanced = ctx.currentTime > this.livenessStartAudioTime + 0.004;
      if (state === 'running' && advanced) {
        this.needsRecovery = false;
        this.livenessCtx = null;
        return;
      }

      // AudioContext reported running (or stayed suspended/interrupted) with a frozen hardware clock — drop it so the next gesture builds a clean graph synchronously
      this.needsRecovery = true;
      this.htmlUnlocked = false;
      this.resetDeadContext();
    }, 180);
  }

  private hasFrozenClockNow(ctx: AudioContext): boolean {
    if (!this.needsRecovery) return false;
    if (this.livenessCtx !== ctx || this.livenessStartedAt <= 0) return false;
    if (performance.now() - this.livenessStartedAt < 180) return false;
    return ctx.currentTime <= this.livenessStartAudioTime + 0.004;
  }

  public handlePageHide(): void {
    this.needsRecovery = true;
    this.htmlUnlocked = false;
    this.clearLivenessCheck();
    this.resumePromise = null;
  }

  public handlePageVisible(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) return;

    const state = getCtxState(this.ctx);
    if (state === 'closed') {
      this.needsRecovery = true;
      this.resetDeadContext();
      return;
    }

    this.configureAudioSession(false);
    if (state === 'suspended') {
      void this.resumeContext();
    }
  }

  private playHtmlFallback(name: FallbackName, volume = 0.45): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    try {
      const el = new Audio(FALLBACK_URLS[name]);
      el.setAttribute('playsinline', '');
      el.volume = Math.max(0.05, Math.min(1, volume));
      void el.play().catch(() => {});
    } catch {
      // Ignore HTMLAudio fallback failures
    }
  }

  private kickSilentHtmlAudio(force = false): void {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
    if (this.htmlUnlocked && !force) return;
    this.htmlUnlocked = true;
    try {
      if (!this.silentAudioEl) {
        const el = new Audio(SILENT_WAV_DATA_URI);
        el.setAttribute('playsinline', '');
        el.preload = 'auto';
        el.volume = 0.01;
        this.silentAudioEl = el;
      }
      this.silentAudioEl.currentTime = 0;
      void this.silentAudioEl.play().catch(() => {
        this.htmlUnlocked = false;
      });
    } catch {
      this.htmlUnlocked = false;
    }
  }

  private createGraphContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const state = getCtxState(this.ctx);
    if (this.ctx && (state === 'closed' || state === 'interrupted')) {
      this.resetDeadContext();
    }
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.configureAudioSession(false);
      const ctx = new AudioCtx();
      this.ctx = ctx;

      ctx.addEventListener('statechange', () => {
        if (this.ctx !== ctx) return;
        const nextState = getCtxState(ctx);
        if (nextState === 'interrupted' || nextState === 'suspended') {
          this.needsRecovery = true;
          this.htmlUnlocked = false;
        } else if (nextState === 'closed') {
          this.needsRecovery = true;
          this.htmlUnlocked = false;
          this.resetDeadContext();
        }
      });

      // Transparent protective limiter prevents clipping during rapid typing
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-8, ctx.currentTime);
      compressor.knee.setValueAtTime(10, ctx.currentTime);
      compressor.ratio.setValueAtTime(2.5, ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, ctx.currentTime);
      compressor.release.setValueAtTime(0.05, ctx.currentTime);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.95, ctx.currentTime);

      compressor.connect(master);
      master.connect(ctx.destination);
      this.outNode = compressor;
    }
    return this.ctx;
  }

  private kickWebAudioSilentNode(ctx: AudioContext): void {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore silent buffer kick errors
    }
  }

  private resumeContext(): Promise<boolean> {
    if (!this.ctx) return Promise.resolve(false);
    const state = getCtxState(this.ctx);
    if (state === 'closed' || state === 'interrupted') return Promise.resolve(false);
    if (state === 'running') return Promise.resolve(true);
    if (this.resumePromise) return this.resumePromise;

    this.configureAudioSession(this.needsRecovery);
    const targetCtx = this.ctx;
    const generation = this.contextGeneration;

    const guardedResume = new Promise<boolean>((resolve) => {
      let finished = false;
      const done = (ok: boolean) => {
        if (finished) return;
        finished = true;
        if (typeof window !== 'undefined') {
          window.clearTimeout(timeoutId);
        }
        if (this.contextGeneration === generation && this.resumePromise === guardedResume) {
          this.resumePromise = null;
        }
        resolve(ok);
      };

      // Never let a stalled iOS WebKit ctx.resume() promise hang forever and block future user gestures
      const timeoutId =
        typeof window !== 'undefined'
          ? window.setTimeout(() => {
              done(getCtxState(targetCtx) === 'running');
            }, 280)
          : 0;

      try {
        targetCtx
          .resume()
          .then(() => done(getCtxState(targetCtx) === 'running'))
          .catch(() => done(getCtxState(targetCtx) === 'running'));
      } catch {
        done(false);
      }
    });

    this.resumePromise = guardedResume;
    return guardedResume;
  }

  private ensureGraph(fromGesture = false): { ctx: AudioContext; out: AudioNode } | null {
    let recycled = false;
    const existingState = getCtxState(this.ctx);
    if (
      this.ctx &&
      (existingState === 'interrupted' ||
        existingState === 'closed' ||
        this.hasFrozenClockNow(this.ctx))
    ) {
      if (fromGesture) {
        this.recycleContext();
        recycled = true;
      } else {
        this.resetDeadContext();
      }
    }

    const ctx = this.createGraphContext();
    if (!ctx) return null;

    if (fromGesture && !recycled) {
      if (this.needsRecovery) {
        this.configureAudioSession(true);
        this.kickSilentHtmlAudio(true);
      } else if (!this.htmlUnlocked) {
        this.kickSilentHtmlAudio(false);
      }
    }

    const state = getCtxState(ctx);
    if (state !== 'running') {
      this.kickWebAudioSilentNode(ctx);
      void this.resumeContext();
    } else if (this.needsRecovery) {
      this.kickWebAudioSilentNode(ctx);
      this.scheduleLivenessCheck(ctx);
    }

    if (this.rawBytes.size > 0 && this.buffers.size < ALL_ASSETS.length) {
      void this.decodeCachedRawBytes();
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.preloadBuffers();
    } else if (this.rawBytes.size < ALL_ASSETS.length) {
      void this.preloadBuffers();
    }

    if (!this.outNode) return null;
    return { ctx, out: this.outNode };
  }

  private runWhenReady(
    fn: (ctx: AudioContext, out: AudioNode) => void,
    fallbackName?: FallbackName,
    fallbackVol = 0.42,
    fromGesture = true
  ): void {
    const graph = this.ensureGraph(fromGesture);
    if (!graph) {
      if (fallbackName) this.playHtmlFallback(fallbackName, fallbackVol);
      return;
    }
    if (getCtxState(graph.ctx) === 'running') {
      fn(graph.ctx, graph.out);
      return;
    }

    const requestedAt = performance.now();
    let settled = false;
    const fallbackTimer =
      typeof window !== 'undefined' && fallbackName
        ? window.setTimeout(() => {
            if (settled) return;
            settled = true;
            this.playHtmlFallback(fallbackName, fallbackVol);
          }, 110)
        : null;

    void this.resumeContext().then((isRunning) => {
      if (settled) return;
      settled = true;
      if (fallbackTimer !== null && typeof window !== 'undefined') {
        window.clearTimeout(fallbackTimer);
      }
      if (performance.now() - requestedAt > 350) return;
      if (isRunning) {
        const fresh = this.ensureGraph(false);
        if (fresh && getCtxState(fresh.ctx) === 'running') {
          fn(fresh.ctx, fresh.out);
          return;
        }
      }
      if (fallbackName) {
        this.playHtmlFallback(fallbackName, fallbackVol);
      }
    });
  }

  private async fetchSingleAsset(name: AssetName): Promise<void> {
    if (this.rawBytes.has(name)) return;
    try {
      const res = await fetch(ASSET_URLS[name]);
      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || contentType.includes('text/html')) return;
      const arr = await res.arrayBuffer();
      if (arr.byteLength > 0) {
        this.rawBytes.set(name, arr);
      }
    } catch {
      // Ignore network fetch error; fallback remains available
    }
  }

  private fetchAllRawBytes(): Promise<void> {
    if (this.fetchPromise) return this.fetchPromise;
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return Promise.resolve();
    }
    if (this.rawBytes.size >= ALL_ASSETS.length) {
      return Promise.resolve();
    }

    const priority: AssetName[] = [
      this.profile,
      'bell',
      'return',
      ...ALL_ASSETS.filter((n) => n !== this.profile && n !== 'bell' && n !== 'return'),
    ];

    this.fetchPromise = Promise.all(priority.map((name) => this.fetchSingleAsset(name)))
      .then(() => undefined)
      .finally(() => {
        if (this.rawBytes.size < ALL_ASSETS.length) {
          this.fetchPromise = null;
        }
      });
    return this.fetchPromise;
  }

  private async decodeSingleAsset(
    ctx: AudioContext,
    name: AssetName,
    generation: number
  ): Promise<void> {
    if (this.buffers.has(name)) return;
    if (
      this.contextGeneration !== generation ||
      this.ctx !== ctx ||
      getCtxState(ctx) === 'closed'
    ) {
      return;
    }
    const raw = this.rawBytes.get(name);
    if (!raw) return;
    try {
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      if (
        this.contextGeneration !== generation ||
        this.ctx !== ctx ||
        getCtxState(ctx) === 'closed'
      ) {
        return;
      }
      if (name === 'bell') {
        this.buffers.set(name, trimAuxLeadingSilence(ctx, decoded, 1.25));
      } else if (name === 'return') {
        this.buffers.set(name, trimAuxLeadingSilence(ctx, decoded, 0.22));
      } else {
        this.spriteBaseOffsets.set(name, calibrateSpriteBaseOffset(decoded));
        this.buffers.set(name, decoded);
      }
    } catch {
      // Ignore decode failures for individual assets
    }
  }

  private decodeCachedRawBytes(): Promise<void> {
    if (!this.ctx || this.ctx.state === 'closed') return Promise.resolve();
    if (this.buffers.size >= ALL_ASSETS.length) return Promise.resolve();
    if (this.decodePromise) return this.decodePromise;

    const ctx = this.ctx;
    const generation = this.contextGeneration;
    const activePack = this.profile;
    const remaining = ALL_ASSETS.filter(
      (n) => n !== activePack && n !== 'bell' && n !== 'return'
    );

    const pendingPromise = Promise.all([
      this.decodeSingleAsset(ctx, activePack, generation),
      this.decodeSingleAsset(ctx, 'bell', generation),
      this.decodeSingleAsset(ctx, 'return', generation),
    ])
      .then(() => Promise.all(remaining.map((name) => this.decodeSingleAsset(ctx, name, generation))))
      .then(() => undefined)
      .finally(() => {
        if (this.decodePromise === pendingPromise) {
          this.decodePromise = null;
        }
      });
    this.decodePromise = pendingPromise;
    return pendingPromise;
  }

  public preloadBuffers(): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return Promise.resolve();
    }
    if (this.buffers.size >= ALL_ASSETS.length) {
      return Promise.resolve();
    }
    return this.fetchAllRawBytes().then(() => {
      if (this.ctx) {
        return this.decodeCachedRawBytes();
      }
      return undefined;
    });
  }

  public getLoadedSampleNames(): AssetName[] {
    return Array.from(this.buffers.keys());
  }

  public getEngineDiagnostics(): {
    ctxState: WebKitAudioState | 'none';
    rawBytesCount: number;
    loadedBuffers: AssetName[];
    baseOffsetsMs: Partial<Record<PackName, number>>;
    profile: SoundProfile;
  } {
    const baseOffsetsMs: Partial<Record<PackName, number>> = {};
    for (const [k, v] of this.spriteBaseOffsets.entries()) {
      baseOffsetsMs[k] = Number((v * 1000).toFixed(2));
    }
    return {
      ctxState: getCtxState(this.ctx),
      rawBytesCount: this.rawBytes.size,
      loadedBuffers: this.getLoadedSampleNames(),
      baseOffsetsMs,
      profile: this.profile,
    };
  }

  private getActivePackBuffer(): { pack: PackName; buffer: AudioBuffer } | null {
    const preferred = this.buffers.get(this.profile);
    if (preferred) {
      return { pack: this.profile, buffer: preferred };
    }
    for (const alt of ['olympia', 'ivory', 'brass'] as const) {
      const buf = this.buffers.get(alt);
      if (buf) return { pack: alt, buffer: buf };
    }
    return null;
  }

  private routeDestination(
    ctx: AudioContext,
    out: AudioNode,
    pan: number
  ): AudioNode {
    if (Math.abs(pan) < 0.02 || typeof ctx.createStereoPanner !== 'function') {
      return out;
    }
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-0.28, Math.min(0.28, pan)), ctx.currentTime);
    panner.connect(out);
    return panner;
  }

  private playSpriteSlot(
    ctx: AudioContext,
    dest: AudioNode,
    slot: number,
    startTime: number,
    gainLevel: number,
    rateMultiplier: number,
    options?: {
      highpassHz?: number;
      lowpassHz?: number;
      midHz?: number;
      midGainDb?: number;
    }
  ): boolean {
    const resolved = this.getActivePackBuffer();
    if (!resolved) return false;

    const { pack, buffer } = resolved;
    const baseOffset = this.spriteBaseOffsets.get(pack) ?? 0;
    const clampedSlot = Math.max(0, Math.min(ENTER_SLOT, Math.floor(slot)));
    const rawOffset = baseOffset + clampedSlot * STRIDE_SEC;
    const offset = Math.min(Math.max(0, rawOffset), Math.max(0, buffer.duration - 0.02));
    const sliceDuration = Math.max(0.015, Math.min(SLICE_LEN_SEC, buffer.duration - offset));

    const safeRate = Number.isFinite(rateMultiplier)
      ? Math.max(0.88, Math.min(1.12, rateMultiplier))
      : 1;
    const safeGain = Number.isFinite(gainLevel) ? Math.max(0.02, Math.min(1.25, gainLevel)) : 0.72;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.setValueAtTime(safeRate, startTime);

    let tailNode: AudioNode = src;

    const hpHz = options?.highpassHz ?? 70;
    if (hpHz > 20) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(hpHz, startTime);
      tailNode.connect(hp);
      tailNode = hp;
    }

    if (options?.midHz && options.midGainDb) {
      const mid = ctx.createBiquadFilter();
      mid.type = 'peaking';
      mid.frequency.setValueAtTime(options.midHz, startTime);
      mid.Q.setValueAtTime(0.85, startTime);
      mid.gain.setValueAtTime(options.midGainDb, startTime);
      tailNode.connect(mid);
      tailNode = mid;
    }

    if (options?.lowpassHz && options.lowpassHz < 12000) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(options.lowpassHz, startTime);
      lp.Q.setValueAtTime(0.65, startTime);
      tailNode.connect(lp);
      tailNode = lp;
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(safeGain, startTime + 0.0012);
    const fadeStart = startTime + Math.max(0.01, sliceDuration - 0.012);
    gain.gain.setValueAtTime(safeGain, fadeStart);
    gain.gain.exponentialRampToValueAtTime(0.0004, startTime + sliceDuration);

    tailNode.connect(gain);
    gain.connect(dest);
    src.start(startTime, offset, sliceDuration + 0.004);
    return true;
  }

  public playKeyStrike(
    isSpace = false,
    acoustic: KeyAcousticProfile = DEFAULT_ACOUSTIC
  ): void {
    const safePitch = Number.isFinite(acoustic.pitch) ? acoustic.pitch : 1;
    const safePan = Number.isFinite(acoustic.pan) ? acoustic.pan : 0;
    const rawSlot = Number.isFinite(acoustic.slot) ? acoustic.slot : DEFAULT_ACOUSTIC.slot;
    const targetSlot = isSpace ? SPACE_SLOT : Math.max(0, Math.min(25, rawSlot));

    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const dest = this.routeDestination(ctx, out, isSpace ? 0 : safePan);

        // Subtle organic strike variance keeps consecutive presses natural while preserving the studio switch tone
        const jitter = 0.985 + Math.random() * 0.03;
        const carriageRate = isSpace ? 1 : 0.98 + (safePitch - 1) * 0.32;
        const rate = Math.max(0.92, Math.min(1.08, carriageRate * jitter));

        const played =
          this.profile === 'ivory'
            ? this.playSpriteSlot(ctx, dest, targetSlot, now, isSpace ? 0.84 : 0.78, rate, {
                highpassHz: 65,
                lowpassHz: 7800,
              })
            : this.profile === 'brass'
              ? this.playSpriteSlot(ctx, dest, targetSlot, now, isSpace ? 0.84 : 0.78, rate, {
                  highpassHz: 65,
                  midHz: 1150,
                  midGainDb: 1.5,
                  lowpassHz: 9500,
                })
              : this.playSpriteSlot(ctx, dest, targetSlot, now, isSpace ? 0.78 : 0.72, rate, {
                  highpassHz: 75,
                });

        if (!played) {
          const fbNames: readonly FallbackName[] = ['key1', 'key2', 'key3'];
          const fb = isSpace ? 'space' : fbNames[targetSlot % 3];
          this.playHtmlFallback(fb, isSpace ? 0.42 : 0.36);
        }
      },
      isSpace ? 'space' : 'key1',
      isSpace ? 0.42 : 0.36
    );
  }

  public playBackspace(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const jitter = 0.98 + Math.random() * 0.04;
        const dest = this.routeDestination(ctx, out, 0.14);

        const gain = this.profile === 'ivory' ? 0.56 : this.profile === 'brass' ? 0.6 : 0.62;
        const lpHz = this.profile === 'brass' ? 3600 : 3200;

        // Soft, warm, calmer physical keycap back-step from dedicated studio slot 27
        const played = this.playSpriteSlot(
          ctx,
          dest,
          BACKSPACE_SLOT,
          now,
          gain,
          0.96 * jitter,
          {
            highpassHz: 80,
            midHz: 720,
            midGainDb: 1.5,
            lowpassHz: lpHz,
          }
        );

        if (!played) {
          this.playHtmlFallback('tick1', 0.32);
        }
      },
      'tick1',
      0.32
    );
  }

  public playRulerTick(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        this.tickCount += 1;
        const slot = this.tickCount % 2 === 0 ? BACKSPACE_SLOT : 9;
        const played = this.playSpriteSlot(ctx, out, slot, now, 0.22, 1.03, {
          highpassHz: 180,
          lowpassHz: 4800,
        });
        if (!played && this.buffers.size === 0) {
          this.playHtmlFallback('tick1', 0.16);
        }
      },
      undefined
    );
  }

  public playBell(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const bellBuf = this.buffers.get('bell');
        if (bellBuf) {
          const src = ctx.createBufferSource();
          src.buffer = bellBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(320, now);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.42, now);
          src.connect(hp);
          hp.connect(gain);
          gain.connect(out);
          src.start(now);
          return;
        }

        // Gentle metallic bell harmonic only when bell sample hasn't decoded yet
        for (const p of [
          { freq: 1940, amp: 0.08, decay: 0.58 },
          { freq: 3895, amp: 0.03, decay: 0.35 },
        ]) {
          const osc = ctx.createOscillator();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(p.freq, now);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(p.amp, now + 0.003);
          gain.gain.exponentialRampToValueAtTime(0.0004, now + p.decay);
          osc.connect(gain);
          gain.connect(out);
          osc.start(now);
          osc.stop(now + p.decay + 0.02);
        }
        if (this.buffers.size === 0) {
          this.playHtmlFallback('bell', 0.36);
        }
      },
      'bell',
      0.36
    );
  }

  public playArrivalChime(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const bellBuf = this.buffers.get('bell');
        if (bellBuf) {
          const src = ctx.createBufferSource();
          src.buffer = bellBuf;
          src.playbackRate.setValueAtTime(1.06, now);
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(420, now);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.24, now);
          src.connect(hp);
          hp.connect(gain);
          gain.connect(out);
          src.start(now);
          return;
        }
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1760, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.06, now + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.42);
        osc.connect(gain);
        gain.connect(out);
        osc.start(now);
        osc.stop(now + 0.45);
      },
      'bell',
      0.22,
      false
    );
  }

  public playCarriageReturn(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const playedEnter = this.playSpriteSlot(ctx, out, ENTER_SLOT, now, 0.78, 1.0, {
          highpassHz: 70,
        });

        const returnBuf = this.buffers.get('return');
        if (returnBuf) {
          const src = ctx.createBufferSource();
          src.buffer = returnBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(140, now + 0.015);
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(6500, now + 0.015);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.42, now + 0.015);
          src.connect(hp);
          hp.connect(lp);
          lp.connect(gain);
          gain.connect(out);
          src.start(now + 0.015);
        } else if (!playedEnter) {
          this.playHtmlFallback('return', 0.42);
        }
      },
      'return',
      0.42
    );
  }

  public playRemoteTick(): void {
    this.runWhenReady(
      (ctx, out) => {
        const now = ctx.currentTime;
        const slot = resolveSoundKeySlot('KeyK');
        this.playSpriteSlot(ctx, out, slot, now, 0.24, 1.02, {
          highpassHz: 140,
          lowpassHz: 4200,
        });
      },
      undefined,
      0.24,
      false
    );
  }

  public unlock(): void {
    const graph = this.ensureGraph(true);
    if (graph && getCtxState(graph.ctx) !== 'running') {
      this.kickWebAudioSilentNode(graph.ctx);
      void this.resumeContext();
    }
  }

  public playWelcomeKeyStrike(
    isSpace = false,
    acoustic: KeyAcousticProfile = DEFAULT_ACOUSTIC
  ): void {
    if (!this.ctx || getCtxState(this.ctx) !== 'running' || !this.outNode) return;
    this.playKeyStrike(isSpace, acoustic);
  }

  public playTestSequence(): void {
    if (typeof window === 'undefined') return;
    this.unlock();
    for (const id of this.testTimers) {
      window.clearTimeout(id);
    }
    this.testTimers = [];

    // Fire the opening strike synchronously inside the button-tap gesture so mobile/iOS WebKit unlocks reliably
    this.playKeyStrike(false, computeKeyAcousticProfile('KeyQ', 4));

    // Demonstrate distinct physical letter sounds, space, another key, soft backspace, and bell
    const events: { delay: number; run: () => void }[] = [
      { delay: 110, run: () => this.playKeyStrike(false, computeKeyAcousticProfile('KeyE', 5)) },
      { delay: 220, run: () => this.playKeyStrike(false, computeKeyAcousticProfile('KeyG', 6)) },
      { delay: 330, run: () => this.playKeyStrike(false, computeKeyAcousticProfile('KeyL', 7)) },
      { delay: 445, run: () => this.playKeyStrike(true) },
      { delay: 565, run: () => this.playKeyStrike(false, computeKeyAcousticProfile('KeyM', 9)) },
      { delay: 690, run: () => this.playBackspace() },
      { delay: 820, run: () => this.playBell() },
    ];
    for (const ev of events) {
      const id = window.setTimeout(ev.run, ev.delay);
      this.testTimers.push(id);
    }
  }
}

export const soundEngine = new TypewriterSoundEngine();
