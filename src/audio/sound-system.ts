/**
 * Procedural sound system using Web Audio API.
 * All sounds are synthesized — no audio files needed.
 */
export class SoundSystem {
  private ctx: AudioContext | null = null;
  private masterGain!: GainNode;
  private muted = false;
  private initialized = false;

  // Ambient layers
  private waveGain!: GainNode;
  private windGain!: GainNode;

  /** Must be called from user gesture (click/key) to unlock AudioContext */
  init(): void {
    if (this.initialized) return;
    this.ctx = new AudioContext();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.3;
    this.masterGain.connect(this.ctx.destination);

    // Wave ambient: filtered noise with rhythmic volume
    this.waveGain = this.ctx.createGain();
    this.waveGain.gain.value = 0;
    this.waveGain.connect(this.masterGain);
    this.startWaveAmbient();

    // Wind ambient: bandpass filtered noise
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    this.windGain.connect(this.masterGain);
    this.startWindAmbient();

    this.initialized = true;
  }

  private startWaveAmbient(): void {
    if (!this.ctx) return;
    // Brown noise (filtered white noise) for waves
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = lastOut * 3.5;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    // Low-pass filter for deep wave sound
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 250;

    // Rhythmic volume modulation (wave rhythm)
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.15; // ~7 sec wave period
    lfo.connect(lfoGain);
    lfoGain.gain.value = 0.3;
    lfoGain.connect(this.waveGain.gain);

    source.connect(lpf);
    lpf.connect(this.waveGain);
    source.start();
    lfo.start();
  }

  private startWindAmbient(): void {
    if (!this.ctx) return;
    // White noise through bandpass for wind
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const bpf = this.ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.value = 1200;
    bpf.Q.value = 0.5;

    source.connect(bpf);
    bpf.connect(this.windGain);
    source.start();
  }

  /** Update ambient sound levels based on weather */
  updateAmbient(windSpeed: number, waveHeight: number): void {
    if (!this.ctx || this.muted) return;
    // Wave volume: louder with bigger waves (0.1 base + wave contribution)
    const waveVol = Math.min(0.8, 0.1 + waveHeight * 0.4 + windSpeed * 0.02);
    this.waveGain.gain.setTargetAtTime(waveVol, this.ctx.currentTime, 0.5);

    // Wind volume: directly proportional to wind speed
    const windVol = Math.min(0.6, windSpeed * 0.04);
    this.windGain.gain.setTargetAtTime(windVol, this.ctx.currentTime, 0.5);
  }

  /** Play a short bite/nibble alert sound */
  playBite(): void {
    if (!this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.4, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.15);
  }

  /** Play splash sound */
  playSplash(): void {
    if (!this.ctx || this.muted) return;
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.2);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = 1 - i / bufferSize;
      data[i] = (Math.random() * 2 - 1) * env * env;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.value = 2000;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.3;
    source.connect(lpf);
    lpf.connect(gain);
    gain.connect(this.masterGain);
    source.start();
  }

  /** Play reel clicking sound */
  playReel(): void {
    if (!this.ctx || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 2000;
    gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, this.ctx.currentTime + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.05);
  }

  /** Play catch celebration sound (ascending arpeggio) */
  playCatch(): void {
    if (!this.ctx || this.muted) return;
    const notes = [523, 659, 784, 1047]; // C5 E5 G5 C6
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t = this.ctx!.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.3, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

  /** Toggle mute */
  toggle(): void {
    this.muted = !this.muted;
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : 0.3;
    }
  }

  isMuted(): boolean { return this.muted; }
}
