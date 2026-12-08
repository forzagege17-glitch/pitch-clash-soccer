// Synthesized sound: every noise in PITCH CLASH is generated with WebAudio — whistles, boot
// thumps, the clang of a post, a living crowd bed that swells on goals, and UI clicks. No audio
// files, no network. The context starts on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let crowdGain = null;
  let muted = false;
  let crowdLevel = 0.05;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.9;
    master.connect(ctx.destination);
    startCrowd();
    return true;
  }

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function startCrowd() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(3);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    crowdGain = ctx.createGain();
    crowdGain.gain.value = crowdLevel;
    src.connect(filter).connect(crowdGain).connect(master);
    src.start();
    // Slow breathing so the bed never sounds like a loop.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain).connect(crowdGain.gain);
    lfo.start();
  }

  function swellCrowd(amount, seconds) {
    if (!ctx || !crowdGain) return;
    const now = ctx.currentTime;
    crowdGain.gain.cancelScheduledValues(now);
    crowdGain.gain.setValueAtTime(crowdGain.gain.value, now);
    crowdGain.gain.linearRampToValueAtTime(Math.min(0.5, crowdLevel + amount), now + 0.25);
    crowdGain.gain.exponentialRampToValueAtTime(crowdLevel, now + seconds);
  }

  function whistle(kind) {
    if (!ensure()) return;
    const pulses = kind === 'full' ? 3 : kind === 'half' ? 2 : 1;
    for (let i = 0; i < pulses; i++) {
      const t0 = ctx.currentTime + i * 0.34;
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 2350;
      const trem = ctx.createOscillator();
      trem.frequency.value = 38;
      const tremGain = ctx.createGain();
      tremGain.gain.value = 0.5;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      g.gain.setValueAtTime(0.11, t0 + 0.2);
      g.gain.linearRampToValueAtTime(0, t0 + 0.26);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 4200;
      trem.connect(tremGain).connect(g.gain);
      osc.connect(lp).connect(g).connect(master);
      osc.start(t0); osc.stop(t0 + 0.3);
      trem.start(t0); trem.stop(t0 + 0.3);
    }
  }

  function kick(power = 0.5) {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150 + power * 60, t0);
    osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.09);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16 + power * 0.22, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
    osc.connect(g).connect(master);
    osc.start(t0); osc.stop(t0 + 0.14);
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(0.05);
    const nf = ctx.createBiquadFilter();
    nf.type = 'lowpass'; nf.frequency.value = 900;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.1 + power * 0.12, t0);
    ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.05);
    noise.connect(nf).connect(ng).connect(master);
    noise.start(t0);
  }

  function postClang() {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    for (const [freq, gain] of [[1244, 0.16], [1868, 0.1], [2637, 0.06]]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
      osc.connect(g).connect(master);
      osc.start(t0); osc.stop(t0 + 0.55);
    }
    swellCrowd(0.12, 1.6);
  }

  function cheer() {
    if (!ensure()) return;
    swellCrowd(0.34, 3.2);
    const t0 = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer(1.6);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(900, t0);
    bp.frequency.linearRampToValueAtTime(1400, t0 + 0.5);
    bp.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.22, t0 + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.6);
    noise.connect(bp).connect(g).connect(master);
    noise.start(t0);
  }

  function click() {
    if (!ensure()) return;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 840;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.06);
    osc.connect(g).connect(master);
    osc.start(t0); osc.stop(t0 + 0.07);
  }

  return {
    unlock() { ensure(); },
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = muted ? 0 : 0.9;
    },
    isMuted() { return muted; },
    setCrowdExcitement(level) { crowdLevel = 0.04 + level * 0.05; },
    play(event) {
      switch (event.type) {
        case 'whistle': whistle(event.kind); break;
        case 'kick': kick(event.power ?? 0.5); break;
        case 'post': postClang(); break;
        case 'goal': cheer(); break;
        case 'save': swellCrowd(0.1, 1.2); break;
        case 'tackle': kick(0.3); break;
        case 'block': kick(0.45); break;
        default: break;
      }
    },
    click,
  };
}
