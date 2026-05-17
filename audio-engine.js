/**
 * 星愿瓶 — 音频引擎 v8
 * 双层架构：高质感合成钢琴 + 多层环境声
 *
 * v8 改进（10轮迭代）：
 * - 白噪声基础音量全面下调 60-70%，钢琴更突出
 * - 雨声三层架构：body低频 + splash中频 + tick高频共振峰
 * - 风声双层架构：sub低频涌动 + mid主体，风阵变化更自然
 * - 钢琴合成精简至 7 振荡器，更柔和 attack(8ms) 和 release
 * - 混响 20ms pre-delay + 高频衰减尾部，空间感更真实
 * - 四个 SFX 全部重写：水滴共鸣、风铃泛音、开瓶质感、保存微光
 * - 四场景独立音量曲线（letter/wait/drift/home）
 * - 压缩器柔化(knee=15, ratio=2.5) + 软限制器(knee=3)
 * - 噪声 buffer 缩短(6s/5s) + reverb 3s，减少内存和 CPU
 * - rain/wind stop 统一用 forEach 清理节点
 */

class AudioEngine {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.initialized = false;
        this.playing = false;

        this.rainGain = null;
        this.windGain = null;
        this.pianoGain = null;
        this.sfxGain = null;

        this.rainNode = null;
        this.windNode = null;
        this.activeNotes = [];
        this.currentMood = null;

        this._pianoTimer = null;
        this._transitionTimer = null;
        this._noteTimers = [];
        this._stopGeneration = 0;

        this.fadeTime = 3;

        // Sample buffers (loaded externally or generated)
        this._sampleBuffers = null;
        this._samplesLoaded = false;
    }

    // ═══════════════════════════════════════════
    // Initialization
    // ═══════════════════════════════════════════
    init() {
        if (this.initialized) return;
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();

        this.master = this.ctx.createGain();
        this.master.gain.value = 0;

        // Gentle compressor — smooths dynamics without squashing
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -20;
        this.compressor.knee.value = 15;
        this.compressor.ratio.value = 2.5;
        this.compressor.attack.value = 0.005;
        this.compressor.release.value = 0.35;
        this.master.connect(this.compressor);

        // Soft limiter — prevents clipping transparently
        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.value = -4;
        this.limiter.knee.value = 3;
        this.limiter.ratio.value = 12;
        this.limiter.attack.value = 0.002;
        this.limiter.release.value = 0.15;
        this.compressor.connect(this.limiter);
        this.limiter.connect(this.ctx.destination);

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.value = 0;
        this.rainPanner = this.ctx.createStereoPanner();
        this.rainPanner.pan.value = -0.3;
        this.rainGain.connect(this.rainPanner).connect(this.master);

        this.windGain = this.ctx.createGain();
        this.windGain.gain.value = 0;
        this.windPanner = this.ctx.createStereoPanner();
        this.windPanner.pan.value = 0.4;
        this.windGain.connect(this.windPanner).connect(this.master);

        this.pianoGain = this.ctx.createGain();
        this.pianoGain.gain.value = 0;
        this.pianoGain.connect(this.master);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.45;
        this.sfxGain.connect(this.master);

        this.reverb = this._createReverb();
        this.reverbSend = this.ctx.createGain();
        this.reverbSend.gain.value = 0.25;
        this.reverb.connect(this.reverbSend).connect(this.master);

        this.initialized = true;

        // Generate high-quality samples in background
        setTimeout(() => this.generateSamples(), 100);

        // Pause audio when page is hidden (saves battery)
        this._onVisibilityChange = () => {
            if (document.hidden && this.ctx && this.ctx.state === 'running') {
                this.ctx.suspend();
            } else if (!document.hidden && this.ctx && this.ctx.state === 'suspended' && this.playing) {
                this.ctx.resume();
            }
        };
        document.addEventListener('visibilitychange', this._onVisibilityChange);
        // iOS Safari fallback — pagehide fires more reliably than visibilitychange
        window.addEventListener('pagehide', () => {
            if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
        });
    }

    // ═══════════════════════════════════════════
    // Sample Generation — Additive Synthesis
    // ═══════════════════════════════════════════
    /**
     * Generate high-quality piano samples via additive synthesis.
     * Covers C3-B5 (MIDI 48-83) — 36 notes, enough for ambient melodies.
     * Each sample: multiple harmonics + inharmonicity + body resonance + noise attack.
     */
    generateSamples() {
        if (!this.ctx) this.init();
        this._sampleBuffers = {};
        const rate = this.ctx.sampleRate;
        const noteNames = [];

        for (let midi = 48; midi <= 83; midi++) {
            const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
            const octave = Math.floor(midi / 12) - 1;
            const name = names[midi % 12] + octave;
            noteNames.push(name);

            const freq = 440 * Math.pow(2, (midi - 69) / 12);
            const duration = midi < 60 ? 2.5 : midi < 72 ? 2.0 : 1.5;
            const len = Math.floor(rate * duration);
            const buf = this.ctx.createBuffer(1, len, rate);
            const data = buf.getChannelData(0);

            // Piano harmonic series with inharmonicity
            const inharmonicity = 0.0002 * Math.pow(freq / 261.6, 2);
            const harmonics = [
                { n: 1, amp: 1.0 },
                { n: 2, amp: 0.6 },
                { n: 3, amp: 0.35 },
                { n: 4, amp: 0.2 },
                { n: 5, amp: 0.12 },
                { n: 6, amp: 0.07 },
                { n: 7, amp: 0.04 },
                { n: 8, amp: 0.025 },
                { n: 9, amp: 0.015 },
                { n: 10, amp: 0.008 },
                // Slightly detuned partial for warmth
                { n: 1, amp: 0.15, detune: 0.5 },
                { n: 1, amp: 0.12, detune: -0.5 },
            ];

            // ADSR parameters (dynamically scaled by pitch)
            const pitchFactor = (midi - 48) / 35; // 0=low, 1=high
            const attack = 0.003 + pitchFactor * 0.005;
            const decay = 0.3 + pitchFactor * 0.2;
            const sustainLevel = 0.3 - pitchFactor * 0.1;
            const release = 0.8 + pitchFactor * 0.5;

            // Body resonance frequencies (sympathetic vibrations)
            const bodyFreqs = [freq * 0.5, freq * 1.5, freq * 2.0, freq * 3.0];
            const bodyAmps = [0.08, 0.03, 0.02, 0.01];

            for (let i = 0; i < len; i++) {
                const t = i / rate;
                let sample = 0;

                // Sum harmonics with inharmonicity
                for (const h of harmonics) {
                    const hFreq = freq * h.n * (1 + inharmonicity * h.n * h.n) + (h.detune || 0);
                    sample += h.amp * Math.sin(2 * Math.PI * hFreq * t);
                }

                // Body resonance (decays faster than harmonics)
                for (let b = 0; b < bodyFreqs.length; b++) {
                    const bodyDecay = Math.exp(-t * (4 + b * 2));
                    sample += bodyAmps[b] * Math.sin(2 * Math.PI * bodyFreqs[b] * t) * bodyDecay;
                }

                // ADSR envelope
                let env;
                if (t < attack) {
                    env = t / attack; // Attack
                } else if (t < attack + decay) {
                    env = 1.0 - (1.0 - sustainLevel) * ((t - attack) / decay); // Decay
                } else if (t < duration - release) {
                    env = sustainLevel; // Sustain
                } else {
                    env = sustainLevel * Math.exp(-(t - (duration - release)) / (release * 0.4)); // Release
                }

                // Hammer noise (first 10ms)
                if (t < 0.01) {
                    const noise = (Math.random() * 2 - 1) * 0.3 * (1 - t / 0.01);
                    sample += noise;
                }

                data[i] = sample * env * 0.3; // Master gain to prevent clipping
            }

            this._sampleBuffers[name] = buf;
        }

        this._samplesLoaded = true;
        console.log(`[Audio] 生成了 ${noteNames.length} 个钢琴采样`);
    }

    // ═══════════════════════════════════════════
    // Reverb — Improved IR
    // ═══════════════════════════════════════════
    _createReverb() {
        const convolver = this.ctx.createConvolver();
        const rate = this.ctx.sampleRate;
        const duration = 3.0;
        const len = rate * duration;
        const buf = this.ctx.createBuffer(2, len, rate);

        for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            const preDelay = Math.floor(rate * 0.02);  // 20ms pre-delay for studio feel
            for (let i = 0; i < preDelay; i++) d[i] = 0;

            // Early reflections — natural room pattern with better spacing
            const reflections = [
                { delay: 0.008, gain: 0.50, pan: 0.25 },
                { delay: 0.019, gain: 0.42, pan: -0.18 },
                { delay: 0.031, gain: 0.34, pan: 0.12 },
                { delay: 0.044, gain: 0.28, pan: -0.10 },
                { delay: 0.062, gain: 0.22, pan: 0.15 },
                { delay: 0.083, gain: 0.17, pan: -0.07 },
                { delay: 0.110, gain: 0.13, pan: 0.08 },
                { delay: 0.140, gain: 0.09, pan: -0.04 },
                { delay: 0.175, gain: 0.06, pan: 0.05 },
            ];
            reflections.forEach(r => {
                const idx = preDelay + Math.floor(r.delay * rate);
                const pan = ch === 0 ? (0.5 + r.pan * 0.5) : (0.5 - r.pan * 0.5);
                const jitter = 0.8 + Math.random() * 0.4;
                if (idx < len) d[idx] = (Math.random() * 2 - 1) * r.gain * pan * jitter;
            });

            // Diffuse tail — frequency-dependent decay (highs die faster)
            const tailStart = preDelay + Math.floor(0.15 * rate);
            // Simple low-pass effect: store previous sample for one-pole smoothing
            let prev = 0;
            const smoothing = 0.15;  // higher = more high-frequency damping
            for (let i = tailStart; i < len; i++) {
                const t = (i - tailStart) / (len - tailStart);
                const mod = 1 + 0.25 * Math.sin(2 * Math.PI * 0.5 * t + ch * 1.2);
                const raw = (Math.random() * 2 - 1) * Math.exp(-3.0 * t) * mod;
                // One-pole lowpass for natural high-freq rolloff in tail
                prev = prev + smoothing * (raw - prev);
                d[i] = prev * 1.8;  // compensate for lowpass attenuation
            }
        }

        convolver.buffer = buf;
        return convolver;
    }

    // ═══════════════════════════════════════════
    // Piano — High-Quality Synthesis
    // ═══════════════════════════════════════════
    _noteToFreq(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    _keyToMidi(key) {
        if (typeof key === 'number') return key;
        const num = parseInt(key);
        if (!isNaN(num)) return num;
        const names = { 'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11 };
        const match = key.match(/^([A-G]#?)(\d+)$/);
        if (match) return (parseInt(match[2]) + 1) * 12 + (names[match[1]] || 0);
        return 60;
    }

    _midiToName(midi) {
        const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
        const octave = Math.floor(midi / 12) - 1;
        return names[midi % 12] + octave;
    }

    pianoNote(freq, time, duration, velocity) {
        if (!this.ctx) return;
        const c = this.ctx;

        // If samples loaded, use them
        if (this._samplesLoaded && this._sampleBuffers) {
            const midi = Math.round(12 * Math.log2(freq / 440) + 69);
            const name = this._midiToName(midi);
            // Find closest sample
            const keys = Object.keys(this._sampleBuffers);
            let bestKey = keys.reduce((a, b) =>
                Math.abs(this._keyToMidi(a) - midi) < Math.abs(this._keyToMidi(b) - midi) ? a : b
            );
            // Try by note name first
            if (this._sampleBuffers[name]) bestKey = name;

            const buffer = this._sampleBuffers[bestKey];
            if (buffer) {
                const src = c.createBufferSource();
                src.buffer = buffer;
                // Clamp playbackRate to ±3 semitones for natural sound
                const ratio = freq / this._noteToFreq(this._keyToMidi(bestKey));
                src.playbackRate.value = Math.max(0.84, Math.min(1.19, ratio));

                // Velocity-sensitive envelope — soft hammer
                const vel = Math.max(0.15, Math.min(0.85, velocity));
                const env = c.createGain();
                env.gain.setValueAtTime(0, time);
                env.gain.linearRampToValueAtTime(vel * 0.7, time + 0.008);
                env.gain.exponentialRampToValueAtTime(vel * 0.40, time + duration * 0.25);
                env.gain.exponentialRampToValueAtTime(vel * 0.18, time + duration * 0.6);
                env.gain.exponentialRampToValueAtTime(0.001, time + duration);

                // Warm brightness filter — velocity opens it gently
                const filter = c.createBiquadFilter();
                filter.type = 'lowpass';
                const brightFreq = freq * (1.8 + vel * 3.5);
                filter.frequency.setValueAtTime(Math.min(brightFreq, 10000), time);
                filter.frequency.exponentialRampToValueAtTime(freq * 1.1, time + duration * 0.45);
                filter.Q.value = 0.3;

                src.connect(env).connect(filter).connect(this.pianoGain);
                filter.connect(this.reverb);
                src.start(time);
                src.stop(time + duration + 0.1);

                const note = { nodes: [src, env, filter], oscillators: [] };
                this.activeNotes.push(note);
                const timer = setTimeout(() => {
                    try { src.disconnect(); } catch(e) {}
                    this.activeNotes = this.activeNotes.filter(n => n !== note);
                    const idx = this._noteTimers.indexOf(timer);
                    if (idx !== -1) this._noteTimers.splice(idx, 1);
                }, (duration + 0.2) * 1000);
                this._noteTimers.push(timer);
                return;
            }
        }

        // Synthesis mode: 9 oscillators + filters (richer piano tone)
        const nodes = [];
        const inharmonic = 1.003 + (freq - 100) * 0.000008;

        // Oscillator configs: [type, freqMult, gainMult, detuneCents]
        // 7 oscillators: warm fundamental + harmonics + chorus + sub
        const oscConfigs = [
            ['triangle', 1, 0.28, 0],                              // Fundamental
            ['sine', 2 * inharmonic, 0.14, 0],                     // 2nd harmonic (body)
            ['sine', 3 * inharmonic * inharmonic, 0.06, 0],        // 3rd
            ['sine', 4 * Math.pow(inharmonic, 3), 0.025, 0],       // 4th
            ['triangle', 1, 0.10, 4],                               // Chorus +
            ['triangle', 1, 0.10, -4],                              // Chorus -
            ['sine', 0.998, 0.10, 0],                               // Sub warmth
        ];

        const oscs = oscConfigs.map(cfg => {
            const osc = c.createOscillator();
            osc.type = cfg[0];
            osc.frequency.value = freq * cfg[1];
            osc.detune.value = cfg[3];
            const g = c.createGain();
            g.gain.value = velocity * cfg[2];
            osc.connect(g);
            nodes.push(osc, g);
            return { osc, gain: g };
        });

        // Dynamic filter — velocity affects brightness
        const filter = c.createBiquadFilter();
        filter.type = 'lowpass';
        const bright = Math.min(freq * (3 + velocity * 5), 14000);
        filter.frequency.setValueAtTime(bright, time);
        filter.frequency.exponentialRampToValueAtTime(freq * 1.4, time + duration * 0.5);
        filter.Q.value = 0.5;
        nodes.push(filter);

        // ADSR — soft hammer, smooth release
        const vel = Math.max(0.15, Math.min(0.85, velocity));
        const attack = 0.008;  // Softer hammer strike
        const decayTime = Math.min(duration * 0.35, 1.0);
        const sustainLevel = vel * 0.20;
        const releaseTime = Math.min(duration * 0.4, 1.8);  // Longer release

        const env = c.createGain();
        env.gain.setValueAtTime(0, time);
        env.gain.linearRampToValueAtTime(1, time + attack);
        env.gain.exponentialRampToValueAtTime(Math.max(sustainLevel, 0.01), time + attack + decayTime);
        env.gain.setValueAtTime(sustainLevel, time + duration - releaseTime);
        env.gain.exponentialRampToValueAtTime(0.001, time + duration);
        nodes.push(env);

        // Connect: all oscillators → env → filter → output + reverb
        oscs.forEach(o => o.gain.connect(env));
        env.connect(filter);
        filter.connect(this.pianoGain);
        filter.connect(this.reverb);

        // Start/stop
        const stopTime = time + duration + 0.1;
        oscs.forEach(o => { o.osc.start(time); o.osc.stop(stopTime); });

        const note = { nodes, oscillators: oscs.map(o => o.osc) };
        this.activeNotes.push(note);

        const timer = setTimeout(() => {
            nodes.forEach(n => { try { n.disconnect(); } catch (e) {} });
            this.activeNotes = this.activeNotes.filter(n => n !== note);
            const idx = this._noteTimers.indexOf(timer);
            if (idx !== -1) this._noteTimers.splice(idx, 1);
        }, (stopTime - this.ctx.currentTime) * 1000 + 300);
        this._noteTimers.push(timer);
    }

    // ═══════════════════════════════════════════
    // Piano Melody — Mood-Driven
    // ═══════════════════════════════════════════
    getMoodConfig(mood) {
        const configs = {
            vent: {
                scale: [0, 2, 3, 5, 7, 8, 10],
                baseNote: 48, tempo: 0.8, density: 0.35,
                octaveRange: 1, velocityRange: [0.3, 0.55],
                sustain: 3, rainVol: 0.04, windVol: 0.008,
                pianoVol: 0.35, rainType: 'heavy', reverbSend: 0.3
            },
            overthink: {
                scale: [0, 2, 3, 5, 7, 9, 10],
                baseNote: 52, tempo: 0.45, density: 0.6,
                octaveRange: 2, velocityRange: [0.25, 0.5],
                sustain: 1.8, rainVol: 0.025, windVol: 0.005,
                pianoVol: 0.3, rainType: 'light', reverbSend: 0.25
            },
            fear: {
                scale: [0, 1, 3, 4, 6, 7, 9, 10],
                baseNote: 60, tempo: 1.2, density: 0.2,
                octaveRange: 1, velocityRange: [0.2, 0.4],
                sustain: 4, rainVol: 0.01, windVol: 0.02,
                pianoVol: 0.25, rainType: 'wind', reverbSend: 0.35
            },
            push: {
                scale: [0, 2, 4, 5, 7, 9, 11],
                baseNote: 55, tempo: 0.5, density: 0.5,
                octaveRange: 2, velocityRange: [0.35, 0.65],
                sustain: 1.5, rainVol: 0.015, windVol: 0.004,
                pianoVol: 0.4, rainType: 'light', reverbSend: 0.2
            },
            reassure: {
                scale: [0, 2, 4, 5, 7, 9, 11],
                baseNote: 55, tempo: 0.7, density: 0.3,
                octaveRange: 1, velocityRange: [0.25, 0.45],
                sustain: 3, rainVol: 0.02, windVol: 0.005,
                pianoVol: 0.35, rainType: 'light', reverbSend: 0.25
            },
            curious: {
                scale: [0, 2, 4, 7, 9],
                baseNote: 55, tempo: 0.55, density: 0.45,
                octaveRange: 2, velocityRange: [0.3, 0.55],
                sustain: 2, rainVol: 0.015, windVol: 0.006,
                pianoVol: 0.35, rainType: 'light', reverbSend: 0.2
            }
        };
        return configs[mood] || configs.reassure;
    }

    _pianoLoop(mood) {
        if (!this.playing || !this.ctx) return;

        const cfg = this.getMoodConfig(mood);
        const now = this.ctx.currentTime;

        const roll = Math.random();
        let count;
        if (roll > cfg.density + 0.15) count = 0;
        else if (roll > cfg.density * 0.5) count = 1;
        else count = 2;

        for (let i = 0; i < count; i++) {
            const delay = i * cfg.tempo * 0.6;
            const scaleNote = cfg.scale[Math.floor(Math.random() * cfg.scale.length)];
            const octaveShift = Math.floor(Math.random() * cfg.octaveRange);
            const midiNote = cfg.baseNote + scaleNote + octaveShift * 12;
            const freq = this._noteToFreq(midiNote);
            const vel = cfg.velocityRange[0] + Math.random() * (cfg.velocityRange[1] - cfg.velocityRange[0]);
            const dur = cfg.sustain + Math.random() * 1.5;
            this.pianoNote(freq, now + delay, dur, vel);
        }

        const nextDelay = (cfg.tempo + Math.random() * cfg.tempo * 0.8) * 1000;
        this._pianoTimer = setTimeout(() => this._pianoLoop(mood), nextDelay);
    }

    // ═══════════════════════════════════════════
    // Rain — 10s Buffer + Multi-Layer Filter
    // ═══════════════════════════════════════════
    _createNoiseBuffer(duration) {
        const c = this.ctx;
        const size = c.sampleRate * duration;
        const buf = c.createBuffer(2, size, c.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
            const d = buf.getChannelData(ch);
            for (let i = 0; i < size; i++) d[i] = Math.random() * 2 - 1;
        }
        return buf;
    }

    startRain(type) {
        if (this.rainNode) this.stopRain();
        const c = this.ctx;

        if (!this._rainBuffer) this._rainBuffer = this._createNoiseBuffer(6);

        // — Layer 1: body (warm lowpass) —
        const src1 = c.createBufferSource();
        src1.buffer = this._rainBuffer;
        src1.loop = true;

        const hp1 = c.createBiquadFilter();
        hp1.type = 'highpass';
        hp1.frequency.value = 180;
        hp1.Q.value = 0.2;

        const lp1 = c.createBiquadFilter();
        lp1.type = 'lowpass';
        lp1.frequency.value = type === 'heavy' ? 1800 : type === 'light' ? 900 : 600;
        lp1.Q.value = 0.3;

        // Body gain — quieter foundation
        const bodyGain = c.createGain();
        bodyGain.gain.value = 0.6;

        // — Layer 2: splash detail (resonant bandpass) —
        const src2 = c.createBufferSource();
        src2.buffer = this._rainBuffer;
        src2.loop = true;

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = type === 'heavy' ? 3200 : 2400;
        bp.Q.value = 1.2;

        const splashGain = c.createGain();
        splashGain.gain.value = type === 'heavy' ? 0.25 : 0.15;

        // — Layer 3: high tick (tiny resonant peak for individual drops) —
        const src3 = c.createBufferSource();
        src3.buffer = this._rainBuffer;
        src3.loop = true;

        const peak = c.createBiquadFilter();
        peak.type = 'peaking';
        peak.frequency.value = type === 'heavy' ? 5500 : 4200;
        peak.Q.value = 3;
        peak.gain.value = type === 'heavy' ? 6 : 3;

        const tickGain = c.createGain();
        tickGain.gain.value = type === 'heavy' ? 0.08 : 0.04;

        // Spectral LFO on body lowpass
        const lfo = c.createOscillator();
        const lfoGain = c.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 0.06;
        lfoGain.gain.value = type === 'heavy' ? 300 : 150;
        lfo.connect(lfoGain).connect(lp1.frequency);
        lfo.start();

        // Slow amplitude modulation for natural ebb
        const ampLfo = c.createOscillator();
        const ampLfoGain = c.createGain();
        ampLfo.type = 'sine';
        ampLfo.frequency.value = 0.1;
        ampLfoGain.gain.value = 0.15;
        ampLfo.connect(ampLfoGain).connect(this.rainGain.gain);
        ampLfo.start();

        // Stereo panning LFO
        const panLfo = c.createOscillator();
        const panLfoGain = c.createGain();
        panLfo.type = 'sine';
        panLfo.frequency.value = 0.04;
        panLfoGain.gain.value = 0.2;
        panLfo.connect(panLfoGain).connect(this.rainPanner.pan);
        panLfo.start();

        // Connect all three layers
        src1.connect(hp1).connect(lp1).connect(bodyGain).connect(this.rainGain);
        src2.connect(bp).connect(splashGain).connect(this.rainGain);
        src3.connect(peak).connect(tickGain).connect(this.rainGain);
        try { this.rainGain.disconnect(this.reverb); } catch (e) {}
        this.rainGain.connect(this.reverb);

        src1.start();
        src2.start();
        src3.start();

        this.rainNode = {
            src: [src1, src2, src3], hp: hp1, lp: lp1, bp, peak,
            bodyGain, splashGain, tickGain,
            lfo, lfoGain, ampLfo, ampLfoGain, panLfo, panLfoGain, type
        };
    }

    stopRain() {
        if (!this.rainNode) return;
        const n = this.rainNode;
        // Stop & disconnect all sources (now an array)
        const srcs = Array.isArray(n.src) ? n.src : [n.src];
        srcs.forEach(s => { try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} });
        // Disconnect all filter/gain nodes
        [n.hp, n.lp, n.bp, n.peak, n.bodyGain, n.splashGain, n.tickGain,
         n.lfo, n.lfoGain, n.ampLfo, n.ampLfoGain, n.panLfo, n.panLfoGain
        ].forEach(node => { if (node) try { node.disconnect(); } catch (e) {} });
        this.rainNode = null;
    }

    startWind() {
        if (this.windNode) this.stopWind();
        const c = this.ctx;

        if (!this._windBuffer) this._windBuffer = this._createNoiseBuffer(5);

        // — Layer 1: sub-bass warmth —
        const src1 = c.createBufferSource();
        src1.buffer = this._windBuffer;
        src1.loop = true;

        const subLp = c.createBiquadFilter();
        subLp.type = 'lowpass';
        subLp.frequency.value = 200;
        subLp.Q.value = 0.4;

        const subGain = c.createGain();
        subGain.gain.value = 0.35;

        // — Layer 2: mid body —
        const src2 = c.createBufferSource();
        src2.buffer = this._windBuffer;
        src2.loop = true;

        const hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 120;
        hp.Q.value = 0.2;

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 300;
        bp.Q.value = 0.6;

        const bodyGain = c.createGain();
        bodyGain.gain.value = 0.55;

        // Spectral LFO — slow frequency sweep for natural gusts
        const lfo = c.createOscillator();
        const lfoGain = c.createGain();
        lfo.type = 'sine';
        lfo.frequency.value = 0.08;
        lfoGain.gain.value = 100;
        lfo.connect(lfoGain).connect(bp.frequency);
        lfo.start();

        // Second slower LFO for long-period gusts
        const gustLfo = c.createOscillator();
        const gustLfoGain = c.createGain();
        gustLfo.type = 'sine';
        gustLfo.frequency.value = 0.03;
        gustLfoGain.gain.value = 0.12;
        gustLfo.connect(gustLfoGain).connect(this.windGain.gain);
        gustLfo.start();

        // Amplitude LFO — breathing rhythm
        const ampLfo = c.createOscillator();
        const ampLfoGain = c.createGain();
        ampLfo.type = 'sine';
        ampLfo.frequency.value = 0.06;
        ampLfoGain.gain.value = 0.15;
        ampLfo.connect(ampLfoGain).connect(this.windGain.gain);
        ampLfo.start();

        // Stereo panning LFO
        const panLfo = c.createOscillator();
        const panLfoGain = c.createGain();
        panLfo.type = 'sine';
        panLfo.frequency.value = 0.035;
        panLfoGain.gain.value = 0.25;
        panLfo.connect(panLfoGain).connect(this.windPanner.pan);
        panLfo.start();

        // Connect layers
        src1.connect(subLp).connect(subGain).connect(this.windGain);
        src2.connect(hp).connect(bp).connect(bodyGain).connect(this.windGain);

        src1.start();
        src2.start();

        this.windNode = {
            src: [src1, src2], hp, bp, subLp, subGain, bodyGain,
            lfo, lfoGain, gustLfo, gustLfoGain,
            ampLfo, ampLfoGain, panLfo, panLfoGain
        };
    }

    stopWind() {
        if (!this.windNode) return;
        const n = this.windNode;
        const srcs = Array.isArray(n.src) ? n.src : [n.src];
        srcs.forEach(s => { try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} });
        [n.hp, n.bp, n.subLp, n.subGain, n.bodyGain,
         n.lfo, n.lfoGain, n.gustLfo, n.gustLfoGain,
         n.ampLfo, n.ampLfoGain, n.panLfo, n.panLfoGain
        ].forEach(node => { if (node) try { node.disconnect(); } catch (e) {} });
        this.windNode = null;
    }

    // ═══════════════════════════════════════════
    // Scene Sound Effects
    // ═══════════════════════════════════════════
    playWaterDrop() {
        if (!this.ctx) return;
        const c = this.ctx, now = c.currentTime;

        // Main tone — frequency sweep
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.exponentialRampToValueAtTime(200, now + 0.2);

        // Resonance body — second oscillator at lower freq
        const osc2 = c.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(400, now);
        osc2.frequency.exponentialRampToValueAtTime(120, now + 0.3);

        const g1 = c.createGain();
        g1.gain.setValueAtTime(0.18, now);
        g1.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

        const g2 = c.createGain();
        g2.gain.setValueAtTime(0.08, now);
        g2.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 2500;

        osc.connect(g1).connect(f).connect(this.sfxGain);
        osc2.connect(g2).connect(f);
        f.connect(this.reverb);
        osc.start(now);
        osc.stop(now + 0.35);
        osc2.start(now);
        osc2.stop(now + 0.45);
        osc.onended = () => {
            try { osc.disconnect(); } catch (e) {}
            try { osc2.disconnect(); } catch (e) {}
            try { g1.disconnect(); } catch (e) {}
            try { g2.disconnect(); } catch (e) {}
            try { f.disconnect(); } catch (e) {}
        };
    }

    playLetterChime() {
        if (!this.ctx) return;
        const c = this.ctx, now = c.currentTime;
        // Major triad with slight detuning for shimmer
        const notes = [
            { freq: 523.25, detune: 0 },    // C5
            { freq: 659.25, detune: 3 },    // E5 (slight sharp)
            { freq: 783.99, detune: -2 },   // G5 (slight flat)
        ];
        notes.forEach((n, i) => {
            const osc = c.createOscillator();
            osc.type = 'triangle';  // Softer than sine
            osc.frequency.value = n.freq;
            osc.detune.value = n.detune;

            // Overtone for bell-like quality
            const osc2 = c.createOscillator();
            osc2.type = 'sine';
            osc2.frequency.value = n.freq * 2.01;  // Slightly inharmonic
            const g2 = c.createGain();
            g2.gain.value = 0.025;

            const g = c.createGain();
            const t = now + i * 0.13;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.08, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.03, t + 0.3);
            g.gain.exponentialRampToValueAtTime(0.001, t + 1.2);

            osc.connect(g).connect(this.sfxGain);
            osc2.connect(g2).connect(g);
            g.connect(this.reverb);
            osc.start(t);
            osc.stop(t + 1.3);
            osc2.start(t);
            osc2.stop(t + 0.5);
            osc.onended = () => {
                try { osc.disconnect(); } catch (e) {}
                try { osc2.disconnect(); } catch (e) {}
                try { g.disconnect(); } catch (e) {}
                try { g2.disconnect(); } catch (e) {}
            };
        });
    }

    playCorkPop() {
        if (!this.ctx) return;
        const c = this.ctx, now = c.currentTime;

        // Noise burst — body
        const buf = c.createBuffer(1, c.sampleRate * 0.06, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 5);
        const src = c.createBufferSource();
        src.buffer = buf;

        const f = c.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 900;
        f.Q.value = 1.2;

        // Low thump for body
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.06);
        const gOsc = c.createGain();
        gOsc.gain.setValueAtTime(0.15, now);
        gOsc.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

        const g = c.createGain();
        g.gain.setValueAtTime(0.25, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

        src.connect(f).connect(g).connect(this.sfxGain);
        osc.connect(gOsc).connect(g);
        g.connect(this.reverb);
        src.start(now);
        osc.start(now);
        osc.stop(now + 0.1);
        src.onended = () => {
            try { src.disconnect(); } catch (e) {}
            try { osc.disconnect(); } catch (e) {}
            try { f.disconnect(); } catch (e) {}
            try { g.disconnect(); } catch (e) {}
            try { gOsc.disconnect(); } catch (e) {}
        };
    }

    playSaveChime() {
        if (!this.ctx) return;
        const c = this.ctx, now = c.currentTime;
        // Ascending sparkle: G5 → B5 → E6
        const notes = [783.99, 987.77, 1318.5];
        notes.forEach((freq, i) => {
            const osc = c.createOscillator();
            osc.type = 'triangle';
            osc.frequency.value = freq;

            // Shimmer overtone
            const osc2 = c.createOscillator();
            osc2.type = 'sine';
            osc2.frequency.value = freq * 3.02;
            const g2 = c.createGain();
            g2.gain.value = 0.015;

            const g = c.createGain();
            const t = now + i * 0.09;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.07, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.02, t + 0.25);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);

            osc.connect(g).connect(this.sfxGain);
            osc2.connect(g2).connect(g);
            g.connect(this.reverb);
            osc.start(t);
            osc.stop(t + 0.9);
            osc2.start(t);
            osc2.stop(t + 0.3);
            osc.onended = () => {
                try { osc.disconnect(); } catch (e) {}
                try { osc2.disconnect(); } catch (e) {}
                try { g.disconnect(); } catch (e) {}
                try { g2.disconnect(); } catch (e) {}
            };
        });
    }

    // ═══════════════════════════════════════════
    // Micro-interaction Sounds
    // ═══════════════════════════════════════════
    playHoverPop() {
        if (!this.ctx || !this.sfxGain) return;
        const c = this.ctx, now = c.currentTime;
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1800, now);
        osc.frequency.exponentialRampToValueAtTime(2200, now + 0.04);
        const g = c.createGain();
        g.gain.setValueAtTime(0.04, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(g).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.07);
        osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch (e) {} };
    }

    playNavSwitch() {
        if (!this.ctx || !this.sfxGain) return;
        const c = this.ctx, now = c.currentTime;
        const osc = c.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(680, now + 0.12);
        const g = c.createGain();
        g.gain.setValueAtTime(0.05, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 2000;
        osc.connect(g).connect(f).connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.2);
        osc.onended = () => { try { osc.disconnect(); g.disconnect(); f.disconnect(); } catch (e) {} };
    }

    // ═══════════════════════════════════════════
    // Gain Ramp Helper
    // ═══════════════════════════════════════════
    _ramp(param, value, endTime) {
        const now = this.ctx.currentTime;
        param.cancelScheduledValues(now);
        param.setValueAtTime(param.value, now);
        param.linearRampToValueAtTime(value, endTime);
    }

    // ═══════════════════════════════════════════
    // Start / Stop / Transition
    // ═══════════════════════════════════════════
    start(mood) {
        this.init();
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }

        this.playing = true;
        this.currentMood = mood;
        const cfg = this.getMoodConfig(mood);
        const now = this.ctx.currentTime;

        this._ramp(this.master.gain, 1, now + 1.5);

        this.startRain(cfg.rainType);
        this._ramp(this.rainGain.gain, cfg.rainVol, now + 2);

        this.startWind();
        this._ramp(this.windGain.gain, cfg.windVol, now + 2);

        this._ramp(this.pianoGain.gain, cfg.pianoVol, now + 2);

        this._ramp(this.reverbSend.gain, cfg.reverbSend, now + 2);

        this._pianoLoop(mood);
    }

    stop() {
        this.playing = false;
        const gen = ++this._stopGeneration;

        if (this._pianoTimer) { clearTimeout(this._pianoTimer); this._pianoTimer = null; }
        if (this._transitionTimer) { clearTimeout(this._transitionTimer); this._transitionTimer = null; }
        this._noteTimers.forEach(t => clearTimeout(t));
        this._noteTimers = [];

        const now = this.ctx ? this.ctx.currentTime : 0;
        if (this.master) {
            this._ramp(this.master.gain, 0, now + 1.5);
        }

        setTimeout(() => {
            if (gen !== this._stopGeneration) return;
            this.stopRain();
            this.stopWind();
            this.activeNotes.forEach(n => {
                n.oscillators.forEach(o => { try { o.stop(); } catch (e) {} });
                n.nodes.forEach(nd => { try { nd.disconnect(); } catch (e) {} });
            });
            this.activeNotes = [];
        }, 1800);
    }

    transitionMood(newMood) {
        if (!this.playing || !this.ctx || this.currentMood === newMood) return;

        this.currentMood = newMood;
        const cfg = this.getMoodConfig(newMood);
        const now = this.ctx.currentTime;
        const t = this.fadeTime;

        if (this._transitionTimer) { clearTimeout(this._transitionTimer); this._transitionTimer = null; }

        this._ramp(this.rainGain.gain, cfg.rainVol, now + t);

        if (this.rainNode && this.rainNode.type !== cfg.rainType) {
            setTimeout(() => {
                this.stopRain();
                if (this.playing) this.startRain(cfg.rainType);
            }, (t / 2) * 1000);
        }

        this._ramp(this.windGain.gain, cfg.windVol, now + t);
        this._ramp(this.pianoGain.gain, cfg.pianoVol, now + t);
        this._ramp(this.reverbSend.gain, cfg.reverbSend, now + t);

        if (this._pianoTimer) { clearTimeout(this._pianoTimer); this._pianoTimer = null; }
        this._transitionTimer = setTimeout(() => {
            this._transitionTimer = null;
            if (this.playing) this._pianoLoop(newMood);
        }, t * 1000);
    }

    sceneAdjust(scene) {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const t = 2.0;  // Slower, more breathing transitions
        const cfg = this.getMoodConfig(this.currentMood || 'reassure');

        if (scene === 'letter') {
            // Reading a letter: intimate, piano up, ambience down
            this._ramp(this.pianoGain.gain, 0.45, now + t);
            this._ramp(this.rainGain.gain, 0.008, now + t);
            this._ramp(this.windGain.gain, 0.002, now + t);
            this._ramp(this.reverbSend.gain, 0.45, now + t);
        } else if (scene === 'wait') {
            // Waiting: minimal, dreamy, piano very soft
            this._ramp(this.pianoGain.gain, 0.12, now + t);
            this._ramp(this.rainGain.gain, 0.006, now + t);
            this._ramp(this.windGain.gain, 0.002, now + t);
            this._ramp(this.reverbSend.gain, 0.4, now + t);
        } else if (scene === 'drift') {
            // Drift ocean: wind picks up, piano medium
            this._ramp(this.pianoGain.gain, 0.25, now + t);
            this._ramp(this.rainGain.gain, 0.005, now + t);
            this._ramp(this.windGain.gain, 0.015, now + t);
            this._ramp(this.reverbSend.gain, 0.35, now + t);
        } else if (scene === 'home') {
            // Home: restore full mix
            this._ramp(this.pianoGain.gain, cfg.pianoVol, now + t);
            this._ramp(this.rainGain.gain, cfg.rainVol, now + t);
            this._ramp(this.windGain.gain, cfg.windVol, now + t);
            this._ramp(this.reverbSend.gain, cfg.reverbSend, now + t);
        }
    }

    destroy() {
        this.stop();
        if (this._onVisibilityChange) {
            document.removeEventListener('visibilitychange', this._onVisibilityChange);
        }
        if (this.ctx) {
            this.ctx.close().catch(() => {});
            this.ctx = null;
        }
        this.initialized = false;
        window.audioEngine = null;
    }

}

window.audioEngine = new AudioEngine();
