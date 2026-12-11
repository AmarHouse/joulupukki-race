export class ChristmasAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private jingleAccum = 0;
  private jingleStep = 0;

  // Lookahead music sequencer state
  private nextNoteTime = 0;
  private stepIndex = 0;
  private cricketAccum = 0;

  // 16-bar starry-night Mantiqueira Christmas progression (128 eighth-note steps)
  // Section A: Gmaj7 | D/F# | Em9 | Cmaj7 | Gmaj7 | D6 | Am9 | D7sus4
  // Section B: Em9 | Cmaj7 | G/B | D6 | Cmaj7 | G/B | Am9 | Gmaj9
  private static readonly CHORD_ROOTS = [
    196.0, 185.0, 164.81, 130.81, 196.0, 146.83, 220.0, 146.83,
    164.81, 130.81, 246.94, 146.83, 130.81, 246.94, 220.0, 196.0,
  ];
  private static readonly CHORD_FIFTHS = [
    293.66, 293.66, 246.94, 196.0, 293.66, 220.0, 329.63, 220.0,
    246.94, 196.0, 392.0, 220.0, 196.0, 392.0, 329.63, 293.66,
  ];
  private static readonly CHORD_THIRDS = [
    246.94, 220.0, 196.0, 164.81, 246.94, 185.0, 261.63, 196.0,
    196.0, 164.81, 293.66, 185.0, 164.81, 293.66, 261.63, 246.94,
  ];
  private static readonly CHORD_COLORS = [
    369.99, 329.63, 369.99, 246.94, 369.99, 246.94, 392.0, 261.63,
    369.99, 246.94, 440.0, 246.94, 293.66, 440.0, 369.99, 440.0,
  ];

  // Expressive starry-night celesta melody across 16 bars (8 steps per bar = 128 steps, 0 = rest)
  private static readonly MELODY_HZ: number[] = [
    // Bar 1 (Gmaj7)
    392.0, 0, 587.33, 0, 739.99, 659.25, 587.33, 0,
    // Bar 2 (D/F#)
    587.33, 0, 493.88, 0, 440.0, 0, 392.0, 440.0,
    // Bar 3 (Em9)
    493.88, 0, 659.25, 0, 783.99, 739.99, 659.25, 587.33,
    // Bar 4 (Cmaj7)
    523.25, 0, 659.25, 0, 587.33, 493.88, 440.0, 0,
    // Bar 5 (Gmaj7)
    392.0, 493.88, 587.33, 0, 783.99, 0, 739.99, 659.25,
    // Bar 6 (D6)
    587.33, 0, 440.0, 587.33, 659.25, 587.33, 493.88, 440.0,
    // Bar 7 (Am9)
    523.25, 0, 659.25, 587.33, 523.25, 493.88, 440.0, 0,
    // Bar 8 (D7sus4)
    440.0, 0, 493.88, 587.33, 440.0, 0, 392.0, 0,
    // Bar 9 (Em9 - Starlight lift)
    659.25, 0, 783.99, 0, 987.77, 880.0, 783.99, 0,
    // Bar 10 (Cmaj7)
    739.99, 783.99, 659.25, 0, 587.33, 0, 523.25, 0,
    // Bar 11 (G/B)
    587.33, 0, 783.99, 0, 880.0, 783.99, 739.99, 587.33,
    // Bar 12 (D6)
    659.25, 0, 587.33, 493.88, 440.0, 0, 587.33, 0,
    // Bar 13 (Cmaj7)
    523.25, 0, 659.25, 783.99, 987.77, 0, 880.0, 783.99,
    // Bar 14 (G/B)
    739.99, 0, 587.33, 493.88, 587.33, 0, 783.99, 0,
    // Bar 15 (Am9 -> D7)
    659.25, 587.33, 523.25, 493.88, 440.0, 493.88, 587.33, 659.25,
    // Bar 16 (Gmaj9 - peaceful resolve)
    739.99, 0, 783.99, 0, 587.33, 0, 392.0, 0,
  ];

  // Delicate firefly sparkle harmonics (G major pentatonic high register)
  private static readonly FIREFLY_TWINKLES = [1567.98, 1760.0, 1975.53, 2349.32, 2637.02, 3135.96];

  private createStarlightReverbImpulse(ctx: BaseAudioContext, duration = 1.75): AudioBuffer {
    const sr = ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const impulse = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 2.65) * Math.min(1, i / (sr * 0.025));
        const white = Math.random() * 2 - 1;
        // Soft lowpass smoothing inside impulse for warm starry hall tail
        lp = lp * 0.72 + white * 0.28;
        data[i] = lp * env * 0.55;
      }
    }
    return impulse;
  }

  public unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.52;
    this.masterGain.connect(this.ctx.destination);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.64;
    this.musicGain.connect(this.masterGain);

    // Warm starry-night hall reverb bus
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this.createStarlightReverbImpulse(this.ctx, 1.8);
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 0.42;
    this.reverbSend.connect(this.reverbNode);
    this.reverbNode.connect(this.musicGain);

    // Reusable soft brown-ish noise buffer for night wind, shaker, parachute & fireworks
    const bufferSize = this.ctx.sampleRate * 2;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = noiseBuffer.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.97 * b0 + 0.03 * white;
      output[i] = b0 * 2.2;
    }
    this.noiseBuffer = noiseBuffer;

    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 280;
    this.windFilter.Q.value = 1.1;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.022;

    noiseSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    noiseSrc.start();

    this.nextNoteTime = this.ctx.currentTime + 0.08;
  }

  public getAudioStream(): MediaStream | null {
    this.unlock();
    if (!this.ctx || !this.masterGain) return null;
    if (!this.streamDest && typeof this.ctx.createMediaStreamDestination === 'function') {
      this.streamDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.streamDest);
    }
    return this.streamDest ? this.streamDest.stream : null;
  }

  public setMuted(mute: boolean) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.52, this.ctx.currentTime, 0.05);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateFlightSound(dt: number, speedNorm: number, isBoosting: boolean, active: boolean) {
    if (!this.ctx || !this.windGain || !this.windFilter || this.muted) return;

    const targetGain = active ? 0.018 + speedNorm * 0.048 + (isBoosting ? 0.042 : 0) : 0.012;
    const targetFreq = active ? 230 + speedNorm * 420 + (isBoosting ? 310 : 0) : 200;
    this.windGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.08);
    this.windFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.08);

    // Continuous Starry-Night & Fireflies soundtrack scheduler
    this.scheduleMusic(active, isBoosting);

    // Subtle Serra da Mantiqueira night crickets ambiance
    this.cricketAccum += dt;
    if (this.cricketAccum > 2.8) {
      this.cricketAccum = 0;
      if (Math.random() < 0.58) {
        this.playNightCricket();
      }
    }

    if (!active) return;

    // Gentle sleigh bell jingles synced to reindeer gallop
    const jingleRate = 2.2 + speedNorm * 2.5 + (isBoosting ? 1.5 : 0);
    this.jingleAccum += dt * jingleRate;
    if (this.jingleAccum >= 1) {
      this.jingleAccum -= 1;
      this.playSleighBell(this.jingleStep % 2 === 0 ? 0.72 : 0.44);
      this.jingleStep++;
    }
  }

  private scheduleMusic(active: boolean, isBoosting: boolean) {
    if (!this.ctx || !this.musicGain || this.muted) return;

    const stepDur = isBoosting ? 0.215 : active ? 0.245 : 0.275;
    const lookahead = 0.16;

    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < this.ctx.currentTime + lookahead) {
      const bar = Math.floor(this.stepIndex / 8) % 16;
      const beatInBar = this.stepIndex % 8;
      const t = this.nextNoteTime;

      const root = ChristmasAudio.CHORD_ROOTS[bar];
      const fifth = ChristmasAudio.CHORD_FIFTHS[bar];
      const third = ChristmasAudio.CHORD_THIRDS[bar];
      const color = ChristmasAudio.CHORD_COLORS[bar];

      // 1. Warm atmospheric string pad on every bar change
      if (beatInBar === 0) {
        const barDur = stepDur * 8.2;
        this.playStringPad(this.ctx, this.musicGain, this.reverbSend, root * 0.5, t, barDur, 0.044);
        this.playStringPad(this.ctx, this.musicGain, this.reverbSend, fifth, t, barDur, 0.032);
        this.playStringPad(this.ctx, this.musicGain, this.reverbSend, color, t, barDur, 0.022);
      }

      // 2. Flowing acoustic harp / nylon fingerpicking arpeggio (firefly breeze)
      const arpPattern = [root, fifth, third * 2, color, fifth, third * 2, color, fifth];
      const arpFreq = arpPattern[beatInBar];
      this.playHarpNote(
        this.ctx,
        this.musicGain,
        this.reverbSend,
        arpFreq,
        t,
        beatInBar === 0 ? 0.068 : 0.044,
        0.58,
        (beatInBar % 2 === 0 ? -1 : 1) * 0.22
      );

      // 3. Crystalline starlight celesta melody
      const mel = ChristmasAudio.MELODY_HZ[this.stepIndex % ChristmasAudio.MELODY_HZ.length];
      if (mel > 0) {
        this.playCelestaNote(
          this.ctx,
          this.musicGain,
          this.reverbSend,
          mel,
          t,
          active ? 0.072 : 0.055,
          0.74
        );
      }

      // 4. Delicate firefly & starlight sparkle harmonics on breathing off-beats
      if (beatInBar === 3 || beatInBar === 6) {
        const sparkIdx = (bar * 3 + beatInBar) % ChristmasAudio.FIREFLY_TWINKLES.length;
        const pan = beatInBar === 3 ? -0.45 : 0.45;
        this.playFireflySparkle(
          this.ctx,
          this.musicGain,
          this.reverbSend,
          ChristmasAudio.FIREFLY_TWINKLES[sparkIdx],
          t + stepDur * 0.35,
          0.022,
          pan
        );
      }

      // 5. Soft brushed pandeiro whisper during active flight
      if (active && (beatInBar === 2 || beatInBar === 6)) {
        this.playShaker(t, 0.011);
      }

      this.nextNoteTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % 128;
    }
  }

  private playStringPad(
    ctx: BaseAudioContext,
    dryOut: AudioNode,
    wetOut: AudioNode | null,
    freq: number,
    time: number,
    dur: number,
    vol: number
  ) {
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(freq * 0.9975, time);
    oscB.frequency.setValueAtTime(freq * 1.0025, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);
    filter.frequency.linearRampToValueAtTime(760, time + dur * 0.45);
    filter.frequency.linearRampToValueAtTime(440, time + dur);
    filter.Q.value = 0.7;

    const attack = Math.min(0.45, dur * 0.25);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + attack);
    gain.gain.setValueAtTime(vol * 0.88, time + Math.max(attack, dur - 0.55));
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(dryOut);
    if (wetOut) gain.connect(wetOut);

    oscA.start(time);
    oscB.start(time);
    oscA.stop(time + dur + 0.05);
    oscB.stop(time + dur + 0.05);
  }

  private playHarpNote(
    ctx: BaseAudioContext,
    dryOut: AudioNode,
    wetOut: AudioNode | null,
    freq: number,
    time: number,
    vol: number,
    dur: number,
    pan = 0
  ) {
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const overGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);
    overGain.gain.value = 0.18;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1450, time);
    filter.frequency.exponentialRampToValueAtTime(360, time + dur);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(filter);
    overtone.connect(overGain);
    overGain.connect(filter);
    filter.connect(gain);

    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, time);
      gain.connect(panner);
      panner.connect(dryOut);
      if (wetOut) panner.connect(wetOut);
    } else {
      gain.connect(dryOut);
      if (wetOut) gain.connect(wetOut);
    }

    osc.start(time);
    overtone.start(time);
    osc.stop(time + dur + 0.03);
    overtone.stop(time + dur + 0.03);
  }

  private playCelestaNote(
    ctx: BaseAudioContext,
    dryOut: AudioNode,
    wetOut: AudioNode | null,
    freq: number,
    time: number,
    vol: number,
    dur: number
  ) {
    const osc = ctx.createOscillator();
    const oscOct = ctx.createOscillator();
    const oscBell = ctx.createOscillator();
    const octGain = ctx.createGain();
    const bellGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);
    oscOct.type = 'sine';
    oscOct.frequency.setValueAtTime(freq * 2, time);
    oscBell.type = 'sine';
    oscBell.frequency.setValueAtTime(freq * 3, time);

    octGain.gain.value = 0.2;
    bellGain.gain.value = 0.045;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    oscOct.connect(octGain);
    octGain.connect(gain);
    oscBell.connect(bellGain);
    bellGain.connect(gain);

    gain.connect(dryOut);
    if (wetOut) gain.connect(wetOut);

    osc.start(time);
    oscOct.start(time);
    oscBell.start(time);
    osc.stop(time + dur + 0.04);
    oscOct.stop(time + dur + 0.04);
    oscBell.stop(time + dur + 0.04);
  }

  private playFireflySparkle(
    ctx: BaseAudioContext,
    dryOut: AudioNode,
    wetOut: AudioNode | null,
    freq: number,
    time: number,
    vol: number,
    pan: number
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const dur = 0.42;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(gain);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(pan, time);
      gain.connect(panner);
      panner.connect(dryOut);
      if (wetOut) panner.connect(wetOut);
    } else {
      gain.connect(dryOut);
      if (wetOut) gain.connect(wetOut);
    }

    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  private playShaker(time: number, vol: number) {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4800;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicGain);
    src.start(time, Math.random() * 0.5, 0.05);
  }

  private playNightCricket() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (let p = 0; p < 3; p++) {
      const t = now + p * 0.058;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4150 + Math.random() * 140, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.0055, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.036);
    }
  }

  private playSleighBell(accent: number) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs = [2480, 3130, 3960];

    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f + (Math.random() - 0.5) * 45, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime((0.015 * accent) / (idx + 1), now + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    });
  }

  public playGiftLaunch(withSantaHoHoHo = false) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const puff = this.ctx.createBufferSource();
      puff.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(360, now + 0.25);
      const pGain = this.ctx.createGain();
      pGain.gain.setValueAtTime(0.085, now);
      pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      puff.connect(bp);
      bp.connect(pGain);
      pGain.connect(this.masterGain);
      puff.start(now, 0, 0.28);
    }

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.22);
    gain.gain.setValueAtTime(0.105, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);

    if (withSantaHoHoHo) {
      const hoNotes = [196, 174.6, 220];
      hoNotes.forEach((f, idx) => {
        if (!this.ctx || !this.masterGain) return;
        const t = now + idx * 0.13;
        const hOsc = this.ctx.createOscillator();
        const hFilt = this.ctx.createBiquadFilter();
        const hGain = this.ctx.createGain();
        hOsc.type = 'sawtooth';
        hOsc.frequency.setValueAtTime(f, t);
        hOsc.frequency.linearRampToValueAtTime(f * 0.88, t + 0.1);
        hFilt.type = 'lowpass';
        hFilt.frequency.value = 540;
        hGain.gain.setValueAtTime(0.001, t);
        hGain.gain.linearRampToValueAtTime(0.072, t + 0.02);
        hGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        hOsc.connect(hFilt);
        hFilt.connect(hGain);
        hGain.connect(this.masterGain);
        hOsc.start(t);
        hOsc.stop(t + 0.12);
      });
    }
  }

  public playGiftDelivered(isPerfect = false) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const notes = isPerfect
      ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
      : [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(isPerfect ? 0.13 : 0.105, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.48);

      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.5);
    });

    const cheerT = now + 0.12;
    [784, 988, 1175].forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = cheerT + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, t + 0.07);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.16);
    });

    if (this.noiseBuffer) {
      const fwT = now + 0.16;
      const fwSrc = this.ctx.createBufferSource();
      fwSrc.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, fwT);
      bp.frequency.exponentialRampToValueAtTime(320, fwT + 0.35);
      const fwGain = this.ctx.createGain();
      fwGain.gain.setValueAtTime(0.085, fwT);
      fwGain.gain.exponentialRampToValueAtTime(0.001, fwT + 0.36);
      fwSrc.connect(bp);
      bp.connect(fwGain);
      fwGain.connect(this.masterGain);
      fwSrc.start(fwT, 0.2, 0.38);
    }
  }

  public playCollectStar() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    [1046.5, 1318.5, 1567.98, 2093.0].forEach((f, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.035;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.26);
      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  public playStarRing(chainCount = 1) {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const pitchMul = Math.min(1.5, 1 + (chainCount - 1) * 0.08);
    const notes = [587.33, 880, 1174.66, 1760];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + i * 0.04;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * pitchMul, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.085, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.32);

      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.34);
    });
  }

  public playBarrelRoll() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    if (this.noiseBuffer) {
      const whoosh = this.ctx.createBufferSource();
      whoosh.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, now);
      bp.frequency.exponentialRampToValueAtTime(1400, now + 0.25);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.55);
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.001, now);
      wGain.gain.linearRampToValueAtTime(0.085, now + 0.12);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      whoosh.connect(bp);
      bp.connect(wGain);
      wGain.connect(this.masterGain);
      whoosh.start(now, 0.1, 0.6);
    }

    [659.25, 880, 1174.66, 1567.98].forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.06, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playVictoryFanfare() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const melody = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];
    const times = [0, 0.1, 0.2, 0.32, 0.48, 0.58, 0.72, 0.88];
    melody.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const t = now + times[idx];
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);
      osc.connect(gain);
      gain.connect(this.masterGain);
      if (this.reverbSend) gain.connect(this.reverbSend);
      osc.start(t);
      osc.stop(t + 0.75);
    });
  }

  public async renderOfflineSoundtrack(
    videoDuration: number,
    deliveryCues: Array<{ launchVideoT: number; landVideoT: number; isPerfect: boolean }>,
    barDuration = 1.92
  ): Promise<AudioBuffer | null> {
    if (this.muted) return null;
    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) return null;

    const sampleRate = 44100;
    const totalSamples = Math.max(sampleRate, Math.ceil(videoDuration * sampleRate));
    const offline = new OfflineCtx(2, totalSamples, sampleRate);

    const masterGain = offline.createGain();
    masterGain.gain.setValueAtTime(0.001, 0);
    masterGain.gain.linearRampToValueAtTime(0.54, Math.min(0.45, videoDuration * 0.1));
    if (videoDuration > 1.2) {
      masterGain.gain.setValueAtTime(0.54, videoDuration - 0.85);
      masterGain.gain.linearRampToValueAtTime(0.001, videoDuration);
    }
    masterGain.connect(offline.destination);

    const musicGain = offline.createGain();
    musicGain.gain.value = 0.64;
    musicGain.connect(masterGain);

    // Offline starry-night hall reverb
    const reverbNode = offline.createConvolver();
    reverbNode.buffer = this.createStarlightReverbImpulse(offline, 1.8);
    const reverbSend = offline.createGain();
    reverbSend.gain.value = 0.42;
    reverbSend.connect(reverbNode);
    reverbNode.connect(musicGain);

    // Reusable 2s soft noise buffer
    const noiseLen = sampleRate * 2;
    const noiseBuf = offline.createBuffer(1, noiseLen, sampleRate);
    const nData = noiseBuf.getChannelData(0);
    let b0 = 0;
    for (let i = 0; i < noiseLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.97 * b0 + 0.03 * white;
      nData[i] = b0 * 2.2;
    }

    // Soft Mantiqueira night breeze
    const windSrc = offline.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = offline.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 360;
    windFilter.Q.value = 1.1;
    const windGain = offline.createGain();
    windGain.gain.value = 0.042;
    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(masterGain);
    windSrc.start(0);
    windSrc.stop(videoDuration);

    const stepDur = Math.max(0.12, barDuration / 8);
    let stepIdx = 0;
    for (let t = 0.05; t < videoDuration - 0.25; t += stepDur) {
      const bar = Math.floor(stepIdx / 8) % 16;
      const beatInBar = stepIdx % 8;

      const root = ChristmasAudio.CHORD_ROOTS[bar];
      const fifth = ChristmasAudio.CHORD_FIFTHS[bar];
      const third = ChristmasAudio.CHORD_THIRDS[bar];
      const color = ChristmasAudio.CHORD_COLORS[bar];

      if (beatInBar === 0) {
        const barDur = Math.min(stepDur * 8.2, Math.max(0.25, videoDuration - t - 0.05));
        this.playStringPad(offline, musicGain, reverbSend, root * 0.5, t, barDur, 0.044);
        this.playStringPad(offline, musicGain, reverbSend, fifth, t, barDur, 0.032);
        this.playStringPad(offline, musicGain, reverbSend, color, t, barDur, 0.022);
      }

      const arpPattern = [root, fifth, third * 2, color, fifth, third * 2, color, fifth];
      const arpFreq = arpPattern[beatInBar];
      this.playHarpNote(
        offline,
        musicGain,
        reverbSend,
        arpFreq,
        t,
        beatInBar === 0 ? 0.068 : 0.044,
        Math.min(0.58, Math.max(0.15, videoDuration - t - 0.04)),
        (beatInBar % 2 === 0 ? -1 : 1) * 0.22
      );

      const mel = ChristmasAudio.MELODY_HZ[stepIdx % ChristmasAudio.MELODY_HZ.length];
      if (mel > 0) {
        this.playCelestaNote(
          offline,
          musicGain,
          reverbSend,
          mel,
          t,
          0.07,
          Math.min(0.74, Math.max(0.16, videoDuration - t - 0.04))
        );
      }

      if ((beatInBar === 3 || beatInBar === 6) && t + stepDur * 0.35 < videoDuration - 0.3) {
        const sparkIdx = (bar * 3 + beatInBar) % ChristmasAudio.FIREFLY_TWINKLES.length;
        const pan = beatInBar === 3 ? -0.45 : 0.45;
        this.playFireflySparkle(
          offline,
          musicGain,
          reverbSend,
          ChristmasAudio.FIREFLY_TWINKLES[sparkIdx],
          t + stepDur * 0.35,
          0.022,
          pan
        );
      }

      if (beatInBar === 2 || beatInBar === 6) {
        const sSrc = offline.createBufferSource();
        sSrc.buffer = noiseBuf;
        const hp = offline.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 4800;
        const sGain = offline.createGain();
        sGain.gain.setValueAtTime(0.0001, t);
        sGain.gain.linearRampToValueAtTime(0.011, t + 0.006);
        sGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
        sSrc.connect(hp);
        hp.connect(sGain);
        sGain.connect(musicGain);
        sSrc.start(t, (stepIdx * 0.13) % 1.2, 0.05);
      }

      // Gentle sleigh bells every 2 steps
      if (stepIdx % 2 === 0) {
        const accent = stepIdx % 4 === 0 ? 0.72 : 0.44;
        [2480, 3130, 3960].forEach((bf, bIdx) => {
          const bOsc = offline.createOscillator();
          const bGain = offline.createGain();
          bOsc.type = 'sine';
          bOsc.frequency.setValueAtTime(bf, t);
          bGain.gain.setValueAtTime(0.0001, t);
          bGain.gain.exponentialRampToValueAtTime((0.014 * accent) / (bIdx + 1), t + 0.006);
          bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
          bOsc.connect(bGain);
          bGain.connect(masterGain);
          bOsc.start(t);
          bOsc.stop(Math.min(videoDuration, t + 0.14));
        });
      }

      stepIdx = (stepIdx + 1) % 128;
    }

    // Synced parachute launch & delivery celebration SFX
    for (const cue of deliveryCues) {
      if (cue.launchVideoT >= 0 && cue.launchVideoT < videoDuration - 0.3) {
        const lt = cue.launchVideoT;
        const osc = offline.createOscillator();
        const gain = offline.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(560, lt);
        osc.frequency.exponentialRampToValueAtTime(240, lt + 0.22);
        gain.gain.setValueAtTime(0.1, lt);
        gain.gain.exponentialRampToValueAtTime(0.001, lt + 0.24);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(lt);
        osc.stop(Math.min(videoDuration, lt + 0.25));
      }

      if (cue.landVideoT >= 0 && cue.landVideoT < videoDuration - 0.4) {
        const dt = cue.landVideoT;
        const notes = cue.isPerfect
          ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
          : [523.25, 659.25, 783.99, 987.77, 1174.66];
        notes.forEach((freq, i) => {
          const nt = dt + i * 0.055;
          if (nt >= videoDuration - 0.05) return;
          const osc = offline.createOscillator();
          const gain = offline.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, nt);
          gain.gain.setValueAtTime(0.001, nt);
          gain.gain.exponentialRampToValueAtTime(cue.isPerfect ? 0.13 : 0.105, nt + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0008, nt + 0.45);
          osc.connect(gain);
          gain.connect(masterGain);
          gain.connect(reverbSend);
          osc.start(nt);
          osc.stop(Math.min(videoDuration, nt + 0.48));
        });

        const fwT = dt + 0.14;
        if (fwT < videoDuration - 0.2) {
          const fwSrc = offline.createBufferSource();
          fwSrc.buffer = noiseBuf;
          const bp = offline.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1400, fwT);
          bp.frequency.exponentialRampToValueAtTime(320, fwT + 0.35);
          const fwGain = offline.createGain();
          fwGain.gain.setValueAtTime(0.08, fwT);
          fwGain.gain.exponentialRampToValueAtTime(0.001, fwT + 0.36);
          fwSrc.connect(bp);
          bp.connect(fwGain);
          fwGain.connect(masterGain);
          fwSrc.start(fwT, 0.2, 0.38);
        }
      }
    }

    // Finale fanfare in the last 2.1 seconds
    const finStart = Math.max(0.1, videoDuration - 2.1);
    const finNotes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5, 1318.51, 1567.98];
    const finOffsets = [0, 0.1, 0.2, 0.32, 0.48, 0.58, 0.72, 0.88];
    finNotes.forEach((freq, idx) => {
      const nt = finStart + finOffsets[idx];
      if (nt >= videoDuration - 0.1) return;
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, nt);
      gain.gain.setValueAtTime(0.001, nt);
      gain.gain.exponentialRampToValueAtTime(0.115, nt + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, Math.min(videoDuration - 0.02, nt + 0.65));
      osc.connect(gain);
      gain.connect(masterGain);
      gain.connect(reverbSend);
      osc.start(nt);
      osc.stop(Math.min(videoDuration, nt + 0.7));
    });

    try {
      return await offline.startRendering();
    } catch {
      return null;
    }
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
