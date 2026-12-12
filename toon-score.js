// Starfall / original 1930s Cuphead-inspired hot jazz & big-band swing score.
// Zero audio files or network requests. Both arrangements loop seamlessly at 64 beats (130 BPM).
window.StarfallScore = (() => {
  "use strict";
  const rate = 26000, tau = 2 * Math.PI, size = 2048, mask = size - 1;
  const sine = new Float32Array(size), saw = new Float32Array(size), hollow = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const angle = tau * i / size;
    sine[i] = Math.sin(angle);
    // Band-limited harmonic tables keep brass and reed warm without digital harshness on mobile speakers.
    for (let h = 1; h <= 12; h++) {
      saw[i] += 0.56 * Math.sin(angle * h) / h;
      if (h & 1) hollow[i] += 0.85 * Math.sin(angle * h) / h;
    }
  }
  const turn = () => new Promise(resolve => setTimeout(resolve, 0));
  const seconds = { kick: .22, brush: .18, snare: .21, ride: .26, wood: .085, crash: .34 };
  const hz = midi => 440 * 2 ** ((midi - 69) / 12);

  // Convert 16th-note grid slot to 1930s swing timing: off-beat 8ths (2,6,10,14) land near triplet feel.
  function swingSlot(slot) {
    const base = Math.floor(slot);
    const frac = slot - base;
    const mod = ((base % 4) + 4) % 4;
    if (frac === 0) {
      if (mod === 2) return slot + 0.34;
      if (mod === 1 || mod === 3) return slot + 0.17;
    }
    return slot;
  }

  function drumSample(voice, pitch) {
    const len = Math.round(rate * seconds[voice]), a = new Float32Array(len);
    let phase = 0, seed = 294173, lastNoise = 0, lp = 0, bp = 0, bpPrev = 0;
    let amp = 1, sweep = 1;
    const decayRate = { kick: .095, brush: .072, snare: .058, ride: .115, wood: .024, crash: .15 }[voice];
    const decay = Math.exp(-1 / (rate * decayRate));
    const pitchDecay = Math.exp(-1 / (rate * (voice === "kick" ? .026 : .018)));
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      const edge = white - lastNoise;
      lastNoise = white;
      lp += 0.24 * (white - lp);
      bp += 0.35 * (edge - bp);
      const band = bp - bpPrev * 0.72;
      bpPrev = bp;
      const end = Math.min(1, (len - i) / (rate * 0.012));
      const onset = Math.min(1, i / (rate * (voice === "brush" ? 0.009 : 0.0015)));
      let v = 0;
      if (voice === "kick") {
        // Warm calfskin jazz bass drum with gentle thump.
        phase += (56 + 115 * sweep) * size / rate;
        v = 0.88 * sine[phase & mask] + 0.22 * sine[(phase * 2) & mask] + 0.18 * sweep * lp;
      } else if (voice === "brush") {
        // Crisp 1930s wire brush sweep on snare skin.
        phase += 195 * size / rate;
        v = 0.65 * band + 0.42 * lp + 0.14 * sine[phase & mask] * sweep;
      } else if (voice === "snare") {
        phase += (185 + 95 * sweep) * size / rate;
        v = 0.48 * sine[phase & mask] * amp + 0.82 * band + 0.35 * lp;
      } else if (voice === "wood") {
        // Classic cartoon woodblock pop.
        const f = pitch ? hz(pitch) : 820;
        phase += f * (1 + 0.12 * sweep) * size / rate;
        v = 0.82 * sine[phase & mask] + 0.34 * sine[(phase * 2.58) & mask] + 0.12 * edge * sweep;
      } else {
        // Vintage bronze ride cymbal ("spang-a-lang") / crash shimmer.
        const baseF = voice === "crash" ? 2750 : 3520;
        phase += baseF * size / rate;
        const bronze = sine[phase & mask] * sine[(phase * 1.41) & mask] +
          0.55 * sine[(phase * 1.73) & mask] * sine[(phase * 2.19) & mask];
        v = 0.48 * band + 0.38 * bronze;
      }
      a[i] = v * amp * end * onset;
      sweep *= pitchDecay;
      amp *= decay;
    }
    return a;
  }

  function acousticSample(voice, pitch, duration) {
    const len = Math.max(1, Math.round(duration * rate)), a = new Float32Array(len);
    const freq = hz(pitch);
    const step = freq * size / rate;
    const isBass = voice === "ubass";
    const isPiano = voice === "piano";
    const isBrass = voice === "brass" || voice === "horn";
    const isReed = voice === "reed" || voice === "lead";
    const attack = rate * (isBass ? .005 : isPiano ? .003 : isBrass ? .018 : .016);
    const release = rate * (isBass ? .025 : isPiano ? .035 : .024);
    const tailSec = isBass ? .185 : isPiano ? .145 : isBrass ? .22 : .24;
    const tail = Math.exp(-1 / (rate * tailSec));
    let p1 = 0, p2 = 173, vibPhase = 0;
    let filt1 = 0, filt2 = 0, seed = 419283;
    const vibRate = (isBrass ? 5.6 : 6.1) * size / rate;
    for (let i = 0; i < len; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const noise = (seed / 2147483648 - 1) * 0.06;
      const envIn = Math.min(1, i / attack);
      const envOut = Math.min(1, (len - i) / release);
      const tNorm = i / len;
      // Subtle pitch scoop at note start + expressive jazz vibrato.
      const scoop = isBrass ? (1 - 0.032 * Math.exp(-i / (rate * 0.025)))
        : isReed ? (1 - 0.022 * Math.exp(-i / (rate * 0.022))) : 1;
      const vibDepth = (isBrass || isReed) && tNorm > 0.22 ? 0.0065 * Math.min(1, (tNorm - 0.22) * 3) : 0;
      vibPhase += vibRate;
      const curStep = step * scoop * (1 + vibDepth * sine[vibPhase & mask]);
      p1 += curStep;
      // Honky-tonk upright piano slight unison detune; brass subtle octave warmth.
      p2 += curStep * (isPiano ? 1.0045 : isBass ? 2.0 : 0.996);

      let raw = 0, cutoff = 0.35, amp = 1;
      if (isBass) {
        // Upright double bass: deep woody fundamental + warm finger pluck transient.
        const pluck = Math.exp(-i / (rate * 0.024));
        raw = 0.78 * sine[p1 & mask] + 0.28 * sine[p2 & mask] + 0.20 * saw[p1 & mask] * pluck + noise * pluck * 1.4;
        cutoff = 0.14 + 0.26 * pluck;
        amp = 0.85 + 0.15 * Math.exp(-i / (rate * 0.12));
      } else if (isPiano) {
        // Ragtime upright piano: bright hammer transient decaying into warm wooden chime.
        const hammer = Math.exp(-i / (rate * 0.035));
        raw = 0.56 * saw[p1 & mask] + 0.44 * saw[p2 & mask] + 0.22 * sine[(p1 * 2) & mask] * hammer;
        cutoff = 0.13 + 0.42 * hammer;
        amp = 0.32 + 0.68 * Math.exp(-i / (rate * 0.11));
      } else if (isBrass) {
        // Muted big-band brass: expressive bark + warm brassy midrange.
        const bark = Math.exp(-i / (rate * 0.045));
        raw = 0.72 * saw[p1 & mask] + 0.34 * hollow[p1 & mask] + 0.16 * saw[p2 & mask] + noise * 0.5 * bark;
        cutoff = 0.19 + 0.38 * (0.45 + 0.55 * bark);
        amp = 0.74 + 0.26 * bark;
      } else {
        // Clarinet / tenor reed lead: hollow woody tone with breathy onset.
        const breath = Math.exp(-i / (rate * 0.022));
        raw = 0.76 * hollow[p1 & mask] + 0.26 * sine[p1 & mask] + 0.18 * saw[p1 & mask] + noise * 0.8 * breath;
        cutoff = 0.24 + 0.28 * Math.exp(-i / (rate * 0.14));
        amp = 0.78 + 0.22 * breath;
      }
      filt1 += cutoff * (raw - filt1);
      filt2 += Math.min(0.65, cutoff * 1.35) * (filt1 - filt2);
      a[i] = envIn * envOut * amp * filt2;
      if (isBass || isPiano) {
        // Apply natural percussive envelope tail for plucked/struck strings.
        a[i] *= (0.28 + 0.72 * Math.pow(tail, i * 0.55));
      }
    }
    return a;
  }

  // Classic 16-bar swing progression in D minor / F major / A7 turnaround (MIDI bass roots).
  // Both flight and boss follow 16-bar big-band charts; boss shifts into urgent minor/diminished chase.
  const flightChords = [
    { root: 38, tones: [0, 3, 7, 9] },  // Dm6
    { root: 38, tones: [0, 3, 7, 10] }, // Dm7
    { root: 43, tones: [0, 3, 7, 10] }, // Gm7
    { root: 45, tones: [0, 4, 7, 10] }, // A7
    { root: 38, tones: [0, 3, 7, 9] },  // Dm6
    { root: 41, tones: [0, 4, 7, 9] },  // F6
    { root: 43, tones: [0, 3, 7, 10] }, // Gm7
    { root: 45, tones: [0, 4, 7, 10] }, // A7
    { root: 41, tones: [0, 4, 7, 10] }, // F7
    { root: 46, tones: [0, 4, 7, 9] },  // Bb6
    { root: 43, tones: [0, 3, 7, 10] }, // Gm7
    { root: 40, tones: [0, 3, 6, 10] }, // Em7b5
    { root: 38, tones: [0, 3, 7, 9] },  // Dm6
    { root: 44, tones: [0, 3, 6, 9] },  // Abdim7
    { root: 45, tones: [0, 4, 7, 10] }, // A7
    { root: 45, tones: [0, 4, 7, 10] }, // A7 turnaround
  ];
  const bossChords = [
    { root: 38, tones: [0, 3, 6, 9] },  // Ddim / Dm
    { root: 39, tones: [0, 3, 6, 9] },  // Ebdim
    { root: 38, tones: [0, 3, 7, 10] }, // Dm7
    { root: 45, tones: [0, 4, 7, 10] }, // A7b9 feel
    { root: 38, tones: [0, 3, 7, 9] },
    { root: 41, tones: [0, 3, 6, 9] },
    { root: 43, tones: [0, 3, 7, 10] },
    { root: 44, tones: [0, 3, 6, 9] },
    { root: 38, tones: [0, 3, 7, 10] },
    { root: 40, tones: [0, 3, 6, 9] },
    { root: 41, tones: [0, 4, 7, 10] },
    { root: 42, tones: [0, 3, 6, 9] },
    { root: 43, tones: [0, 3, 7, 10] },
    { root: 44, tones: [0, 3, 6, 9] },
    { root: 45, tones: [0, 4, 7, 10] },
    { root: 39, tones: [0, 4, 7, 10] }, // Tritone sub Eb7 -> Dm
  ];

  // [16th-slot, semitones above root + 2 octaves, duration in 16ths]
  // Swung jazz/blues phrases with blue-note chromatic slides and breathing space.
  const swingThemes = [
    [[0, 12, 1.8], [2, 15, 1.1], [4, 14, 1.5], [6, 12, 1.4], [10, 9, 1.8], [12, 7, 2.2]],
    [[0, 3, 1.3], [2, 5, 1.2], [4, 6, 1.3], [6, 7, 2.1], [10, 10, 1.4], [14, 12, 1.3]],
    [[0, 12, 1.6], [3, 10, 1.0], [4, 9, 1.6], [8, 7, 1.6], [10, 6, 1.1], [12, 3, 2.4]],
    [[0, 5, 1.6], [4, 6, 1.1], [6, 7, 1.5], [10, 10, 1.5], [12, 12, 2.2]],
  ];
  const bossThemes = [
    [[0, 0, 1.4], [2, 3, 1.1], [4, 6, 1.3], [6, 7, 1.5], [8, 12, 1.3], [10, 11, 1.1], [12, 10, 1.4], [14, 7, 1.2]],
    [[0, 12, 1.3], [2, 9, 1.1], [4, 10, 1.3], [6, 6, 1.3], [8, 7, 1.5], [12, 3, 1.5], [14, 6, 1.2]],
    [[0, 7, 1.4], [2, 8, 1.1], [4, 7, 1.3], [6, 6, 1.2], [8, 3, 1.4], [10, 5, 1.1], [12, 6, 1.6], [14, 9, 1.2]],
    [[0, 12, 1.3], [2, 11, 1.1], [4, 10, 1.3], [6, 9, 1.2], [8, 7, 1.5], [11, 6, 1.0], [12, 3, 2.0]],
  ];

  async function render(context, bpm, boss) {
    const beat = 60 / bpm, step = beat / 4, bars = 16, frames = Math.round(rate * beat * 4 * bars);
    const buffer = context.createBuffer(2, frames, rate);
    const left = buffer.getChannelData(0), right = buffer.getChannelData(1), notes = new Map();
    const chords = boss ? bossChords : flightChords;
    const phrases = boss ? bossThemes : swingThemes;
    let bar = 0;

    function put(voice, slot, pitch, span, gain, pan = 0, useSwing = true) {
      const drum = seconds[voice] !== undefined;
      const key = voice + "/" + pitch + "/" + Math.round(span * 10);
      let note = notes.get(key);
      if (!note) {
        note = drum ? drumSample(voice, pitch) : acousticSample(voice, pitch, step * span);
        notes.set(key, note);
      }
      const actualSlot = useSwing ? swingSlot(slot) : slot;
      let j = Math.round((bar * 16 + actualSlot) * step * rate) % frames;
      if (j < 0) j += frames;
      const level = gain * (boss ? 0.84 : 0.96);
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
      const root = ch.root, section = bar >> 2, fill = bar % 4 === 3, turnaround = bar === 7 || bar === 15;

      // 1. Swing Rhythm Section: feathered kick, brush on 2 & 4, spang-a-lang ride cymbal.
      const kicks = boss ? [0, 4, 6, 8, 12, 14] : [0, 4, 8, 12];
      for (const k of kicks) put("kick", k, 0, 0, k === 0 ? 0.62 : 0.46, -0.04);
      put("brush", 4, 0, 0, boss ? 0.34 : 0.30, 0.08);
      put("brush", 12, 0, 0, boss ? 0.36 : 0.32, 0.08);
      if (boss || section >= 1) {
        put("brush", 2, 0, 0, 0.11, -0.14);
        put("brush", 10, 0, 0, 0.11, 0.14);
      }
      for (const k of [0, 4, 6, 8, 12, 14]) {
        const accent = k === 4 || k === 12 ? 0.22 : k === 6 || k === 14 ? 0.16 : 0.18;
        put("ride", k, 0, 0, boss ? accent * 1.1 : accent, 0.26);
      }
      if (bar === 0 || (boss && bar === 8)) put("crash", 0, 0, 0, 0.18, -0.25);

      // 2. Walking Upright Double Bass (quarter notes on main, driving 8th-note pickups on boss).
      const walk = [
        root,
        root + ch.tones[1],
        root + ch.tones[2],
        nextCh.root + (bar % 2 ? -1 : 1), // chromatic leading tone into next bar
      ];
      for (let b = 0; b < 4; b++) {
        put("ubass", b * 4, walk[b], 3.2, b === 0 ? 0.56 : 0.48, -0.08);
        if (boss && (b === 1 || b === 3)) {
          put("ubass", b * 4 + 2, walk[b] + 12, 1.3, 0.28, -0.05);
        }
      }

      // 3. Stride / Ragtime Upright Piano comping (Charleston + off-beat jazz stabs).
      const compSlots = boss ? [0, 2, 6, 10, 14] : [0, 6, 10];
      for (const k of compSlots) {
        const isHit = k === 0;
        for (let t = 1; t < ch.tones.length; t++) {
          put("piano", k, root + 12 + ch.tones[t], isHit ? 1.5 : 1.1, isHit ? 0.16 : 0.13, t % 2 ? -0.28 : 0.28);
        }
      }

      // 4. Big-Band Brass Stabs (punchy horns punctuating phrases and boss threats).
      const stabSlots = boss ? [0, 6, 12] : (bar % 2 === 0 ? [2, 10] : [6]);
      for (const k of stabSlots) {
        if (section === 1 && !boss && k === 2) continue;
        put("brass", k, root + 12 + ch.tones[1], boss ? 1.4 : 1.2, boss ? 0.20 : 0.14, -0.22);
        put("brass", k, root + 12 + ch.tones[2], boss ? 1.4 : 1.2, boss ? 0.18 : 0.13, 0.22);
      }

      // 5. Clarinet / Saxophone Lead Melody (1930s swing motif).
      const motif = phrases[bar % 4];
      for (const [k, interval, hold] of motif) {
        if (section === 1 && !boss && k >= 8) continue; // Leave room for brass & walking bass in B section.
        const pitch = root + 24 + interval + (bar === 14 ? 7 : 0);
        const voice = boss && section >= 2 ? "brass" : "reed";
        put(voice, k, pitch, hold, boss ? 0.23 : 0.22, -0.06);
      }

      // 6. Vintage Cartoon Snare & Woodblock Turnaround Fills.
      if (fill) {
        for (const [k, p, g] of [[10, 74, .18], [12, 77, .21], [14, 81, .23]]) {
          put("wood", k, p, 0, g, (k - 12) * 0.12);
        }
        if (turnaround) {
          for (const k of [12, 13, 14, 15]) {
            put("snare", k, 0, 0, 0.12 + (k - 12) * 0.06, -0.08);
          }
        }
      }
      await turn();
    }

    // Warm 1930s gramophone / celluloid tape polish: gentle HF roll-off + soft tube saturation.
    let lpL = 0, lpR = 0;
    const warmCut = 0.72;
    for (let i = 0; i < frames; i++) {
      lpL += warmCut * (left[i] - lpL);
      lpR += warmCut * (right[i] - lpR);
      left[i] = Math.tanh(lpL * 1.12) * 0.84;
      right[i] = Math.tanh(lpR * 1.12) * 0.84;
    }
    return buffer;
  }

  return { render };
})();
