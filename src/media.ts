// Media store, procedural tone synthesis, waveform peaks, audio mixing, and browser file import
import { Clip, GEN_KINDS, GenKind, Id, Project, evaluateClipVolume, genKindName, projectDuration } from './model';
import { isNativeDesktop, transcodeFileToNativeProxy } from './nativeBridge';

export const SAMPLE_RATE = 48000;

export type MediaKind = 'Video' | 'Audio' | 'Image' | 'Gen' | 'Tone';

export interface MediaItem {
  id: Id;
  name: string;
  kind: MediaKind;
  genKind?: GenKind;
  duration: number;
  width: number;
  height: number;
  fps: number;
  audio: Float32Array | null;
  peaks: number[];
  bitmap?: ImageBitmap;
  videoEl?: HTMLVideoElement;
  objectUrl?: string;
  thumbDataUrl?: string;
  filmstrip?: string[];
  status: 'Ready' | 'Importing' | 'Failed';
  error?: string;
}

export function mediaKindLabel(kind: MediaKind): string {
  switch (kind) {
    case 'Video':
      return 'Vídeo';
    case 'Audio':
      return 'Audio';
    case 'Image':
      return 'Imagen';
    case 'Gen':
      return 'Generador';
    case 'Tone':
      return 'Generador de audio';
  }
}

export function isAudioOnly(item: MediaItem): boolean {
  return item.kind === 'Audio' || item.kind === 'Tone';
}

export function synthTone(hz: number, seconds: number): Float32Array {
  const n = Math.floor(seconds * SAMPLE_RATE);
  const v = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = 0.55 * (1.0 - Math.abs(Math.sin((t / seconds) * 2.0 * Math.PI)) * 0.4);
    const s =
      (Math.sin(t * hz * Math.PI * 2) * 0.5 +
        Math.sin(t * hz * 1.5 * Math.PI * 2) * 0.22 +
        Math.sin(t * hz * 2.01 * Math.PI * 2) * 0.12) *
      env *
      0.5;
    v[i * 2] = s;
    v[i * 2 + 1] = s * 0.96;
  }
  return v;
}

export function computePeaks(samples: Float32Array, buckets = 1200): number[] {
  if (samples.length === 0 || buckets <= 0) return [];
  const frames = Math.floor(samples.length / 2);
  const out = new Array<number>(buckets).fill(0);
  for (let i = 0; i < buckets; i++) {
    const a = Math.floor((frames * i) / buckets);
    const z = Math.max(a + 1, Math.floor((frames * (i + 1)) / buckets));
    let m = 0;
    const limit = Math.min(z, frames);
    for (let f = a; f < limit; f++) {
      const l = Math.abs(samples[f * 2]);
      const r = Math.abs(samples[f * 2 + 1]);
      if (l > m) m = l;
      if (r > m) m = r;
    }
    out[i] = Math.min(1, m);
  }
  return out;
}

export function createSeededMedia(): { items: MediaItem[]; nextId: Id } {
  const items: MediaItem[] = [];
  let nextId = 1;

  for (const g of GEN_KINDS) {
    items.push({
      id: nextId++,
      name: genKindName(g),
      kind: 'Gen',
      genKind: g,
      duration: 10.0,
      width: 1920,
      height: 1080,
      fps: 30,
      audio: null,
      peaks: [],
      status: 'Ready',
    });
  }

  const tones: [string, number][] = [
    ['Tono ambiental', 110],
    ['Seno 440', 440],
    ['Colchón', 220],
  ];
  for (const [name, hz] of tones) {
    const samples = synthTone(hz, 30.0);
    items.push({
      id: nextId++,
      name,
      kind: 'Tone',
      duration: 30.0,
      width: 0,
      height: 0,
      fps: 30,
      audio: samples,
      peaks: computePeaks(samples, 1200),
      status: 'Ready',
    });
  }

  return { items, nextId };
}

function mixClipInto(
  c: Clip,
  mediaMap: Map<Id, MediaItem>,
  out: Float32Array,
  windowStart = 0,
  parentOffset = 0,
  parentGain = 1,
): void {
  if (!c.enabled || c.muted || c.holdFrame) return;
  const spd = c.speed ?? 1;
  const rev = Boolean(c.reversed);
  const absStart = parentOffset + c.start;

  if (c.kind.type === 'compound') {
    const innerAll = [...c.kind.primary, ...c.kind.connected];
    const subDur = Math.max(0.01, c.kind.baseDur);
    const subBuf = new Float32Array((Math.floor(subDur * SAMPLE_RATE) + 1) * 2);
    for (const ic of innerAll) {
      mixClipInto(ic, mediaMap, subBuf, 0, 0, 1);
    }
    const subFrames = Math.floor(subBuf.length / 2);
    const outTotalFrames = Math.floor(out.length / 2);
    const clipStartF = Math.floor((absStart - windowStart) * SAMPLE_RATE);
    const clipEndF = Math.floor((absStart + c.dur - windowStart) * SAMPLE_RATE);
    const iStart = Math.max(0, clipStartF);
    const iEnd = Math.min(outTotalFrames, clipEndF);
    for (let dstF = iStart; dstF < iEnd; dstF++) {
      const local = dstF / SAMPLE_RATE + windowStart - absStart;
      const srcT = rev ? c.srcIn + (c.dur - local) * spd : c.srcIn + local * spd;
      const si = Math.floor(srcT * SAMPLE_RATE) * 2;
      if (si < 0 || si + 1 >= subFrames * 2) continue;
      let gain = c.volume * parentGain;
      if (c.fadeIn > 0 && local < c.fadeIn) gain *= local / c.fadeIn;
      if (c.fadeOut > 0 && local > c.dur - c.fadeOut) {
        gain *= Math.max(0, (c.dur - local) / c.fadeOut);
      }
      const di = dstF * 2;
      out[di] += subBuf[si] * gain;
      out[di + 1] += subBuf[si + 1] * gain;
    }
    return;
  }

  if (c.kind.type !== 'media') return;
  const item = mediaMap.get(c.kind.mediaId);
  if (!item?.audio) return;
  const samples = item.audio;
  const srcFrames = Math.floor(samples.length / 2);
  const outTotalFrames = Math.floor(out.length / 2);
  const clipStartF = Math.floor((absStart - windowStart) * SAMPLE_RATE);
  const clipEndF = Math.floor((absStart + c.dur - windowStart) * SAMPLE_RATE);
  const iStart = Math.max(0, clipStartF);
  const iEnd = Math.min(outTotalFrames, clipEndF);

  const hasVolKf = Boolean(c.keyframes?.volume && c.keyframes.volume.length > 0);
  for (let dstF = iStart; dstF < iEnd; dstF++) {
    const local = dstF / SAMPLE_RATE + windowStart - absStart;
    const srcT = rev ? c.srcIn + (c.dur - local) * spd : c.srcIn + local * spd;
    const sf = Math.floor(srcT * SAMPLE_RATE);
    if (sf < 0 || sf >= srcFrames) continue;
    const si = sf * 2;
    let gain = (hasVolKf ? evaluateClipVolume(c, local) : c.volume) * parentGain;
    if (c.fadeIn > 0 && local < c.fadeIn) {
      gain *= local / c.fadeIn;
    }
    if (c.fadeOut > 0 && local > c.dur - c.fadeOut) {
      gain *= Math.max(0, (c.dur - local) / c.fadeOut);
    }
    const di = dstF * 2;
    out[di] += samples[si] * gain;
    out[di + 1] += samples[si + 1] * gain;
  }
}

function clipHasDecodedAudio(c: Clip, mediaMap: Map<Id, MediaItem>): boolean {
  if (!c.enabled || c.muted || c.holdFrame) return false;
  if (c.kind.type === 'compound') {
    return (
      c.kind.primary.some((ic) => clipHasDecodedAudio(ic, mediaMap)) ||
      c.kind.connected.some((ic) => clipHasDecodedAudio(ic, mediaMap))
    );
  }
  if (c.kind.type !== 'media') return false;
  const item = mediaMap.get(c.kind.mediaId);
  return Boolean(item?.audio && item.audio.length >= 2);
}

export function mixAudio(
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  windowStart = 0,
  windowMaxDur?: number,
): Float32Array {
  const all = [...p.primary, ...p.connected];
  if (!all.some((c) => clipHasDecodedAudio(c, mediaMap))) {
    return new Float32Array(0);
  }
  const totalDur = projectDuration(p);
  const safeStart = Math.max(0, windowStart);
  const remaining = Math.max(0, totalDur - safeStart);
  const mixDur = windowMaxDur !== undefined ? Math.min(remaining, windowMaxDur) : remaining;
  if (mixDur <= 0) return new Float32Array(0);
  const frames = Math.floor(mixDur * SAMPLE_RATE) + 1;
  const out = new Float32Array(frames * 2);
  for (const c of all) {
    mixClipInto(c, mediaMap, out, safeStart);
  }
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.max(-1, Math.min(1, out[i]));
  }
  return out;
}

function sampleClipLevel(
  c: Clip,
  mediaMap: Map<Id, MediaItem>,
  t: number,
  outLR: [number, number],
  parentOffset = 0,
  parentGain = 1,
): void {
  if (!c.enabled || c.muted || c.holdFrame) return;
  const absStart = parentOffset + c.start;
  if (t < absStart || t >= absStart + c.dur) return;
  const local = t - absStart;
  const spd = c.speed ?? 1;
  const rev = Boolean(c.reversed);
  let gain = evaluateClipVolume(c, local) * parentGain;
  if (c.fadeIn > 0 && local < c.fadeIn) gain *= local / c.fadeIn;
  if (c.fadeOut > 0 && local > c.dur - c.fadeOut) {
    gain *= Math.max(0, (c.dur - local) / c.fadeOut);
  }
  const srcT = rev ? c.srcIn + (c.dur - local) * spd : c.srcIn + local * spd;

  if (c.kind.type === 'compound') {
    for (const ic of [...c.kind.primary, ...c.kind.connected]) {
      sampleClipLevel(ic, mediaMap, srcT, outLR, 0, gain);
    }
    return;
  }

  if (c.kind.type !== 'media') return;
  const item = mediaMap.get(c.kind.mediaId);
  if (!item?.audio || item.audio.length < 2) return;
  const frames = Math.floor(item.audio.length / 2);
  const center = Math.floor(srcT * SAMPLE_RATE);
  const halfWin = 512;
  const a = Math.max(0, center - halfWin);
  const b = Math.min(frames, center + halfWin);
  let peakL = 0;
  let peakR = 0;
  for (let f = a; f < b; f += 8) {
    const l = Math.abs(item.audio[f * 2]);
    const r = Math.abs(item.audio[f * 2 + 1]);
    if (l > peakL) peakL = l;
    if (r > peakR) peakR = r;
  }
  outLR[0] = Math.min(1, outLR[0] + peakL * gain);
  outLR[1] = Math.min(1, outLR[1] + peakR * gain);
}

export function sampleAudioLevels(
  p: Project,
  mediaMap: Map<Id, MediaItem>,
  t: number,
): [number, number] {
  const out: [number, number] = [0, 0];
  for (const c of [...p.primary, ...p.connected]) {
    sampleClipLevel(c, mediaMap, t, out);
  }
  return out;
}

export function encodeWavBlob(
  samples: Float32Array,
  channels = 2,
  targetSampleRate = SAMPLE_RATE,
): Blob {
  const safeChannels = channels === 1 ? 1 : 2;
  const safeRate = [44100, 48000, 96000].includes(targetSampleRate) ? targetSampleRate : SAMPLE_RATE;
  const srcFrames = Math.floor(samples.length / 2);
  const dstFrames =
    safeRate === SAMPLE_RATE
      ? srcFrames
      : Math.max(1, Math.round((srcFrames * safeRate) / SAMPLE_RATE));

  const dataLen = dstFrames * safeChannels * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, safeChannels, true);
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * safeChannels * 2, true);
  view.setUint16(32, safeChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);

  let offset = 44;
  const ratio = srcFrames > 0 ? SAMPLE_RATE / safeRate : 1;
  for (let i = 0; i < dstFrames; i++) {
    const srcPos = Math.min(Math.max(0, srcFrames - 1), i * ratio);
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(Math.max(0, srcFrames - 1), idx0 + 1);
    const frac = srcPos - idx0;

    const l =
      srcFrames === 0
        ? 0
        : samples[idx0 * 2] * (1 - frac) + samples[idx1 * 2] * frac;
    const r =
      srcFrames === 0
        ? 0
        : samples[idx0 * 2 + 1] * (1 - frac) + samples[idx1 * 2 + 1] * frac;

    if (safeChannels === 1) {
      const mono = (l + r) * 0.5;
      const v = Math.round(Math.max(-1, Math.min(1, mono)) * 32767);
      view.setInt16(offset, v, true);
      offset += 2;
    } else {
      const vl = Math.round(Math.max(-1, Math.min(1, l)) * 32767);
      const vr = Math.round(Math.max(-1, Math.min(1, r)) * 32767);
      view.setInt16(offset, vl, true);
      view.setInt16(offset + 2, vr, true);
      offset += 4;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function resampleToPcm16(
  samples: Float32Array,
  channels: number,
  targetSampleRate: number,
): Uint8Array {
  const safeChannels = channels === 1 ? 1 : 2;
  const safeRate = [44100, 48000, 96000].includes(targetSampleRate) ? targetSampleRate : SAMPLE_RATE;
  const srcFrames = Math.floor(samples.length / 2);
  const dstFrames =
    safeRate === SAMPLE_RATE
      ? srcFrames
      : Math.max(1, Math.round((srcFrames * safeRate) / SAMPLE_RATE));
  const dataLen = dstFrames * safeChannels * 2;
  const out = new Uint8Array(dataLen);
  const dv = new DataView(out.buffer);
  let offset = 0;
  const ratio = srcFrames > 0 ? SAMPLE_RATE / safeRate : 1;

  for (let i = 0; i < dstFrames; i++) {
    const srcPos = Math.min(Math.max(0, srcFrames - 1), i * ratio);
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(Math.max(0, srcFrames - 1), idx0 + 1);
    const frac = srcPos - idx0;

    const l =
      srcFrames === 0
        ? 0
        : samples[idx0 * 2] * (1 - frac) + samples[idx1 * 2] * frac;
    const r =
      srcFrames === 0
        ? 0
        : samples[idx0 * 2 + 1] * (1 - frac) + samples[idx1 * 2 + 1] * frac;

    if (safeChannels === 1) {
      const mono = (l + r) * 0.5;
      dv.setInt16(offset, Math.round(Math.max(-1, Math.min(1, mono)) * 32767), true);
      offset += 2;
    } else {
      dv.setInt16(offset, Math.round(Math.max(-1, Math.min(1, l)) * 32767), true);
      dv.setInt16(offset + 2, Math.round(Math.max(-1, Math.min(1, r)) * 32767), true);
      offset += 4;
    }
  }
  return out;
}

export function encodeAviBlob(
  frames: Uint8Array[],
  width: number,
  height: number,
  fps: number,
  audio?: { samples: Float32Array; channels: number; sampleRate: number } | null,
): Blob {
  const safeFps = Math.max(1, fps);
  const frameCount = frames.length;
  const hasAudio = Boolean(audio && audio.samples.length >= 2 && frameCount > 0);
  const aChannels = hasAudio && audio!.channels === 1 ? 1 : 2;
  const aRate =
    hasAudio && [44100, 48000, 96000].includes(audio!.sampleRate) ? audio!.sampleRate : SAMPLE_RATE;
  const blockAlign = aChannels * 2;
  const pcmBytes = hasAudio ? resampleToPcm16(audio!.samples, aChannels, aRate) : new Uint8Array(0);
  const totalAudioFrames = Math.floor(pcmBytes.length / blockAlign);

  const audioChunks: Uint8Array[] = [];
  let maxAudioChunkBytes = 0;
  if (hasAudio) {
    for (let i = 0; i < frameCount; i++) {
      const s0 = Math.min(totalAudioFrames, Math.round((i * aRate) / safeFps));
      const s1 =
        i === frameCount - 1
          ? Math.min(totalAudioFrames, Math.max(s0, Math.round(((i + 1) * aRate) / safeFps)))
          : Math.min(totalAudioFrames, Math.round(((i + 1) * aRate) / safeFps));
      const chunk = pcmBytes.subarray(s0 * blockAlign, s1 * blockAlign);
      if (chunk.length > maxAudioChunkBytes) maxAudioChunkBytes = chunk.length;
      audioChunks.push(chunk);
    }
  }

  let maxFrameBytes = 0;
  let moviDataBytes = 0;
  for (let i = 0; i < frameCount; i++) {
    const f = frames[i];
    if (f.length > maxFrameBytes) maxFrameBytes = f.length;
    moviDataBytes += 8 + f.length + (f.length % 2);
    if (hasAudio) {
      const ac = audioChunks[i];
      if (ac.length > 0) {
        moviDataBytes += 8 + ac.length + (ac.length % 2);
      }
    }
  }

  const hdrlSize = 4 + 64 + (8 + 4 + 64 + 48) + (hasAudio ? 8 + 4 + 64 + 26 : 0);
  const moviListSize = 4 + moviDataBytes;
  const idxEntriesCount = frameCount + (hasAudio ? audioChunks.filter((c) => c.length > 0).length : 0);
  const idx1Bytes = idxEntriesCount * 16;
  const totalBytes = 12 + (8 + hdrlSize) + (8 + moviListSize) + (8 + idx1Bytes);

  const buf = new ArrayBuffer(totalBytes);
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let pos = 0;

  const writeStr = (s: string) => {
    for (let i = 0; i < s.length; i++) u8[pos++] = s.charCodeAt(i);
  };
  const writeU32 = (v: number) => {
    dv.setUint32(pos, v >>> 0, true);
    pos += 4;
  };
  const writeI32 = (v: number) => {
    dv.setInt32(pos, v | 0, true);
    pos += 4;
  };
  const writeU16 = (v: number) => {
    dv.setUint16(pos, v & 0xffff, true);
    pos += 2;
  };

  // RIFF header
  writeStr('RIFF');
  writeU32(totalBytes - 8);
  writeStr('AVI ');

  // hdrl LIST
  writeStr('LIST');
  writeU32(hdrlSize);
  writeStr('hdrl');

  // avih (56 bytes payload)
  writeStr('avih');
  writeU32(56);
  writeU32(Math.round(1_000_000 / safeFps)); // dwMicroSecPerFrame
  writeU32(Math.round(maxFrameBytes * safeFps) + (hasAudio ? aRate * blockAlign : 0)); // dwMaxBytesPerSec
  writeU32(0); // dwPaddingGranularity
  writeU32(0x10); // dwFlags: AVIF_HASINDEX
  writeU32(frameCount); // dwTotalFrames
  writeU32(0); // dwInitialFrames
  writeU32(hasAudio ? 2 : 1); // dwStreams
  writeU32(Math.max(maxFrameBytes, maxAudioChunkBytes)); // dwSuggestedBufferSize
  writeU32(width); // dwWidth
  writeU32(height); // dwHeight
  writeU32(0);
  writeU32(0);
  writeU32(0);
  writeU32(0);

  // strl LIST (Video)
  writeStr('LIST');
  writeU32(4 + 64 + 48);
  writeStr('strl');

  writeStr('strh');
  writeU32(56);
  writeStr('vids');
  writeStr('MJPG');
  writeU32(0);
  writeU16(0);
  writeU16(0);
  writeU32(0);
  writeU32(1000);
  writeU32(Math.round(safeFps * 1000));
  writeU32(0);
  writeU32(frameCount);
  writeU32(maxFrameBytes);
  writeU32(10000);
  writeU32(0);
  writeU16(0);
  writeU16(0);
  writeU16(width);
  writeU16(height);

  writeStr('strf');
  writeU32(40);
  writeU32(40);
  writeI32(width);
  writeI32(height);
  writeU16(1);
  writeU16(24);
  writeStr('MJPG');
  writeU32(width * height * 3);
  writeI32(0);
  writeI32(0);
  writeU32(0);
  writeU32(0);

  // strl LIST (Audio PCM)
  if (hasAudio) {
    writeStr('LIST');
    writeU32(4 + 64 + 26);
    writeStr('strl');

    writeStr('strh');
    writeU32(56);
    writeStr('auds');
    writeU32(0); // PCM handler
    writeU32(0);
    writeU16(0);
    writeU16(0);
    writeU32(0);
    writeU32(blockAlign); // dwScale
    writeU32(aRate * blockAlign); // dwRate
    writeU32(0);
    writeU32(totalAudioFrames); // dwLength
    writeU32(maxAudioChunkBytes);
    writeU32(0xffffffff);
    writeU32(blockAlign); // dwSampleSize
    writeU16(0);
    writeU16(0);
    writeU16(0);
    writeU16(0);

    writeStr('strf');
    writeU32(18);
    writeU16(1); // wFormatTag = WAVE_FORMAT_PCM
    writeU16(aChannels);
    writeU32(aRate);
    writeU32(aRate * blockAlign);
    writeU16(blockAlign);
    writeU16(16);
    writeU16(0); // cbSize
  }

  // movi LIST
  writeStr('LIST');
  writeU32(moviListSize);
  writeStr('movi');
  const idxEntries: { id: string; flags: number; off: number; len: number }[] = [];
  let relOff = 4;
  for (let i = 0; i < frameCount; i++) {
    const frame = frames[i];
    idxEntries.push({ id: '00dc', flags: 0x10, off: relOff, len: frame.length });
    writeStr('00dc');
    writeU32(frame.length);
    u8.set(frame, pos);
    pos += frame.length;
    if (frame.length % 2 === 1) u8[pos++] = 0;
    relOff += 8 + frame.length + (frame.length % 2);

    if (hasAudio) {
      const ac = audioChunks[i];
      if (ac.length > 0) {
        idxEntries.push({ id: '01wb', flags: 0, off: relOff, len: ac.length });
        writeStr('01wb');
        writeU32(ac.length);
        u8.set(ac, pos);
        pos += ac.length;
        if (ac.length % 2 === 1) u8[pos++] = 0;
        relOff += 8 + ac.length + (ac.length % 2);
      }
    }
  }

  // idx1 chunk
  writeStr('idx1');
  writeU32(idx1Bytes);
  for (const e of idxEntries) {
    writeStr(e.id);
    writeU32(e.flags);
    writeU32(e.off);
    writeU32(e.len);
  }

  return new Blob([buf], { type: 'video/x-msvideo' });
}

function audioBufferToStereo48k(ab: AudioBuffer): Float32Array {
  const targetFrames = Math.floor(ab.duration * SAMPLE_RATE);
  const out = new Float32Array(targetFrames * 2);
  const ch0 = ab.getChannelData(0);
  const ch1 = ab.numberOfChannels > 1 ? ab.getChannelData(1) : ch0;
  const ratio = ab.sampleRate / SAMPLE_RATE;
  for (let i = 0; i < targetFrames; i++) {
    const srcIdx = Math.min(ab.length - 1, Math.floor(i * ratio));
    out[i * 2] = ch0[srcIdx];
    out[i * 2 + 1] = ch1[srcIdx];
  }
  return out;
}

function calcThumbSize(w: number, h: number, maxDim = 192): { tw: number; th: number } {
  const sw = Math.max(1, w);
  const sh = Math.max(1, h);
  const scale = maxDim / Math.max(sw, sh);
  return {
    tw: Math.max(32, Math.round(sw * scale)),
    th: Math.max(32, Math.round(sh * scale)),
  };
}

function waitPaintTick(): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = window.setTimeout(finish, 34);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        window.clearTimeout(timer);
        finish();
      });
    }
  });
}

async function waitVideoDataReady(video: HTMLVideoElement, timeoutMs = 15000): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0) return;
  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('canplay', onReady);
      video.removeEventListener('error', onError);
      window.clearTimeout(timer);
    };
    const onReady = () => {
      if (settled) return;
      if (video.readyState >= 2 || video.videoWidth > 0) {
        settled = true;
        cleanup();
        resolve();
      }
    };
    const onError = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('No se pudo decodificar el archivo de vídeo'));
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, timeoutMs);
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('canplay', onReady);
    video.addEventListener('error', onError);
  });
}

async function seekVideoForCapture(
  video: HTMLVideoElement,
  targetTime: number,
  timeoutMs = 1800,
): Promise<void> {
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.04), targetTime));

  if (video.readyState >= 2 && !video.seeking && Math.abs(video.currentTime - clamped) < 0.025) {
    await waitPaintTick();
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const cleanup = () => {
      video.removeEventListener('seeked', onSeeked);
      window.clearTimeout(timer);
    };
    const onSeeked = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, timeoutMs);
    video.addEventListener('seeked', onSeeked);
    video.currentTime = clamped;
  });

  await waitPaintTick();
}

function sampleCanvasBrightness(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): { avgLuma: number; maxCh: number } {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    const totalPixels = w * h;
    const step = Math.max(1, Math.floor(totalPixels / 180));
    let sum = 0;
    let count = 0;
    let maxCh = 0;
    for (let i = 0; i < totalPixels; i += step) {
      const idx = i * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      sum += luma;
      if (r > maxCh) maxCh = r;
      if (g > maxCh) maxCh = g;
      if (b > maxCh) maxCh = b;
      count++;
    }
    return { avgLuma: count > 0 ? sum / count : 0, maxCh };
  } catch {
    return { avgLuma: 64, maxCh: 128 };
  }
}

function drawVideoFrameDataUrl(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  quality = 0.78,
): { dataUrl: string; avgLuma: number; maxCh: number } | null {
  if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
    return null;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const { avgLuma, maxCh } = sampleCanvasBrightness(ctx, canvas.width, canvas.height);
  return {
    dataUrl: canvas.toDataURL('image/jpeg', quality),
    avgLuma,
    maxCh,
  };
}

async function warmUpVideoDecoder(video: HTMLVideoElement): Promise<void> {
  try {
    video.muted = true;
    await video.play();
    await waitPaintTick();
    video.pause();
  } catch {
    // Autoplay/play warm-up may be blocked in headless contexts; ignore cleanly
  }
}

export async function extractVideoFilmstrip(
  item: MediaItem,
  frameCount = 16,
  onBatch?: (frames: string[], bestThumb?: string) => void,
): Promise<string[]> {
  if (item.kind !== 'Video' || !item.objectUrl || frameCount <= 0) return [];
  const dur = Math.max(0.2, item.duration || 10);
  const { tw, th } = calcThumbSize(item.width || 1280, item.height || 720, 160);

  const v = document.createElement('video');
  v.src = item.objectUrl;
  v.muted = true;
  v.playsInline = true;
  v.preload = 'auto';

  const canvas = document.createElement('canvas');
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  const frames: string[] = [];
  let bestThumb: string | undefined;
  let bestLuma = -1;

  try {
    await waitVideoDataReady(v, 10000);
    await warmUpVideoDecoder(v);

    const midEmit = Math.max(2, Math.floor(frameCount / 3));
    for (let i = 0; i < frameCount; i++) {
      const frac = frameCount === 1 ? 0.15 : 0.02 + (i / (frameCount - 1)) * 0.95;
      const targetT = Math.max(0, Math.min(Math.max(0, dur - 0.04), dur * frac));
      await seekVideoForCapture(v, targetT, 1400);
      const cap = drawVideoFrameDataUrl(v, canvas, ctx, 0.72);
      if (cap) {
        frames.push(cap.dataUrl);
        if (cap.avgLuma > bestLuma) {
          bestLuma = cap.avgLuma;
          bestThumb = cap.dataUrl;
        }
      } else if (item.thumbDataUrl) {
        frames.push(item.thumbDataUrl);
      }

      if (i + 1 === midEmit && frames.length > 0) {
        onBatch?.([...frames], bestLuma >= 6 ? bestThumb : undefined);
      }
    }
    if (frames.length > 0) {
      onBatch?.([...frames], bestLuma >= 6 ? bestThumb : undefined);
    }
  } catch {
    // Ignore filmstrip abort/decode errors
  } finally {
    v.pause();
    v.removeAttribute('src');
    v.load();
  }
  return frames;
}

export async function decodeMediaFile(file: File, id: Id): Promise<MediaItem> {
  const name = file.name.replace(/\.[^.]+$/, '') || 'Clip';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const isImg =
    file.type.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'webp', 'svg'].includes(ext);
  const isAud =
    file.type.startsWith('audio/') ||
    ['wav', 'mp3', 'm4a', 'aac', 'flac', 'aif', 'aiff', 'ogg'].includes(ext);
  const isVid =
    file.type.startsWith('video/') ||
    ['mp4', 'mov', 'm4v', 'mkv', 'avi', 'webm', 'mxf', 'mts', 'm2ts', 'ts', 'wmv', 'flv', 'mpg', 'mpeg'].includes(ext);

  if (isImg) {
    const bitmap = await createImageBitmap(file);
    const { tw, th } = calcThumbSize(bitmap.width, bitmap.height, 224);
    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, tw, th);
    }
    const thumbDataUrl = c.toDataURL('image/png');
    return {
      id,
      name,
      kind: 'Image',
      duration: 10.0,
      width: bitmap.width,
      height: bitmap.height,
      fps: 30,
      audio: null,
      peaks: [],
      bitmap,
      thumbDataUrl,
      filmstrip: [thumbDataUrl],
      status: 'Ready',
    };
  }

  if (isAud) {
    const arr = await file.arrayBuffer();
    const actx = new AudioContext({ sampleRate: SAMPLE_RATE });
    try {
      const ab = await actx.decodeAudioData(arr);
      const samples = audioBufferToStereo48k(ab);
      return {
        id,
        name,
        kind: 'Audio',
        duration: Math.max(0.1, ab.duration),
        width: 0,
        height: 0,
        fps: 30,
        audio: samples,
        peaks: computePeaks(samples, 1200),
        status: 'Ready',
      };
    } finally {
      await actx.close().catch(() => {});
    }
  }

  if (isVid) {
    const proOnlyExts = ['mxf', 'mts', 'm2ts', 'avi', 'wmv', 'flv', 'mpg', 'mpeg'];
    let objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.src = objectUrl;
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    let usedNativeProxy = false;
    if (isNativeDesktop() && proOnlyExts.includes(ext)) {
      const proxy = await transcodeFileToNativeProxy(file);
      if (proxy.ok && proxy.proxyUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = proxy.proxyUrl;
        video.src = objectUrl;
        usedNativeProxy = true;
      }
    }

    await waitVideoDataReady(video, 15000);

    // Si Chromium no pudo decodificar el formato (ej. ProRes / DNxHR / 10-bit / MKV), usar FFmpeg NVDEC nativo
    if (
      !usedNativeProxy &&
      isNativeDesktop() &&
      (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0)
    ) {
      const proxy = await transcodeFileToNativeProxy(file);
      if (proxy.ok && proxy.proxyUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = proxy.proxyUrl;
        video.src = objectUrl;
        video.load();
        usedNativeProxy = true;
        await waitVideoDataReady(video, 15000);
      }
    }

    let dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 10.0;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const { tw, th } = calcThumbSize(w, h, 200);

    const c = document.createElement('canvas');
    c.width = tw;
    c.height = th;
    const ctx = c.getContext('2d', { willReadFrequently: true });

    let thumbDataUrl: string | undefined;
    if (ctx) {
      // Sample candidate frames so fade-ins from black or uninitialized frame 0 never leave a black card
      const candidates = [
        Math.min(1.2, dur * 0.18),
        dur * 0.38,
        dur * 0.62,
        dur * 0.08,
        0.02,
      ];
      let bestLuma = -1;
      let warmed = false;

      for (const ct of candidates) {
        await seekVideoForCapture(video, ct, 1600);
        let cap = drawVideoFrameDataUrl(video, c, ctx, 0.82);
        if ((!cap || (cap.avgLuma < 4 && cap.maxCh < 14)) && !warmed) {
          warmed = true;
          await warmUpVideoDecoder(video);
          await seekVideoForCapture(video, ct, 1400);
          cap = drawVideoFrameDataUrl(video, c, ctx, 0.82);
        }
        if (cap && cap.avgLuma > bestLuma) {
          bestLuma = cap.avgLuma;
          thumbDataUrl = cap.dataUrl;
        }
        if (cap && cap.avgLuma >= 8 && cap.maxCh >= 20) {
          break;
        }
      }
    }

    if (Number.isFinite(video.duration) && video.duration > 0) {
      dur = video.duration;
    }

    // Leave primary playback video parked near start so timeline playback starts cleanly
    await seekVideoForCapture(video, 0.0, 900);

    // Avoid loading giant (>250 MB) or long (>15 min) video files completely into JS RAM for PCM decoding;
    // playback falls back cleanly to the video element's native audio track.
    let audio: Float32Array | null = null;
    let peaks: number[] = [];
    const MAX_PCM_BYTES = 250 * 1024 * 1024;
    const MAX_PCM_SECONDS = 900;
    if ((file.size <= MAX_PCM_BYTES || usedNativeProxy) && dur <= MAX_PCM_SECONDS) {
      try {
        const arr = usedNativeProxy
          ? await (await fetch(objectUrl)).arrayBuffer()
          : await file.arrayBuffer();
        const actx = new AudioContext({ sampleRate: SAMPLE_RATE });
        try {
          const ab = await actx.decodeAudioData(arr);
          audio = audioBufferToStereo48k(ab);
          peaks = computePeaks(audio, 1200);
        } finally {
          await actx.close().catch(() => {});
        }
      } catch {
        // Video without decodable audio track
      }
    }

    return {
      id,
      name,
      kind: 'Video',
      duration: dur,
      width: w,
      height: h,
      fps: 30,
      audio,
      peaks,
      videoEl: video,
      objectUrl,
      thumbDataUrl,
      filmstrip: thumbDataUrl ? [thumbDataUrl] : undefined,
      status: 'Ready',
    };
  }

  throw new Error(`Tipo de archivo no compatible: ${file.name}`);
}
