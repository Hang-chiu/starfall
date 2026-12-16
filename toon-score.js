// Starfall / "Skybound Aces" (main) & "Iron Dreadnought" (boss) — original melodic synth/acoustic score.
// Zero audio files or network requests. Both arrangements loop seamlessly at 64 beats.
window.StarfallScore = (() => {
  "use strict";
  const rate = 32000, tau = 2 * Math.PI, size = 2048, mask = size - 1;
  const sine = new Float32Array(size);
  const tri = new Float32Array(size);
  const warm = new Float32Array(size);
  const bright = new Float32Array(size);

  for (let i = 0; i < size; i++) {
    const a = tau * i / size;
    sine[i] = Math.sin(a);
    // Warm fundamental + gentle low harmonics for piano, French horns & electric/acoustic bass.
    warm[i] = 0.72 * Math.sin(a) + 0.28 * Math.sin(a * 2) + 0.11 * Math.sin(a * 3) + 0.04 * Math.sin(a * 4);
    for (let h = 1; h <= 8; h++) {
      if (h & 1) {
        const sign = ((h - 1) >> 1) & 1 ? -1 : 1;
        tri[i] += sign * (8 / (Math.PI * Math.PI)) * Math.sin(a * h) / (h * h);
      }
      bright[i] += 0.56 * Math.sin(a * h) / Math.pow(h, 1.28);
    }
  }

  const turn = () => new Promise(resolve => setTimeout(resolve, 0));
  const seconds = { kick: .22, snare: .19, hat: .065, ride: .28, crash: .46, rim: .055 };
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);

  function swingSlot(slot, amount) {
    const base = Math.floor(slot);
    const frac = slot - base;
    const mod = ((base % 4) + 4) % 4;
    if (frac === 0) {
      if (mod === 2) return slot + amount;
      if (mod === 1 || mod === 3) return slot + amount * 0.5;
    }
    return slot;
  }

  function drumSample(voice) {
    const len = Math.round(rate * seconds[voice]), a = new Float32Array(len);
    let phase = 0, seed = 294173, lastNoise = 0, lp = 0, hp = 0;
    let amp = 1, sweep = 1;
    const decayRate = { kick: .088, snare: .052, hat: .018, ride: .11, crash: .18, rim: .014 }[voice];
    const decay = Math.exp(-1 / (rate * decayRate));
    const pitchDecay = Math.exp(-1 / (rate * (voice === "kick" ? .024 : .014)));
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      const diff = white - lastNoise;
      lastNoise = white;
      lp += 0.22 * (white - lp);
      hp += 0.42 * (diff - hp);
      const end = Math.min(1, (len - i) / (rate * 0.01));
      const onset = Math.min(1, i / (rate * 0.0012));
      let v = 0;
      if (voice === "kick") {
        phase += (52 + 96 * sweep) * size / rate;
        v = 0.90 * sine[phase & mask] + 0.16 * sine[(phase * 2) & mask] + 0.12 * sweep * lp;
      } else if (voice === "snare") {
        phase += (188 + 75 * sweep) * size / rate;
        v = 0.42 * sine[phase & mask] * sweep + 0.68 * hp + 0.24 * lp;
      } else if (voice === "hat") {
        phase += 4200 * size / rate;
        const sheen = sine[phase & mask] * sine[(phase * 1.47) & mask];
        v = 0.64 * hp + 0.22 * sheen;
      } else if (voice === "rim") {
        phase += 760 * (1 + 0.08 * sweep) * size / rate;
        v = 0.78 * sine[phase & mask] + 0.30 * sine[(phase * 2.4) & mask] + 0.18 * hp;
      } else {
        const baseF = voice === "crash" ? 2900 : 3650;
        phase += baseF * size / rate;
        const bronze = sine[phase & mask] * sine[(phase * 1.37) & mask] +
          0.45 * sine[(phase * 1.79) & mask] * sine[(phase * 2.11) & mask];
        v = 0.50 * hp + 0.32 * bronze;
      }
      a[i] = v * amp * end * onset;
      sweep *= pitchDecay;
      amp *= decay;
    }
    return a;
  }

  function synthVoice(voice, midi, durSec) {
    const len = Math.max(1, Math.round(durSec * rate)), a = new Float32Array(len);
    const freq = hz(midi);
    const step = freq * size / rate;
    const isBass = voice === "bass";
    const isPiano = voice === "piano";
    const isVibe = voice === "vibe";
    const isHorn = voice === "horn";
    const isStrings = voice === "strings";
    const isLead = voice === "lead";

    const atkSec = isBass ? .005 : isPiano ? .004 : isVibe ? .003 : isLead ? .018 : isHorn ? .028 : .032;
    const relSec = isBass ? .035 : isPiano ? .045 : isVibe ? .05 : isLead ? .04 : .05;
    const atk = Math.max(1, rate * atkSec);
    const rel = Math.max(1, rate * relSec);
    const decaySec = isBass ? .24 : isPiano ? .28 : isVibe ? .30 : isLead ? .48 : .42;
    const tail = Math.exp(-1 / (rate * decaySec));

    let p1 = 0, p2 = 137, vibPhase = 0;
    let filt1 = 0, filt2 = 0, seed = 419283;
    const vibRate = (isLead ? 5.2 : 4.6) * size / rate;

    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const breathNoise = (seed / 2147483648 - 1) * 0.025;
      const envIn = Math.min(1, i / atk);
      const envOut = Math.min(1, (len - i) / rel);
      const tNorm = i / len;

      const scoop = isLead ? (1 - 0.015 * Math.exp(-i / (rate * 0.024))) : 1;
      const vibDepth = (isLead || isStrings) && tNorm > 0.25 ? 0.0042 * Math.min(1, (tNorm - 0.25) * 3.2) : 0;
      vibPhase += vibRate;
      const curStep = step * scoop * (1 + vibDepth * sine[vibPhase & mask]);
      p1 += curStep;
      p2 += curStep * (isStrings ? 1.0035 : isHorn ? 1.0022 : isBass ? 2.0 : 4.0);

      let raw = 0, cutoff = 0.35, amp = 1;
      if (isBass) {
        const pluck = Math.exp(-i / (rate * 0.026));
        raw = 0.84 * sine[p1 & mask] + 0.20 * sine[p2 & mask] + 0.14 * warm[p1 & mask] * pluck;
        cutoff = 0.16 + 0.22 * pluck;
        amp = 0.82 + 0.18 * Math.exp(-i / (rate * 0.14));
      } else if (isPiano) {
        const chime = Math.exp(-i / (rate * 0.032));
        raw = 0.64 * warm[p1 & mask] + 0.28 * sine[p1 & mask] + 0.16 * sine[(p1 * 2) & mask] * chime;
        cutoff = 0.18 + 0.36 * chime;
        amp = 0.36 + 0.64 * Math.exp(-i / (rate * 0.16));
      } else if (isVibe) {
        const mallet = Math.exp(-i / (rate * 0.02));
        raw = 0.84 * sine[p1 & mask] + 0.18 * sine[p2 & mask] * mallet;
        cutoff = 0.42;
        amp = Math.exp(-i / (rate * 0.24));
      } else if (isHorn) {
        const swell = Math.exp(-i / (rate * 0.08));
        raw = 0.66 * warm[p1 & mask] + 0.26 * warm[p2 & mask] + 0.18 * bright[p1 & mask] * swell;
        cutoff = 0.22 + 0.22 * swell;
        amp = 0.84 + 0.16 * swell;
      } else if (isStrings) {
        raw = 0.56 * bright[p1 & mask] + 0.44 * warm[p2 & mask];
        cutoff = 0.26 + 0.16 * Math.sin(tNorm * Math.PI);
        amp = 0.88;
      } else {
        // Singing heroic lead: warm brass-flute blend, clear without any harsh buzz.
        const onset = Math.exp(-i / (rate * 0.04));
        raw = 0.52 * tri[p1 & mask] + 0.36 * warm[p1 & mask] + 0.22 * bright[p1 & mask] * (0.45 + 0.55 * onset) + breathNoise * onset;
        cutoff = 0.28 + 0.28 * onset;
        amp = 0.86 + 0.14 * onset;
      }

      filt1 += cutoff * (raw - filt1);
      filt2 += Math.min(0.65, cutoff * 1.35) * (filt1 - filt2);
      let s = envIn * envOut * amp * filt2;
      if (isBass || isPiano) s *= (0.32 + 0.68 * Math.pow(tail, i * 0.48));
      a[i] = s;
    }
    return a;
  }

  // ── Main Theme: "Skybound Aces" (Bright C Major, A - A' - B - A'') ─────────────
  const mainChords = [
    { bass: 36, pad: [64, 67, 71, 74] }, // 0: Cmaj9
    { bass: 45, pad: [60, 64, 67, 72] }, // 1: Am7
    { bass: 38, pad: [60, 64, 65, 69] }, // 2: Dm9
    { bass: 43, pad: [59, 64, 65, 69] }, // 3: G13
    { bass: 40, pad: [62, 64, 67, 71] }, // 4: Em7
    { bass: 45, pad: [60, 64, 67, 72] }, // 5: Am7
    { bass: 38, pad: [60, 64, 65, 69] }, // 6: Dm9
    { bass: 43, pad: [59, 64, 65, 69] }, // 7: G13
    { bass: 41, pad: [60, 64, 69, 72] }, // 8: Fmaj7 (Chorus Lift)
    { bass: 41, pad: [62, 67, 71, 74] }, // 9: G/F
    { bass: 40, pad: [62, 64, 67, 71] }, // 10: Em7
    { bass: 45, pad: [61, 64, 67, 69] }, // 11: A7
    { bass: 38, pad: [60, 64, 65, 69] }, // 12: Dm9
    { bass: 43, pad: [59, 64, 65, 69] }, // 13: G13
    { bass: 36, pad: [60, 64, 67, 74] }, // 14: Cmaj9
    { bass: 43, pad: [60, 62, 65, 69] }, // 15: G11 turnaround
  ];

  const mainMelody = [
    [[0, 79, 2.5], [3, 76, 1.5], [4, 72, 2.5], [8, 74, 2.5], [12, 76, 3.2]],
    [[0, 79, 2.5], [3, 81, 1.5], [4, 76, 3.2], [10, 74, 2.0], [12, 72, 3.2]],
    [[0, 74, 2.5], [3, 76, 1.5], [4, 77, 2.5], [8, 76, 2.5], [12, 74, 3.2]],
    [[0, 76, 2.5], [4, 74, 2.5], [8, 71, 2.8], [12, 74, 2.8]],
    [[0, 79, 2.5], [3, 76, 1.5], [4, 79, 2.5], [8, 83, 2.5], [12, 79, 3.2]],
    [[0, 81, 2.5], [3, 79, 1.5], [4, 76, 3.2], [10, 72, 2.2], [12, 76, 3.2]],
    [[0, 77, 2.5], [3, 76, 1.5], [4, 74, 2.5], [8, 72, 2.5], [12, 74, 3.2]],
    [[0, 76, 3.2], [4, 74, 3.2], [8, 72, 5.2]],
    [[0, 81, 2.5], [3, 81, 1.5], [4, 84, 2.8], [8, 81, 2.5], [12, 79, 3.2]],
    [[0, 83, 2.5], [3, 81, 1.5], [4, 79, 2.8], [8, 74, 2.5], [12, 79, 3.2]],
    [[0, 79, 2.5], [3, 76, 1.5], [4, 83, 2.8], [8, 81, 2.5], [12, 79, 3.2]],
    [[0, 79, 2.5], [4, 76, 2.5], [8, 73, 2.8], [12, 76, 3.0]],
    [[0, 77, 2.5], [3, 76, 1.5], [4, 74, 2.5], [8, 76, 2.5], [12, 77, 3.2]],
    [[0, 79, 2.5], [3, 81, 1.5], [4, 83, 2.8], [8, 79, 2.5], [12, 74, 3.2]],
    [[0, 76, 3.5], [4, 79, 3.5], [8, 84, 5.5]],
    [[4, 79, 2.5], [8, 76, 2.5], [12, 74, 2.8]],
  ];

  // ── Boss Theme: "Iron Dreadnought" (Heroic A Minor, driving urgent arcade) ────
  const bossChords = [
    { bass: 45, pad: [60, 64, 67, 71] }, // 0: Am9
    { bass: 41, pad: [60, 64, 69, 72] }, // 1: Fmaj7
    { bass: 38, pad: [60, 64, 65, 69] }, // 2: Dm9
    { bass: 40, pad: [59, 62, 64, 68] }, // 3: E7
    { bass: 45, pad: [60, 64, 67, 71] }, // 4: Am9
    { bass: 43, pad: [59, 62, 64, 67] }, // 5: G6
    { bass: 41, pad: [60, 64, 69, 72] }, // 6: Fmaj7
    { bass: 40, pad: [59, 62, 64, 68] }, // 7: E7
    { bass: 38, pad: [60, 64, 65, 69] }, // 8: Dm9
    { bass: 45, pad: [60, 64, 67, 72] }, // 9: Am7
    { bass: 47, pad: [59, 62, 65, 69] }, // 10: Bm7b5
    { bass: 40, pad: [59, 62, 64, 68] }, // 11: E7
    { bass: 41, pad: [60, 64, 69, 72] }, // 12: Fmaj7
    { bass: 43, pad: [59, 62, 64, 67] }, // 13: G6
    { bass: 45, pad: [60, 64, 67, 71] }, // 14: Am9
    { bass: 40, pad: [59, 62, 64, 68] }, // 15: E7
  ];

  const bossMelody = [
    [[0, 81, 2.2], [4, 76, 1.8], [6, 79, 1.8], [8, 81, 2.4], [12, 76, 2.8]],
    [[0, 77, 2.2], [4, 76, 1.8], [6, 72, 1.8], [8, 77, 2.4], [12, 76, 2.8]],
    [[0, 74, 2.2], [4, 76, 1.8], [6, 77, 1.8], [8, 81, 2.4], [12, 79, 2.8]],
    [[0, 76, 3.0], [4, 74, 2.2], [8, 71, 2.8], [12, 76, 2.8]],
    [[0, 81, 2.2], [4, 83, 1.8], [6, 84, 2.2], [10, 83, 2.0], [12, 81, 2.8]],
    [[0, 79, 2.2], [4, 81, 1.8], [6, 83, 2.2], [10, 79, 2.0], [12, 76, 2.8]],
    [[0, 77, 2.2], [4, 76, 1.8], [6, 77, 1.8], [8, 81, 2.6], [12, 77, 2.8]],
    [[0, 76, 2.6], [4, 80, 2.8], [8, 83, 5.2]],
    [[0, 81, 2.2], [3, 84, 1.6], [6, 81, 2.0], [8, 77, 2.4], [12, 76, 2.8]],
    [[0, 79, 2.2], [3, 81, 1.6], [6, 76, 2.0], [8, 72, 2.4], [12, 76, 2.8]],
    [[0, 74, 2.2], [4, 77, 2.2], [8, 81, 2.4], [12, 77, 2.8]],
    [[0, 76, 2.8], [4, 80, 2.8], [8, 83, 5.2]],
    [[0, 81, 2.2], [4, 79, 1.8], [6, 77, 2.0], [8, 76, 2.4], [12, 77, 2.8]],
    [[0, 79, 2.2], [4, 81, 1.8], [6, 83, 2.0], [8, 84, 2.6], [12, 79, 2.8]],
    [[0, 81, 3.2], [4, 83, 2.8], [8, 84, 5.2]],
    [[0, 83, 2.6], [4, 80, 2.6], [8, 76, 4.8]],
  ];

  // Seamless stereo diffuse room reverb (pre-seeds combs from end of buffer so loop boundary is click-free).
  function applyRoomReverb(left, right, frames) {
    const dL = [919, 1187, 1481, 1789];
    const dR = [967, 1231, 1523, 1847];
    const g = [0.43, 0.39, 0.36, 0.33];
    const cL = dL.map(d => new Float32Array(d));
    const cR = dR.map(d => new Float32Array(d));
    const idxL = [0, 0, 0, 0];
    const idxR = [0, 0, 0, 0];

    const warmup = Math.min(frames, 12800);
    for (let w = frames - warmup; w < frames; w++) {
      const inL = left[w], inR = right[w];
      for (let k = 0; k < 4; k++) {
        const iL = idxL[k], iR = idxR[k];
        cL[k][iL] = inL + cL[k][iL] * g[k];
        cR[k][iR] = inR + cR[k][iR] * g[k];
        if (++idxL[k] === dL[k]) idxL[k] = 0;
        if (++idxR[k] === dR[k]) idxR[k] = 0;
      }
    }

    let lpL = 0, lpR = 0;
    for (let i = 0; i < frames; i++) {
      const inL = left[i], inR = right[i];
      let wetL = 0, wetR = 0;
      for (let k = 0; k < 4; k++) {
        const iL = idxL[k], iR = idxR[k];
        const oL = cL[k][iL], oR = cR[k][iR];
        cL[k][iL] = inL + oL * g[k];
        cR[k][iR] = inR + oR * g[k];
        wetL += oL;
        wetR += oR;
        if (++idxL[k] === dL[k]) idxL[k] = 0;
        if (++idxR[k] === dR[k]) idxR[k] = 0;
      }
      // Subtle stereo cross-feed & warm high-cut on reverb tail.
      const wL = wetL * 0.22 + wetR * 0.04;
      const wR = wetR * 0.22 + wetL * 0.04;
      lpL += 0.34 * (wL - lpL);
      lpR += 0.34 * (wR - lpR);
      left[i] = Math.tanh((inL * 0.90 + lpL * 0.18) * 1.04) * 0.86;
      right[i] = Math.tanh((inR * 0.90 + lpR * 0.18) * 1.04) * 0.86;
    }
  }

  async function render(context, bpm, boss) {
    const beat = 60 / bpm, step = beat / 4, bars = 16, frames = Math.round(rate * beat * 4 * bars);
    const buffer = context.createBuffer(2, frames, rate);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1), notes = new Map();
    const chords = boss ? bossChords : mainChords;
    const melody = boss ? bossMelody : mainMelody;
    const swingAmt = boss ? 0.10 : 0.22;
    let bar = 0;

    function put(voice, slot, midi, span, gain, pan = 0, useSwing = true) {
      const isDrum = seconds[voice] !== undefined;
      const key = voice + "/" + midi + "/" + Math.round(span * 10);
      let note = notes.get(key);
      if (!note) {
        note = isDrum ? drumSample(voice) : synthVoice(voice, midi, step * span);
        notes.set(key, note);
      }
      const actualSlot = useSwing ? swingSlot(slot, swingAmt) : slot;
      let j = Math.round((bar * 16 + actualSlot) * step * rate) % frames;
      if (j < 0) j += frames;
      const level = gain * (boss ? 0.88 : 0.96);
      const l = level * Math.sqrt((1 - pan) * 0.5), r = level * Math.sqrt((1 + pan) * 0.5);
      for (let i = 0; i < note.length; i++) {
        left[j] += l * note[i];
        right[j] += r * note[i];
        if (++j === frames) j = 0;
      }
    }

    await turn();
    for (; bar < bars; bar++) {
      const ch = chords[bar];
      const nextCh = chords[(bar + 1) % bars];
      const section = bar >> 2;
      const fill = bar === 7 || bar === 15;

      // 1. Drums: clean, groovy rhythmic backbone.
      if (boss) {
        for (const k of [0, 4, 6, 8, 12, 14]) put("kick", k, 0, 0, k === 0 || k === 8 ? 0.56 : 0.42, -0.02, false);
        put("snare", 4, 0, 0, 0.36, 0.06, false);
        put("snare", 12, 0, 0, 0.38, 0.06, false);
        for (let k = 0; k < 16; k += 2) put("hat", k, 0, 0, k % 4 === 2 ? 0.18 : 0.12, 0.22, false);
      } else {
        for (const k of [0, 8, 10]) put("kick", k, 0, 0, k === 0 ? 0.54 : 0.38, -0.02);
        put("snare", 4, 0, 0, 0.27, 0.08);
        put("snare", 12, 0, 0, 0.29, 0.08);
        for (const k of [0, 4, 6, 8, 12, 14]) {
          put(section >= 2 ? "ride" : "hat", k, 0, 0, k % 4 === 0 ? 0.16 : 0.13, 0.24);
        }
      }
      if (bar === 0 || bar === 8) put("crash", 0, 0, 0, boss ? 0.22 : 0.18, -0.26, false);
      if (fill) {
        for (const [k, g] of [[10, 0.16], [12, 0.20], [14, 0.24], [15, 0.22]]) {
          put(bar === 15 && boss ? "snare" : "rim", k, 0, 0, g, (k - 12) * 0.12, false);
        }
      }

      // 2. Bassline: round, bouncy octave groove.
      if (boss) {
        for (let b = 0; b < 4; b++) {
          put("bass", b * 4, ch.bass, 2.2, b === 0 ? 0.58 : 0.48, -0.04, false);
          put("bass", b * 4 + 2, ch.bass + 12, 1.4, 0.34, 0.04, false);
        }
      } else {
        put("bass", 0, ch.bass, 3.6, 0.58, -0.05);
        put("bass", 4, ch.bass + 12, 2.0, 0.36, -0.03);
        put("bass", 6, ch.bass + 7, 2.2, 0.38, -0.04);
        put("bass", 8, ch.bass, 3.4, 0.52, -0.05);
        put("bass", 12, nextCh.bass === ch.bass ? ch.bass + 7 : ch.bass + 7, 2.8, 0.44, -0.04);
      }

      // 3. Harmonic Accompaniment: warm piano comping + chorus horn/strings cushion.
      const compSlots = boss ? [0, 4, 8, 12] : [0, 6, 10];
      for (const k of compSlots) {
        for (let t = 0; t < ch.pad.length; t++) {
          const pan = (t - 1.5) * 0.20;
          if (boss) {
            put("strings", k, ch.pad[t], 3.2, 0.13, pan, false);
          } else {
            put("piano", k, ch.pad[t], k === 0 ? 3.8 : 2.2, k === 0 ? 0.15 : 0.11, pan);
          }
        }
      }
      if (!boss && section >= 1) {
        // Warm horn pad swell on downbeat in B/A'' sections, plus gentle vibraphone sparkle arpeggios.
        for (let t = 0; t < ch.pad.length; t++) {
          if (section === 2 || bar % 2 === 0) {
            put("horn", 0, ch.pad[t], 6.5, section === 2 ? 0.095 : 0.075, (t - 1.5) * 0.24);
          }
          put("vibe", 2 + t * 3, ch.pad[t] + 12, 2.4, section === 2 ? 0.11 : 0.07, (t % 2 ? -0.35 : 0.35));
        }
      } else if (boss && section >= 1) {
        for (let t = 0; t < ch.pad.length; t++) {
          put("horn", 0, ch.pad[t], 5.5, 0.095, (t - 1.5) * 0.26, false);
        }
      }

      // 4. Lead Melody.
      for (const [k, midi, span] of melody[bar]) {
        const usePan = -0.04;
        put("lead", k, midi, span, boss ? 0.25 : 0.24, usePan, !boss);
        if (section === 2 && !boss) {
          // Delicate vibraphone doubling one octave higher during B chorus for crystalline shimmer.
          put("vibe", k, midi, span * 0.9, 0.075, 0.18, true);
        }
      }

      await turn();
    }

    applyRoomReverb(left, right, frames);
    return buffer;
  }

  return { render };
})();
