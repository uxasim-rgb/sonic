/**
 * Sonic (npm: sonic-flow): UI sounds synthesized live with the Web Audio API.
 * https://github.com/uxasim-rgb/sonic
 * MIT License
 *
 * How it sounds the way it does:
 *  - Notes fade the way struck objects do (exponential), never in straight lines.
 *  - Nothing starts or stops abruptly, so no sound clicks.
 *  - Buzzy waveforms are softened, and a shelf and a ceiling keep the top end easy.
 *  - Every sound plays at a level matched to its kind, through one gentle
 *    compressor and one faint shared room.
 *  - Playing a sound again lets the last one go, and quick repeats of input
 *    sounds land lighter, the way fast fingers do.
 */

let ctx,bus,out,roomIn,noiseBuf,masterGain,globalVol=.7,globalPitch=0,hard=1,lean=1;
// Notes a sound schedules for later keep the volume, output, strike and direction of the play() that scheduled them.
const setTimeout=(fn,ms)=>{const v=globalVol,d=masterGain,h=hard,l=lean;return window.setTimeout(()=>{const pv=globalVol,pd=masterGain,ph=hard,pl=lean;globalVol=v;masterGain=d;hard=h;lean=l;try{fn()}finally{globalVol=pv;masterGain=pd;hard=ph;lean=pl}},ms)};

const FLAT=-3;      // lowpass Q in dB that leaves the corner flat, with no resonant bump
const LN1000=6.908; // a ring time is the time to fall 60 dB

function initAudio(){
  if(ctx)return;
  ctx=new(window.AudioContext||window.webkitAudioContext)();
  out=ctx.createGain();
  const hp=ctx.createBiquadFilter(),hp2=ctx.createBiquadFilter(),ceil=ctx.createBiquadFilter(),shelf=ctx.createBiquadFilter(),comp=ctx.createDynamicsCompressor();
  hp.type=hp2.type='highpass';hp.frequency.value=hp2.frequency.value=45;hp.Q.value=hp2.Q.value=.7;
  ceil.type='lowpass';ceil.frequency.value=11000;ceil.Q.value=FLAT;
  shelf.type='highshelf';shelf.frequency.value=6000;shelf.gain.value=-4;
  comp.threshold.value=-18;comp.knee.value=12;comp.ratio.value=3;comp.attack.value=.003;comp.release.value=.15;
  bus=ctx.createGain();
  bus.connect(hp);hp.connect(hp2);hp2.connect(ceil);ceil.connect(shelf);shelf.connect(comp);comp.connect(out);out.connect(ctx.destination);
  masterGain=bus;
  // One faint shared room: a short stereo tail that darkens as it fades.
  const len=Math.floor(ctx.sampleRate*.45),ir=ctx.createBuffer(2,len,ctx.sampleRate);
  for(let c=0;c<2;c++){const d=ir.getChannelData(c);let lp=0;for(let i=0;i<len;i++){const t=i/ctx.sampleRate,k=.55-.45*Math.min(1,t/.3);lp+=k*((Math.random()*2-1)-lp);d[i]=t<.006?0:lp*Math.exp(-t/.075)}}
  const conv=ctx.createConvolver(),send=ctx.createGain();conv.buffer=ir;
  roomIn=ctx.createGain();roomIn.gain.value=.5;send.gain.value=.12;
  bus.connect(send);send.connect(roomIn);roomIn.connect(conv);conv.connect(hp);
  // Two seconds of noise shared by every noise layer, read from a random point each time.
  noiseBuf=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
  const n=noiseBuf.getChannelData(0);for(let i=0;i<n.length;i++)n[i]=Math.random()*2-1;
}
function now(){return ctx?ctx.currentTime:0}
function fs(f){return f*lean*Math.pow(2,globalPitch/12)}
// Noise rolls off gently above 5 kHz before any layer shapes it, so air never hisses.
function noiseSource(t,dur){const s=ctx.createBufferSource(),lp=ctx.createBiquadFilter();s.buffer=noiseBuf;s.loop=true;lp.type='lowpass';lp.frequency.value=5200;lp.Q.value=FLAT;s.connect(lp);s.start(t,Math.random()*1.5,dur);return lp}
const soften=(o,f)=>{const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.value=Math.min(4500,f*4+900);lp.Q.value=FLAT;o.connect(lp);return lp};

// ===== CORE SYNTHESIS HELPERS =====
// A note: rises over atk, settles toward sus over dcy, then rings down over dur+rel.
function tone(freq,type,peak,atk,dcy,sus,rel,dur){
  // Small speakers cannot play below about 80 Hz, so very low notes move up an octave.
  if(freq<80)freq*=2;
  initAudio();const f=fs(freq),t=now(),a=Math.max(atk,.004),p=peak*globalVol,tail=Math.max(dur+rel,.02),tau=tail/6.5,end=t+a+dcy;
  const o=ctx.createOscillator(),g=ctx.createGain();
  o.type=type;o.frequency.setValueAtTime(f,t);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(p,t+a);
  g.gain.setTargetAtTime(p*sus,t+a,Math.max(dcy,.006)/3);g.gain.setTargetAtTime(0,end,tau);
  (type==='square'||type==='sawtooth'?soften(o,f):o).connect(g);g.connect(masterGain);
  o.start(t);o.stop(end+tau*10);
  // A faint upper mode that dies fast gives a quick sine the body of a struck bar.
  if(type==='sine'&&a<=.015&&freq*4.02<5000){
    const m=ctx.createOscillator(),mg=ctx.createGain(),r=Math.min(.09,dcy+tail/3);
    m.frequency.value=f*4.02;mg.gain.setValueAtTime(0,t);mg.gain.linearRampToValueAtTime(p*.06*hard*hard,t+a);mg.gain.setTargetAtTime(0,t+a,r/LN1000*2);
    m.connect(mg);mg.connect(masterGain);m.start(t);m.stop(t+a+r*2.4)}
}
// Filtered noise that fades from its peak over dur.
function noise(peak,dur,lp=8000){initAudio();const t=now(),p=peak*globalVol,f=ctx.createBiquadFilter(),g=ctx.createGain(),s=noiseSource(t,dur+.02);f.type='lowpass';f.frequency.setValueAtTime(Math.min(lp,4500),t);f.Q.value=FLAT;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(p,t+.001);g.gain.exponentialRampToValueAtTime(Math.max(p*.001,1e-5),t+dur);s.connect(f);f.connect(g);g.connect(masterGain)}
function bandNoise(peak,dur,freq,Q){initAudio();const t=now(),p=peak*globalVol,f=ctx.createBiquadFilter(),g=ctx.createGain(),s=noiseSource(t,dur+.02);f.type='bandpass';f.frequency.setValueAtTime(Math.min(freq,3800),t);f.Q.value=Q||5;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(p,t+.001);g.gain.exponentialRampToValueAtTime(Math.max(p*.001,1e-5),t+dur);s.connect(f);f.connect(g);g.connect(masterGain)}
// Air that swells in and sweeps its filter from sf to ef.
function sweep(peak,dur,sf,ef){initAudio();const t=now(),p=peak*globalVol,sw=dur*.2,tau=dur*.8/5,f=ctx.createBiquadFilter(),g=ctx.createGain(),s=noiseSource(t,sw+tau*9);f.type='lowpass';f.Q.value=FLAT;f.frequency.setValueAtTime(Math.max(sf,20),t);f.frequency.exponentialRampToValueAtTime(Math.max(ef,20),t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(p,t+sw);g.gain.setTargetAtTime(0,t+sw,tau);s.connect(f);f.connect(g);g.connect(masterGain)}
function chord(notes,type,peak,atk,dcy,sus,rel,dur,gap){notes.forEach((f,i)=>setTimeout(()=>tone(f,type,peak*(1-i*.04),atk,dcy,sus,rel,dur),i*(gap||50)))}
function descend(notes,type,peak,atk,dcy,sus,rel,dur,gap){notes.forEach((f,i)=>setTimeout(()=>tone(f,type,peak*(1-i*.06),atk,dcy,sus,rel,dur),i*(gap||50)))}
function click(){initAudio();const t=now(),p=.35*globalVol,f=ctx.createBiquadFilter(),g=ctx.createGain(),s=noiseSource(t,.03);f.type='bandpass';f.frequency.setValueAtTime(2500,t);f.Q.value=2;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(p,t+.001);g.gain.exponentialRampToValueAtTime(Math.max(p*.001,1e-6),t+.016);s.connect(f);f.connect(g);g.connect(masterGain)}

// ===== STRUCK LAYERS (the core set) =====
// Mode ratios and levels; the ratios come from the physics of each object.
const MATERIALS={
  glass:[[1,1],[2.756,.32],[5.404,.1]],   // free bar
  wood:[[1,1],[3.01,.18],[6.1,.05]],      // xylophone bar
  felt:[[1,1],[4.02,.14]],                 // marimba bar, soft mallet
  bell:[[.5,.35],[1,1],[1.19,.3],[1.5,.22],[2,.25],[2.52,.08]], // small bell
};
// One layer group with its own share of the room.
function voice(level,room=.25){initAudio();const g=ctx.createGain();g.gain.value=level*globalVol;g.connect(masterGain);if(room>0){const s=ctx.createGain();s.gain.value=room;g.connect(s);s.connect(roomIn)}return g}
// Rises over atk, then falls 60 dB over ring, exponentially.
function env(t,atk,ring,peak){const g=ctx.createGain();g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(peak,t+atk);g.gain.setTargetAtTime(0,t+atk,ring/LN1000);return g}
// A struck object: one sine per mode, higher modes dying sooner; a harder strike wakes them more.
function strike(v,freq,{at=0,ring=.3,level=1,material='glass',atk=.0025,shimmer=0}={}){
  const t=now()+at,f0=fs(freq);
  for(const[ratio,amp]of MATERIALS[material]){
    if(freq*ratio>5000)continue;const f=f0*ratio;
    const r=Math.max(.03,ring/Math.pow(ratio,.7)),o=ctx.createOscillator(),g=env(t,atk,r,level*amp*(ratio>1?Math.pow(hard,1.5):hard));
    o.frequency.value=f;o.connect(g);g.connect(v);o.start(t);o.stop(t+atk+r*1.15+.02)}
  // A twin a few hertz sharp makes glass swell once as it rings.
  if(shimmer){const o=ctx.createOscillator(),g=env(t,atk,ring*.92,level*.45);o.frequency.value=fs(freq+shimmer);o.connect(g);g.connect(v);o.start(t);o.stop(t+atk+ring+.02)}
}
// A short burst of filtered noise: a contact, a switch, a key.
function tick(v,freq,{at=0,ring=.006,level=1,q=1.5,type='bandpass',atk=.001}={}){const t=now()+at,f=ctx.createBiquadFilter(),g=env(t,atk,ring,level),s=noiseSource(t,atk+ring*1.2+.02);f.type=type;f.frequency.value=freq;f.Q.value=type==='lowpass'?FLAT:q;s.connect(f);f.connect(g);g.connect(v)}
// A body knock: a sine that drops into its pitch.
function thock(v,freq,{at=0,ring=.05,level=1,drop=1.4,fall=.022}={}){const t=now()+at,f=fs(freq),o=ctx.createOscillator(),g=env(t,.0015,ring,level);o.frequency.setValueAtTime(f*drop,t);o.frequency.exponentialRampToValueAtTime(f,t+fall);o.connect(g);g.connect(v);o.start(t);o.stop(t+ring*1.15+.03)}
// Air: filtered noise that swells in and sweeps.
function air(v,from,to,{at=0,dur=.15,swell=.04,level=1,q=1.3,type='bandpass'}={}){const t=now()+at,tau=Math.max(.01,dur-swell)/3,f=ctx.createBiquadFilter(),g=ctx.createGain(),s=noiseSource(t,swell+tau*8);f.type=type;f.Q.value=q;f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+dur);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+swell);g.gain.setTargetAtTime(0,t+swell,tau);s.connect(f);f.connect(g);g.connect(v)}
// A plain tone with a natural fade, optionally gliding.
function blip(v,freq,{at=0,ring=.05,level=1,wave='sine',to,glide=.02,atk=.004,hp}={}){const t=now()+at,o=ctx.createOscillator(),g=env(t,atk,ring,level);o.type=wave;o.frequency.setValueAtTime(fs(freq),t);if(to)o.frequency.exponentialRampToValueAtTime(fs(to),t+glide);if(hp){const f=ctx.createBiquadFilter();f.type='highpass';f.frequency.value=hp;o.connect(f);f.connect(g)}else o.connect(g);g.connect(v);o.start(t);o.stop(t+atk+ring*1.15+.02)}
// Small per-play differences for sounds heard many times a minute.
const jit=(x,amt)=>x*(1+(Math.random()*2-1)*amt);

// ===== SOUND DEFINITIONS =====
// The core set takes an emphasis e: 0 subtle, 1 normal, 2 strong. The rest ignore it.
const sounds={

  // Your pick: the old rising C E G, now struck with a felt mallet in the room.
  success: e => {
    const v = voice(.17, .7);
    tick(v, 1300, { ring: .004, level: .35, type: 'lowpass', q: .5 });
    [523.25, 659.25, 783.99].forEach((f, i) =>
      strike(v, f, { at: i * .055, ring: .45 - i * .03, level: [.42, .38, .36][i], material: 'felt' }));
    if (e >= 1) strike(v, 1046.5, { at: .11, ring: .3, level: .1, material: 'felt' });
    if (e === 2) strike(v, 261.63, { ring: .55, level: .3, material: 'felt' });
  },
  'success-soft':    () => chord([523.25, 659.25], 'sine', .1, .015, .06, .4, .2, .12, 70),
  'success-bright':  () => chord([880, 1108.73, 1318.51], 'sine', .15, .005, .03, .2, .1, .06, 45),
  error: e => {
    const v = voice(.147, .3);
    tick(v, 800, { ring: .005, level: .4, type: 'lowpass', q: .5 });
    strike(v, 220, { ring: .2, level: .5, material: 'felt' });
    if (e >= 1) strike(v, 523.25, { ring: .15, level: .3, material: 'felt' });
    thock(v, 110, { ring: .07, level: .35 });
    if (e === 2) thock(v, 70, { ring: .1, level: .4 });
  },
  'error-soft':      () => { tone(200,'sine',.08,.01,.04,.3,.15,.1); setTimeout(()=>tone(180,'sine',.06,.01,.04,.2,.15,.1),120); },
  'error-shake':     () => [200,180,160,180].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.005,.02,.2,.05,.03),i*40)),
  // Your pick: the old double A, now two felt strikes with a quiet fifth on the first.
  warning: e => {
    const v = voice(.12, .35);
    [0, .15].forEach((at, i) => {
      tick(v, 1200, { at, ring: .004, level: .3, type: 'lowpass', q: .5 });
      strike(v, 440, { at, ring: .22, level: i ? .4 : .48, material: 'felt' });
    });
    if (e >= 1) strike(v, 659.25, { ring: .18, level: .16, material: 'felt' });
    if (e === 2) strike(v, 220, { ring: .3, level: .28, material: 'felt' });
  },
  'confirm':         () => { tone(523,'sine',.22,.008,.02,.3,.08,.04); setTimeout(()=>tone(659,'sine',.22,.008,.02,.3,.1,.06),70); },
  'deny':            () => { tone(300,'sawtooth',.15,.01,.02,.2,.1,.05); setTimeout(()=>tone(250,'sawtooth',.12,.01,.02,.2,.1,.08),100); },
  // Your pick: the old five note roll, G C E G C, now in glass with the last note shimmering.
  complete: e => {
    const v = voice(.2, .7);
    tick(v, 1500, { ring: .003, level: .2, type: 'lowpass' });
    const notes = e >= 1 ? [392, 523.25, 659.25, 783.99, 1046.5] : [392, 523.25, 659.25];
    notes.forEach((f, i, a) => strike(v, f, { at: i * .045, ring: .5 - i * .04, level: .42 - i * .05,
      material: 'glass', shimmer: i === a.length - 1 ? 2 : 0 }));
    if (e === 2) strike(v, 196, { ring: .6, level: .28, material: 'felt' });
  },
  'cancel':          () => { tone(350,'triangle',.1,.01,.03,.2,.12,.08); setTimeout(()=>tone(280,'triangle',.08,.01,.03,.15,.12,.1),100); },
  // Your pick: the old three steps down, D B G, each a soft felt note.
  undo: e => {
    const v = voice(.3, .25);
    const notes = e >= 1 ? [587.33, 493.88, 392] : [587.33, 392];
    notes.forEach((f, i) => strike(v, f, { at: i * .075, ring: .15 + i * .03, level: .42 - i * .03, material: 'felt', atk: .004 }));
    if (e === 2) strike(v, 196, { at: .15, ring: .25, level: .25, material: 'felt' });
  },
  'bloom':           () => { initAudio();const t=now();[261.63,329.63,392,523.25].forEach((fr,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(fr*.98),t);o.frequency.linearRampToValueAtTime(fs(fr),t+.15);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime([.15,.12,.1,.08][i]*globalVol,t+.04+i*.03);g.gain.exponentialRampToValueAtTime(1e-5,t+.6+i*.1);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+1)}); },
  'sparkle':         () => { initAudio();const t=now();[2093,2637,3136,3520,4186].forEach((fr,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(fr),t+i*.04);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.1*globalVol*(1-i*.15),t+i*.04+.005);g.gain.exponentialRampToValueAtTime(1e-5,t+i*.04+.2);o.connect(g);g.connect(masterGain);o.start(t+i*.04);o.stop(t+i*.04+.3)}); },
  'info':            () => tone(880,'sine',.1,.01,.03,.3,.12,.06),
  'tip':             () => { tone(1200,'sine',.08,.005,.02,.2,.1,.04); setTimeout(()=>tone(1400,'sine',.06,.005,.02,.15,.1,.04),50); },
  'celebrate':       () => chord([523,659,784,1047,1319],'sine',.14,.005,.025,.25,.12,.05,40),
  'milestone':       () => chord([392,523,659,784],'sine',.16,.008,.04,.35,.2,.1,60),
  'progress':        () => tone(700,'sine',.1,.005,.015,.2,.08,.03),
  'achievement':     () => chord([523,659,784,1047],'sine',.18,.006,.03,.3,.18,.08,50),

  // ── INTERACTION (24) ──
  // Your pick: the old upward chirp, now with a natural fade and the shared room.
  hover: e => {
    const v = voice(jit(.13, .08), e >= 1 ? .12 : 0);
    blip(v, jit(800, .01), { to: 1200, glide: .02, ring: .05, level: 1, wave: 'triangle', hp: 600, atk: .005 });
    if (e === 2) blip(v, 600, { ring: .06, level: .4, atk: .005 });
  },
  'hover-soft':      () => tone(600,'sine',.06,.008,.02,.2,.08,.03),
  'hover-sharp':     () => tone(1500,'square',.04,.002,.01,.1,.03,.01),
  click: e => {
    const v = voice(jit(.2, .1), .12), p = jit(1, .015);
    if (e >= 1) tick(v, 3400 * p, { ring: .005, level: .55, q: 1.4 });
    tick(v, 1500 * p, { ring: .012, level: .5, q: 3 });
    thock(v, 240 * p, { ring: .045, level: .5 });
    if (e === 2) thock(v, 120 * p, { ring: .07, level: .45 });
  },
  'click-soft':      () => tone(800,'sine',.08,.003,.01,.1,.05,.02),
  'click-mech':      () => { bandNoise(.3,.02,3000,8); setTimeout(()=>bandNoise(.15,.015,1500,6),10); },
  'pop':             () => tone(400,'sine',.3,.003,.01,.1,.05,.02),
  'pop-soft':        () => tone(350,'sine',.15,.005,.015,.15,.08,.03),
  'toggle-on': e => {
    const v = voice(.18, .15);
    tick(v, 2300, { ring: .008, level: .5, q: 1.8 });
    strike(v, 659.25, { ring: .1, level: .5, material: 'wood' });
    if (e >= 1) strike(v, 987.77, { at: .032, ring: .14, level: .55, material: 'wood' });
    if (e === 2) thock(v, 165, { ring: .06, level: .4 });
  },
  'toggle-off': e => {
    const v = voice(.143, .15);
    tick(v, 1900, { ring: .008, level: .5, q: 1.8 });
    if (e >= 1) strike(v, 987.77, { ring: .08, level: .4, material: 'wood' });
    strike(v, 659.25, { at: .032, ring: .12, level: .5, material: 'wood' });
    if (e === 2) thock(v, 140, { at: .032, ring: .06, level: .4 });
  },
  press: e => {
    const v = voice(jit(.22, .1), .1), p = jit(1, .015);
    tick(v, 2900 * p, { ring: .006, level: .5, q: 1.6 });
    thock(v, 210 * p, { ring: .05, level: .55 });
    if (e >= 1) tick(v, 1200 * p, { ring: .014, level: .3, q: 2.5 });
    if (e === 2) thock(v, 105 * p, { ring: .08, level: .4 });
  },
  // Round 2 tied, so the let-go now has the old pop's tone: a light wood note over a tiny tick.
  release: e => {
    const v = voice(jit(.16, .1), .1), p = jit(1, .015);
    tick(v, 3300 * p, { ring: .003, level: .25, q: 1.8 });
    strike(v, 392 * p, { ring: .06, level: .55, material: 'wood', atk: .002 });
    if (e === 2) thock(v, 196 * p, { ring: .04, level: .35 });
  },
  'scroll':          () => sweep(.15,.08,4000,800),
  'scroll-up':       () => sweep(.12,.08,800,4000),
  'swipe':           () => sweep(.18,.1,6000,500),
  'swipe-back':      () => sweep(.15,.1,500,6000),
  'whoosh':          () => noise(.2,.12,3000),
  'pluck':           () => { const ns=[220,293.66,329.63,440],fr=ns[Math.floor(Math.random()*ns.length)];initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),f=ctx.createBiquadFilter();o.type='triangle';o.frequency.setValueAtTime(fs(fr),t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+.25);f.type='lowpass';f.frequency.setValueAtTime(3000,t);f.frequency.exponentialRampToValueAtTime(500,t+.25);o.connect(f);f.connect(g);g.connect(masterGain);o.start(t);o.stop(t+.3); },
  'long-press':      () => { click(); setTimeout(()=>tone(500,'sine',.12,.01,.02,.3,.1,.08),100); },
  'double-tap':      () => { click(); setTimeout(click,80); },
  'ripple':          () => { tone(800,'sine',.08,.003,.01,.1,.06,.03); setTimeout(()=>tone(600,'sine',.06,.005,.02,.15,.08,.04),40); setTimeout(()=>tone(400,'sine',.04,.008,.03,.2,.1,.05),100); },
  'bounce':          () => { tone(300,'sine',.2,.003,.01,.1,.04,.02); setTimeout(()=>tone(400,'sine',.12,.003,.01,.08,.04,.02),60); setTimeout(()=>tone(350,'sine',.06,.003,.01,.06,.04,.02),100); },
  'snap':            () => bandNoise(.4,.01,4000,12),
  'slide':           () => sweep(.12,.15,800,2000),

  // ── NOTIFICATION (16) ──
  notification: e => {
    const v = voice(.15, .8);
    strike(v, 1174.66, { ring: .7, level: .4, material: 'bell', atk: .003 });
    if (e >= 1) strike(v, 1567.98, { at: .085, ring: .8, level: .3, material: 'bell', atk: .003 });
    if (e === 2) strike(v, 587.33, { ring: .9, level: .25, material: 'bell', atk: .003 });
  },
  'notify-soft':     () => tone(523,'sine',.1,.01,.03,.4,.2,.1),
  'bell':            () => { initAudio();const t=now();[1,2.7,5.4,8.1].forEach((h,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(880*h),t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime([.4,.2,.1,.05][i]*globalVol,t+.008);g.gain.exponentialRampToValueAtTime(1e-5,t+1.2+i*.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+2.5)}); },
  'chime':           () => sounds['bell'](),
  'ping':            () => tone(1760,'sine',.5,.003,.015,.1,.08,.02),
  'ping-soft':       () => tone(1200,'sine',.2,.005,.02,.2,.15,.05),
  'message':         () => { tone(587,'sine',.15,.008,.02,.3,.15,.06); setTimeout(()=>tone(784,'sine',.12,.008,.02,.2,.15,.06),80); },
  'mention':         () => chord([880,1108,1320],'sine',.12,.005,.015,.2,.1,.04,60),
  alert: e => {
    const v = voice(.18, .6);
    tick(v, 2500, { ring: .003, level: .25, type: 'lowpass', q: .5 });
    strike(v, 987.77, { ring: .65, level: .4, material: 'glass', shimmer: 2 });
    if (e >= 1) strike(v, 1479.98, { ring: .55, level: .28, material: 'glass' });
    if (e === 2) strike(v, 493.88, { ring: .7, level: .25, material: 'glass' });
  },
  'call':            () => [0,400,800].forEach(d=>setTimeout(()=>tone(800,'sine',.25,.01,.04,.3,.1,.1),d)),
  'hangup':          () => tone(400,'sine',.15,.01,.04,.3,.2,.1),
  'reminder':        () => tone(523,'sine',.1,.01,.03,.4,.2,.15),
  'email':           () => { tone(698,'sine',.12,.008,.02,.3,.12,.06); setTimeout(()=>tone(880,'sine',.1,.008,.02,.2,.12,.06),70); },
  'sms':             () => { tone(1047,'sine',.15,.005,.015,.2,.08,.03); setTimeout(()=>tone(1319,'sine',.12,.005,.015,.15,.08,.03),50); },
  'badge':           () => tone(1500,'sine',.08,.003,.01,.15,.06,.02),
  'toast':           () => { tone(600,'sine',.1,.008,.02,.25,.1,.05); setTimeout(()=>tone(750,'sine',.08,.008,.02,.2,.1,.05),60); },

  // ── SYSTEM (18) ──
  'unlock':          () => chord([392,523.25,659.25,783.99],'sine',.12,.008,.015,.3,.15,.04,35),
  'lock':            () => descend([783.99,659.25,523.25],'sine',.1,.008,.015,.2,.15,.04,50),
  open: e => {
    const v = voice(.385, .35);
    air(v, 520, 1700, { dur: .16, swell: .05, level: .5 });
    strike(v, 783.99, { at: .035, ring: .3, level: .32, material: 'glass', atk: .012 });
    if (e === 2) air(v, 180, 320, { dur: .18, swell: .05, level: .4, type: 'lowpass', q: .7 });
  },
  close: e => {
    const v = voice(.31, .25);
    air(v, 1600, 480, { dur: .12, swell: .025, level: .5 });
    strike(v, 329.63, { at: .02, ring: .16, level: .45, material: 'felt' });
    if (e >= 1) thock(v, 160, { at: .02, ring: .05, level: .3 });
    if (e === 2) thock(v, 95, { at: .02, ring: .08, level: .35 });
  },
  'save':            () => chord([440,554,659],'sine',.25,.005,.02,.3,.1,.02,60),
  delete: e => {
    const v = voice(.3, .25);
    air(v, 1400, 380, { dur: .14, swell: .02, level: .45 });
    strike(v, 246.94, { at: .025, ring: .18, level: .45, material: 'felt' });
    if (e >= 1) thock(v, 130, { at: .025, ring: .06, level: .35 });
    if (e === 2) thock(v, 80, { at: .025, ring: .1, level: .45 });
  },
  'trash':           () => { noise(.15,.15,600); setTimeout(()=>noise(.1,.1,300),80); },
  'refresh':         () => sweep(.2,.1,5000,800),
  'load':            () => noise(.15,.1,2500),
  // Round 2 tied, so the old three rising notes return, soft glass over a low swell.
  loading: e => {
    const v = voice(.22, .45), t = ctx.currentTime;
    [587.33, 698.46, 880].forEach((f, i) => strike(v, f, { at: i * .1, ring: .14, level: .3, material: 'glass', atk: .006 }));
    if (e >= 1) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = fs(293.66);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12, t + .2); g.gain.setTargetAtTime(0, t + .2, .1);
      o.connect(g); g.connect(v); o.start(t); o.stop(t + 1);
    }
    if (e === 2) strike(v, 146.83, { ring: .4, level: .25, material: 'felt', atk: .01 });
  },
  'search':          () => sounds['typing'](),
  'send':            () => { tone(600,'sine',.15,.01,.02,.3,.1,.05); setTimeout(()=>tone(900,'sine',.1,.005,.02,.2,.1,.03),60); },
  'receive':         () => { tone(900,'sine',.1,.005,.02,.2,.1,.03); setTimeout(()=>tone(600,'sine',.15,.01,.02,.3,.1,.05),60); },
  'download':        () => chord([400,500,600],'sine',.1,.01,.02,.3,.1,.05,80),
  'upload':          () => chord([600,700,800],'sine',.1,.01,.02,.3,.1,.05,80),
  'boot':            () => chord([200,400,600,800],'sine',.1,.01,.03,.3,.15,.06,80),
  'shutdown':        () => descend([800,600,400,200],'sine',.1,.01,.03,.3,.15,.06,80),
  'sync':            () => { tone(500,'sine',.1,.005,.01,.2,.05,.02); setTimeout(()=>tone(700,'sine',.08,.005,.01,.15,.05,.02),100); setTimeout(()=>tone(500,'sine',.06,.005,.01,.1,.05,.02),200); },

  // ── FORM (16) ──
  // Your pick: the old tonal keys, five pitches picked at random, now with a soft contact.
  typing: e => {
    const v = voice(jit(.14, .15), .05), f = [800, 1000, 1200, 900, 1100][Math.floor(Math.random() * 5)];
    blip(v, f, { ring: .035, level: 1, atk: .002 });
    if (e >= 1) tick(v, 3000, { ring: .003, level: .35, q: 1 });
    if (e === 2) thock(v, 260, { ring: .03, level: .5 });
  },
  'backspace':       () => tone(300,'sawtooth',.06,.003,.01,.1,.03,.02),
  'enter':           () => tone(500,'sine',.15,.005,.015,.3,.08,.03),
  'tab':             () => tone(700,'sine',.08,.003,.01,.2,.05,.02),
  'select-all':      () => { tone(600,'sine',.1,.005,.01,.15,.05,.02); setTimeout(()=>tone(800,'sine',.08,.005,.01,.1,.05,.02),40); },
  copy: e => {
    const v = voice(.14, .4);
    tick(v, 1500, { ring: .003, level: .3, type: 'lowpass', q: .5 });
    strike(v, 783.99, { ring: .22, level: .4, material: 'felt' });
    if (e >= 1) strike(v, 1174.66, { ring: .18, level: .22, material: 'felt' });
    if (e === 2) strike(v, 392, { ring: .3, level: .25, material: 'felt' });
  },
  'paste':           () => { tone(660,'sine',.1,.003,.01,.2,.05,.02); setTimeout(()=>tone(880,'sine',.08,.003,.01,.15,.05,.02),50); },
  'focus':           () => tone(1000,'sine',.06,.005,.01,.15,.05,.02),
  'blur':            () => tone(800,'sine',.04,.005,.01,.1,.05,.02),
  'validate':        () => { tone(440,'sine',.08,.003,.01,.2,.05,.02); setTimeout(()=>tone(554,'sine',.06,.003,.01,.15,.05,.02),40); },
  'autocomplete':    () => chord([800,1000,1200],'sine',.06,.003,.01,.1,.04,.02,30),
  'dropdown-open':   () => tone(600,'sine',.1,.005,.02,.2,.08,.03),
  'dropdown-close':  () => tone(500,'sine',.08,.005,.02,.15,.06,.03),
  'slider-tick':     () => tone(1200,'sine',.04,.002,.005,.1,.02,.01),
  'clear':           () => sweep(.12,.06,3000,500),
  'submit':          () => chord([523,659,784],'sine',.2,.008,.03,.3,.12,.06,50),

  // ── MEDIA (14) ──
  'play':            () => tone(600,'sine',.3,.005,.02,.3,.08,.02),
  'pause':           () => tone(500,'sine',.25,.005,.02,.2,.05,.02),
  'stop':            () => tone(400,'square',.2,.005,.02,.2,.05,.02),
  'skip':            () => sweep(.25,.08,6000,1000),
  'skip-back':       () => sweep(.2,.08,1000,6000),
  'vol-up':          () => { tone(800,'sine',.12,.005,.01,.2,.05,.02); setTimeout(()=>tone(1000,'sine',.1,.005,.01,.15,.05,.02),50); },
  'vol-down':        () => { tone(1000,'sine',.1,.005,.01,.15,.05,.02); setTimeout(()=>tone(800,'sine',.08,.005,.01,.1,.05,.02),50); },
  'mute':            () => tone(600,'sine',.1,.005,.01,.1,.05,.02),
  'unmute':          () => tone(600,'sine',.15,.005,.02,.3,.08,.03),
  'record':          () => tone(1000,'sine',.3,.005,.02,.2,.1,.05),
  'rewind':          () => sweep(.15,.1,1000,4000),
  'fast-forward':    () => sweep(.15,.1,4000,1000),
  'shuffle':         () => { const r=()=>tone(600+Math.random()*600,'sine',.06,.003,.01,.1,.03,.02); r();setTimeout(r,40);setTimeout(r,80); },
  'seek':            () => sweep(.1,.06,2000,3000),

  // ── GESTURE (12) ──
  'pinch':           () => { tone(400,'sine',.08,.005,.01,.1,.03,.02); setTimeout(()=>tone(300,'sine',.06,.005,.01,.08,.03,.02),60); },
  'zoom':            () => { tone(300,'sine',.06,.005,.01,.08,.03,.02); setTimeout(()=>tone(400,'sine',.08,.005,.01,.1,.03,.02),60); },
  'pull':            () => sweep(.15,.12,2000,4000),
  'drop':            () => tone(200,'sine',.2,.01,.02,.3,.1,.05),
  'drag':            () => noise(.08,.15,1500),
  'drop-zone':       () => { tone(350,'sine',.15,.01,.02,.3,.1,.05); setTimeout(()=>tone(500,'sine',.12,.01,.02,.2,.1,.05),80); },
  'spread':          () => { tone(300,'sine',.06,.005,.01,.08,.04,.02); setTimeout(()=>tone(500,'sine',.08,.005,.01,.12,.04,.02),40); setTimeout(()=>tone(700,'sine',.06,.005,.01,.08,.04,.02),80); },
  'rotate':          () => { for(let i=0;i<5;i++) setTimeout(()=>tone(400+i*50,'sine',.04,.003,.008,.1,.03,.01),i*30); },
  'flick':           () => sweep(.2,.06,6000,800),
  'shake':           () => [0,40,80,120].forEach((d,i)=>setTimeout(()=>tone(i%2?250:200,'sine',.06,.003,.01,.1,.03,.02),d)),
  'force-touch':     () => { tone(200,'sine',.15,.01,.02,.3,.08,.04); setTimeout(()=>tone(300,'sine',.2,.01,.02,.4,.1,.06),80); },
  'edge-swipe':      () => sweep(.18,.12,500,5000),

  // ── NAVIGATION (14) ──
  // Your pick: the old quick step up, A then E, lighter than a dialog.
  'page-in': e => {
    const v = voice(.3, .3);
    strike(v, 440, { ring: .16, level: .42, material: 'felt', atk: .005 });
    strike(v, 659.25, { at: .06, ring: .2, level: .4, material: 'felt', atk: .005 });
    if (e >= 1) air(v, 700, 1400, { dur: .12, swell: .04, level: .06 });
    if (e === 2) strike(v, 220, { ring: .22, level: .25, material: 'felt' });
  },
  // Your pick: the same step going back down, E then A.
  'page-out': e => {
    const v = voice(.3, .3);
    strike(v, 659.25, { ring: .16, level: .38, material: 'felt', atk: .005 });
    strike(v, 440, { at: .06, ring: .2, level: .42, material: 'felt', atk: .005 });
    if (e >= 1) air(v, 1400, 700, { dur: .12, swell: .04, level: .06 });
    if (e === 2) strike(v, 220, { at: .06, ring: .22, level: .25, material: 'felt' });
  },
  'tab-switch':      () => tone(800,'sine',.08,.003,.01,.15,.05,.02),
  'tab-next':        () => { tone(700,'sine',.07,.003,.01,.15,.05,.02); setTimeout(()=>tone(900,'sine',.06,.003,.01,.1,.05,.02),40); },
  'tab-prev':        () => { tone(900,'sine',.06,.003,.01,.1,.05,.02); setTimeout(()=>tone(700,'sine',.07,.003,.01,.15,.05,.02),40); },
  'sidebar-open':    () => tone(350,'sine',.12,.01,.02,.3,.1,.06),
  'sidebar-close':   () => tone(450,'sine',.1,.01,.02,.2,.08,.04),
  'breadcrumb':      () => tone(1000,'sine',.05,.003,.01,.1,.04,.02),
  'back':            () => { tone(500,'sine',.1,.005,.015,.2,.08,.03); setTimeout(()=>tone(400,'sine',.08,.005,.015,.15,.08,.03),50); },
  'forward':         () => { tone(400,'sine',.08,.005,.015,.15,.08,.03); setTimeout(()=>tone(500,'sine',.1,.005,.015,.2,.08,.03),50); },
  'home':            () => chord([523,659,784],'sine',.1,.008,.02,.3,.1,.05,40),
  'menu':            () => { tone(600,'sine',.08,.005,.01,.15,.05,.02); setTimeout(()=>tone(700,'sine',.06,.005,.01,.1,.05,.02),30); setTimeout(()=>tone(800,'sine',.04,.005,.01,.08,.05,.02),60); },
  // Your pick: the old two notes rising, G then D, as glass that swells in softly.
  'modal-open': e => {
    const v = voice(.3, .45);
    strike(v, 392, { ring: .32, level: .45, material: 'glass', atk: .008 });
    strike(v, 587.33, { at: .075, ring: .4, level: .4, material: 'glass', atk: .008, shimmer: e >= 1 ? 1.5 : 0 });
    if (e === 2) strike(v, 196, { ring: .45, level: .3, material: 'felt', atk: .008 });
  },
  // Your pick: the old two notes falling, D then G, on a felt mallet.
  'modal-close': e => {
    const v = voice(.3, .35);
    strike(v, 587.33, { ring: .2, level: .4, material: 'felt', atk: .005 });
    strike(v, 392, { at: .06, ring: .26, level: .45, material: 'felt', atk: .005 });
    if (e >= 1) thock(v, 196, { at: .06, ring: .04, level: .2 });
    if (e === 2) strike(v, 196, { at: .06, ring: .3, level: .3, material: 'felt' });
  },

  // ── COMMERCE (12) ──
  'cart-add':        () => chord([523,659,784],'sine',.15,.006,.025,.3,.1,.05,45),
  'cart-remove':     () => descend([784,659,523],'sine',.1,.006,.025,.2,.1,.05,45),
  'checkout':        () => chord([523,659,784,1047],'sine',.18,.008,.035,.3,.15,.08,50),
  'payment':         () => chord([440,554,659,880],'sine',.2,.006,.03,.35,.15,.08,40),
  'price-up':        () => { tone(600,'sine',.08,.005,.01,.15,.05,.02); setTimeout(()=>tone(800,'sine',.06,.005,.01,.1,.05,.02),40); },
  'price-down':      () => { tone(800,'sine',.06,.005,.01,.1,.05,.02); setTimeout(()=>tone(600,'sine',.08,.005,.01,.15,.05,.02),40); },
  'coupon':          () => chord([1047,1319,1568],'sine',.1,.004,.015,.15,.08,.03,35),
  'receipt':         () => { noise(.08,.06,2000); setTimeout(()=>tone(800,'sine',.06,.003,.01,.1,.04,.02),60); },
  'refund':          () => descend([659,523,440],'sine',.1,.008,.02,.25,.1,.05,50),
  'wishlist':        () => { tone(880,'sine',.1,.005,.015,.2,.1,.04); setTimeout(()=>tone(1108,'sine',.08,.005,.015,.15,.1,.04),60); },
  'shipping':        () => chord([400,500,600,700],'sine',.08,.008,.02,.2,.1,.04,60),
  'order-complete':  () => chord([523,659,784,1047,1319],'sine',.16,.006,.03,.3,.15,.08,45),

  // ── SOCIAL (12) ──
  'like':            () => { tone(880,'sine',.15,.005,.02,.25,.1,.04); setTimeout(()=>tone(1108,'sine',.12,.005,.02,.2,.1,.04),50); },
  'unlike':          () => { tone(1108,'sine',.08,.005,.02,.15,.08,.03); setTimeout(()=>tone(880,'sine',.06,.005,.02,.1,.08,.03),50); },
  'follow':          () => chord([659,784,1047],'sine',.12,.006,.02,.25,.1,.04,45),
  'unfollow':        () => descend([1047,784,659],'sine',.08,.006,.02,.15,.08,.04,45),
  'share':           () => { tone(700,'sine',.1,.005,.015,.2,.08,.04); setTimeout(()=>tone(900,'sine',.12,.005,.015,.25,.1,.04),50); setTimeout(()=>tone(1100,'sine',.08,.005,.015,.15,.08,.04),100); },
  'comment':         () => { tone(600,'sine',.08,.005,.015,.2,.08,.03); setTimeout(()=>tone(750,'sine',.06,.005,.015,.15,.08,.03),50); },
  'react':           () => tone(1200,'sine',.12,.003,.01,.15,.06,.03),
  'bookmark':        () => { tone(500,'sine',.1,.005,.02,.25,.1,.05); setTimeout(()=>tone(700,'sine',.12,.005,.02,.3,.1,.05),60); },
  'repost':          () => { sweep(.1,.08,800,3000); setTimeout(()=>tone(800,'sine',.08,.005,.015,.15,.06,.03),100); },
  'block':           () => { tone(200,'square',.1,.005,.02,.15,.08,.03); setTimeout(()=>tone(150,'square',.08,.005,.02,.1,.08,.03),80); },
  'emoji':           () => tone(1400,'sine',.08,.003,.01,.1,.04,.02),
  'clap':            () => { bandNoise(.25,.03,3000,6); setTimeout(()=>bandNoise(.2,.025,2500,5),70); setTimeout(()=>bandNoise(.15,.02,2000,4),130); },

  // ── AI (12) ──
  'ai-thinking':     () => [0,120,240].forEach((d,i)=>setTimeout(()=>tone(500+i*80,'sine',.05,.008,.015,.15,.08,.03),d)),
  'ai-streaming':    () => { for(let i=0;i<6;i++) setTimeout(()=>tone(600+Math.random()*200,'sine',.03,.002,.006,.08,.02,.01),i*50); },
  'ai-generating':   () => { tone(400,'sine',.06,.01,.02,.2,.08,.04); setTimeout(()=>tone(500,'sine',.05,.01,.02,.15,.08,.04),80); setTimeout(()=>tone(600,'sine',.04,.01,.02,.1,.08,.04),160); },
  'ai-complete':     () => chord([523,659,784,1047],'sine',.12,.006,.025,.3,.12,.06,45),
  'ai-error':        () => { tone(300,'sine',.08,.01,.03,.2,.1,.06); setTimeout(()=>tone(250,'sine',.06,.01,.03,.15,.1,.06),100); },
  'ai-typing':       () => tone(900+Math.random()*200,'sine',.04,.002,.005,.08,.02,.01),
  'ai-response':     () => { tone(600,'sine',.08,.008,.02,.25,.1,.05); setTimeout(()=>tone(800,'sine',.06,.008,.02,.2,.1,.05),70); },
  'ai-cancel':       () => { tone(400,'triangle',.08,.005,.02,.15,.08,.04); setTimeout(()=>tone(300,'triangle',.06,.005,.02,.1,.08,.04),60); },
  'ai-suggest':      () => tone(1100,'sine',.06,.005,.015,.15,.08,.03),
  'ai-accept':       () => { tone(700,'sine',.1,.005,.02,.25,.1,.04); setTimeout(()=>tone(900,'sine',.08,.005,.02,.2,.1,.04),50); },
  'ai-reject':       () => descend([600,450],'sine',.08,.005,.02,.15,.08,.04,60),
  'ai-retry':        () => { sweep(.1,.06,1000,3000); setTimeout(()=>tone(700,'sine',.06,.005,.01,.15,.06,.03),80); },

  // ── GAMING (14) ──
  'score':           () => chord([659,784,1047],'sine',.15,.005,.02,.25,.1,.04,40),
  'level-up':        () => chord([392,523,659,784,1047,1319],'sine',.14,.005,.02,.25,.12,.05,40),
  'coin':            () => { tone(1319,'sine',.2,.003,.01,.1,.06,.02); setTimeout(()=>tone(1760,'sine',.15,.003,.01,.08,.06,.02),50); },
  'powerup':         () => { for(let i=0;i<6;i++) setTimeout(()=>tone(400+i*100,'sine',.12-i*.015,.005,.01,.15,.06,.02),i*35); },
  'damage':          () => { bandNoise(.3,.04,1500,3); setTimeout(()=>tone(150,'sawtooth',.1,.005,.02,.15,.08,.04),20); },
  'heal':            () => chord([523,659,784],'sine',.1,.01,.03,.35,.15,.08,60),
  'countdown':       () => tone(800,'square',.12,.003,.01,.1,.04,.02),
  'game-over':       () => descend([400,350,300,250,200],'sine',.12,.01,.03,.25,.15,.08,100),
  'victory':         () => chord([523,659,784,1047,1319,1568],'sine',.15,.005,.025,.3,.15,.06,45),
  'bonus':           () => { chord([1047,1319,1568],'sine',.12,.004,.015,.15,.08,.03,30); },
  'combo':           () => { for(let i=0;i<4;i++) setTimeout(()=>tone(800+i*200,'sine',.1-i*.02,.003,.01,.1,.04,.02),i*40); },
  'shield':          () => tone(300,'sine',.15,.01,.03,.4,.15,.08),
  'xp':              () => { tone(1000,'sine',.08,.003,.01,.1,.05,.02); setTimeout(()=>tone(1200,'sine',.06,.003,.01,.08,.05,.02),40); },
  'jump':            () => { initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(200),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.15*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+.2); },

  // ── STATUS (10) ──
  'online':          () => chord([523,659,784],'sine',.1,.008,.02,.3,.1,.05,50),
  'offline':         () => descend([784,659,523],'sine',.08,.008,.02,.2,.1,.05,50),
  'away':            () => tone(600,'sine',.06,.01,.03,.2,.12,.06),
  'busy':            () => { tone(400,'square',.06,.005,.01,.1,.05,.02); setTimeout(()=>tone(400,'square',.05,.005,.01,.08,.05,.02),120); },
  'connecting':      () => [0,150,300].forEach((d,i)=>setTimeout(()=>tone(500+i*50,'sine',.05,.005,.01,.1,.04,.02),d)),
  'connected':       () => chord([523,784],'sine',.12,.005,.02,.25,.1,.04,40),
  'disconnected':    () => descend([784,523],'sine',.1,.005,.02,.2,.08,.04,60),
  'syncing':         () => { const step=()=>{tone(700,'sine',.04,.003,.008,.08,.03,.01);setTimeout(()=>tone(900,'sine',.03,.003,.008,.06,.03,.01),40)};step();setTimeout(step,200);setTimeout(step,400); },
  'permission':      () => tone(880,'sine',.1,.005,.02,.25,.1,.05),
  'clipboard':       () => { bandNoise(.15,.02,3000,8); setTimeout(()=>tone(1000,'sine',.06,.003,.01,.1,.04,.02),20); },

  // ── AMBIENT (12) ──
  'ambient-hum':     () => { initAudio();const t=now();[100,200,300].forEach(f=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(f),t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.03*globalVol,t+.1);g.gain.setValueAtTime(.03*globalVol,t+.4);g.gain.linearRampToValueAtTime(0,t+.6);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+.7)}); },
  'ambient-drone':   () => { initAudio();const t=now();const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(80),t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.06*globalVol,t+.15);g.gain.setValueAtTime(.06*globalVol,t+.5);g.gain.linearRampToValueAtTime(0,t+.8);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+.9); },
  'ambient-pulse':   () => [0,200,400].forEach(d=>setTimeout(()=>tone(200,'sine',.04,.02,.04,.3,.1,.04),d)),
  'ambient-breath':  () => sweep(.06,.4,200,800),
  'ambient-static':  () => noise(.04,.3,1500),
  'ambient-wind':    () => sweep(.05,.5,300,1200),
  'ambient-rain':    () => { for(let i=0;i<8;i++) setTimeout(()=>bandNoise(.03,.08,2000+Math.random()*2000,2),i*40+Math.random()*30); },
  'ambient-ocean':   () => { sweep(.04,.8,200,600); setTimeout(()=>sweep(.03,.6,400,200),400); },
  'ambient-crickets':() => { for(let i=0;i<5;i++) setTimeout(()=>tone(4000+Math.random()*1000,'sine',.02,.001,.005,.05,.02,.01),i*60+Math.random()*40); },
  'ambient-chatter': () => { for(let i=0;i<6;i++) setTimeout(()=>bandNoise(.02,.06,800+Math.random()*600,3),i*50+Math.random()*30); },
  'ambient-tick':    () => bandNoise(.08,.008,4000,15),
  'ambient-glow':    () => { initAudio();const t=now();[440,554,659].forEach((f,i)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(f),t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.04*globalVol,t+.1+i*.05);g.gain.setValueAtTime(.04*globalVol,t+.3);g.gain.linearRampToValueAtTime(0,t+.5+i*.05);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+.6+i*.05)}); },
  'ok-soft-tone':()=>tone(523,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'done-soft-ping':()=>{tone(659,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(784,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'ready-soft-chime':()=>{[784,1047,880].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'wait-soft-bloop':()=>chord([1047,880,440,392],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'hold-soft-tick':()=>noise(0.13,0.13,3000),
  'go-soft-tap':()=>bandNoise(0.15,0.08,2000,7),
  'stop-soft-pulse':()=>sweep(0.17,0.08,2900,5900),
  'retry-soft-drone':()=>sweep(0.19,0.1,6500,900),
  'skip-soft-sweep':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(1000),t);o.frequency.exponentialRampToValueAtTime(fs(1200),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'pass-soft-swell':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1200),t);m.type='sine';m.frequency.setValueAtTime(fs(3000.0),t);mg.gain.setValueAtTime(3600,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'fail-soft-fade':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1023,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'check-soft-rise':()=>{const f=659+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'cross-soft-drop':()=>tone(784,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'star-soft-hit':()=>{tone(1047,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(880,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'heart-soft-knock':()=>{[880,440,392].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'flag-soft-ring':()=>chord([440,392,698,1000],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'pin-soft-hum':()=>noise(0.17,0.17,4000),
  'clip-soft-buzz':()=>bandNoise(0.19,0.04,1100,3),
  'lock-soft-whir':()=>sweep(0.21,0.08,3700,8700),
  'key-soft-fizz':()=>sweep(0.23,0.1,4500,1300),
  'shield-soft-snap':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(523),t);o.frequency.exponentialRampToValueAtTime(fs(659),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'award-soft-crackle':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(659),t);m.type='sine';m.frequency.setValueAtTime(fs(1648.0),t);mg.gain.setValueAtTime(1977,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'trophy-soft-pop':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1884,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'medal-soft-click':()=>{const f=1047+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'crown-soft-beep':()=>tone(880,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'gem-soft-boop':()=>{tone(440,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(392,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'bolt-soft-blip':()=>{[392,698,1000].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'fire-soft-bleep':()=>chord([698,1000,1200,523],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'ice-soft-warble':()=>noise(0.21,0.21,5000),
  'wave-soft-trill':()=>bandNoise(0.23,0.08,4700,7),
  'tap-soft-ping':()=>tone(800,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'press-soft-chime':()=>{tone(1000,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(1200,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'hold-soft-bloop':()=>{[1200,600,400].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'release-soft-tick':()=>chord([600,400,1500,2000],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'drag-soft-tap':()=>noise(0.13,0.13,3000),
  'flick-soft-pulse':()=>bandNoise(0.15,0.08,2000,7),
  'swipe-soft-drone':()=>sweep(0.17,0.08,2900,5900),
  'pinch-soft-sweep':()=>sweep(0.19,0.1,6500,900),
  'spread-soft-swell':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(900),t);o.frequency.exponentialRampToValueAtTime(fs(1100),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'twist-soft-fade':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1100),t);m.type='sine';m.frequency.setValueAtTime(fs(2750.0),t);mg.gain.setValueAtTime(3300,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'tilt-soft-rise':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1300,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'shake-soft-drop':()=>{const f=1000+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'rotate-soft-hit':()=>tone(1200,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'orbit-soft-knock':()=>{tone(600,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(400,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'pan-soft-ring':()=>{[400,1500,2000].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'scan-soft-hum':()=>chord([1500,2000,300,900],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'poke-soft-buzz':()=>noise(0.17,0.17,4000),
  'prod-soft-whir':()=>bandNoise(0.19,0.04,1100,3),
  'nudge-soft-fizz':()=>sweep(0.21,0.08,3700,8700),
  'bump-soft-snap':()=>sweep(0.23,0.1,4500,1300),
  'tickle-soft-crackle':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(800),t);o.frequency.exponentialRampToValueAtTime(fs(1000),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'stroke-soft-pop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1000),t);m.type='sine';m.frequency.setValueAtTime(fs(2500.0),t);mg.gain.setValueAtTime(3000,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'rub-soft-click':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2300,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'pat-soft-beep':()=>{const f=600+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'slap-soft-boop':()=>tone(400,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'jab-soft-blip':()=>{tone(1500,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(2000,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'alert-soft-chime':()=>tone(587,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'warn-soft-bloop':()=>{tone(784,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(880,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'info-soft-tick':()=>{[880,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'news-soft-tap':()=>chord([1047,1319,1760,523],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'update-soft-pulse':()=>noise(0.13,0.13,3000),
  'event-soft-drone':()=>bandNoise(0.15,0.08,2000,7),
  'remind-soft-sweep':()=>sweep(0.17,0.08,2900,5900),
  'schedule-soft-swell':()=>sweep(0.19,0.1,6500,900),
  'alarm-soft-fade':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(1500),t);o.frequency.exponentialRampToValueAtTime(fs(1800),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'timer-soft-rise':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1800),t);m.type='sine';m.frequency.setValueAtTime(fs(4500.0),t);mg.gain.setValueAtTime(5400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'clock-soft-drop':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1087,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'bell-soft-hit':()=>{const f=784+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'horn-soft-knock':()=>tone(880,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'siren-soft-ring':()=>{tone(1047,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(1319,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'buzzer-soft-hum':()=>{[1319,1760,523].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'chirp-soft-buzz':()=>chord([1760,523,659,1500],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'tweet-soft-whir':()=>noise(0.17,0.17,4000),
  'hoot-soft-fizz':()=>bandNoise(0.19,0.04,1100,3),
  'howl-soft-snap':()=>sweep(0.21,0.08,3700,8700),
  'bark-soft-crackle':()=>sweep(0.23,0.1,4500,1300),
  'meow-soft-pop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(587),t);o.frequency.exponentialRampToValueAtTime(fs(784),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'moo-soft-click':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(784),t);m.type='sine';m.frequency.setValueAtTime(fs(1960.0),t);mg.gain.setValueAtTime(2352,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'baa-soft-beep':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1980,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'oink-soft-boop':()=>{const f=1047+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'quack-soft-blip':()=>tone(1319,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'croak-soft-bleep':()=>{tone(1760,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(523,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'buzz-soft-warble':()=>{[523,659,1500].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'hum-soft-trill':()=>chord([659,1500,1800,587],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'whine-soft-roll':()=>noise(0.21,0.21,5000),
  'alert-hard-rush':()=>bandNoise(0.23,0.08,4700,7),
  'warn-hard-whoosh':()=>sweep(0.05,0.08,500,2500),
  'info-hard-swish':()=>sweep(0.07,0.1,6500,700),
  'news-hard-swoosh':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(880),t);o.frequency.exponentialRampToValueAtTime(fs(1047),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'update-hard-thwip':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1047),t);m.type='sine';m.frequency.setValueAtTime(fs(2618.0),t);mg.gain.setValueAtTime(3141,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'boot-soft-bloop':()=>tone(440,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'reboot-soft-tick':()=>{tone(554,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(659,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'sleep-soft-tap':()=>{[659,523,392].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'wake-soft-pulse':()=>chord([523,392,784,350],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'hibernate-soft-drone':()=>noise(0.13,0.13,3000),
  'crash-soft-sweep':()=>bandNoise(0.15,0.08,2000,7),
  'recover-soft-swell':()=>sweep(0.17,0.08,2900,5900),
  'backup-soft-fade':()=>sweep(0.19,0.1,6500,900),
  'restore-soft-rise':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(600),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'sync-soft-drop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(800),t);m.type='sine';m.frequency.setValueAtTime(fs(2000.0),t);mg.gain.setValueAtTime(2400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'update-soft-hit':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(940,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'install-soft-knock':()=>{const f=554+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'uninstall-soft-ring':()=>tone(659,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'extract-soft-hum':()=>{tone(523,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(392,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'compress-soft-buzz':()=>{[392,784,350].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'encrypt-soft-whir':()=>chord([784,350,500,600],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'decrypt-soft-fizz':()=>noise(0.17,0.17,4000),
  'scan-soft-snap':()=>bandNoise(0.19,0.04,1100,3),
  'detect-soft-crackle':()=>sweep(0.21,0.08,3700,8700),
  'protect-soft-pop':()=>sweep(0.23,0.1,4500,1300),
  'quarantine-soft-click':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(440),t);o.frequency.exponentialRampToValueAtTime(fs(554),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'repair-soft-beep':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(554),t);m.type='sine';m.frequency.setValueAtTime(fs(1385.0),t);mg.gain.setValueAtTime(1662,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'defrag-soft-boop':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1759,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'optimize-soft-blip':()=>{const f=523+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'clean-soft-bleep':()=>tone(392,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'purge-soft-warble':()=>{tone(784,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(350,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'flush-soft-trill':()=>{[350,500,600].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'reset-soft-roll':()=>chord([500,600,800,440],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'restart-soft-rush':()=>noise(0.21,0.21,5000),
  'boot-hard-whoosh':()=>bandNoise(0.23,0.08,4700,7),
  'reboot-hard-swish':()=>sweep(0.05,0.08,500,2500),
  'sleep-hard-swoosh':()=>sweep(0.07,0.1,6500,700),
  'input-soft-tick':()=>tone(600,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'output-soft-tap':()=>{tone(800,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(1000,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'edit-soft-pulse':()=>{[1000,1200,400].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'delete-soft-drone':()=>chord([1200,400,700,900],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'insert-soft-sweep':()=>noise(0.13,0.13,3000),
  'replace-soft-swell':()=>bandNoise(0.15,0.08,2000,7),
  'find-soft-fade':()=>sweep(0.17,0.08,2900,5900),
  'replace-soft-rise':()=>sweep(0.19,0.1,6500,900),
  'format-soft-drop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(500),t);o.frequency.exponentialRampToValueAtTime(fs(1300),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'parse-soft-hit':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1300),t);m.type='sine';m.frequency.setValueAtTime(fs(3250.0),t);mg.gain.setValueAtTime(3900,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'encode-soft-knock':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1100,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'decode-soft-ring':()=>{const f=800+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'encrypt-soft-hum':()=>tone(1000,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'hash-soft-buzz':()=>{tone(1200,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(400,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'sign-soft-whir':()=>{[400,700,900].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'verify-soft-fizz':()=>chord([700,900,1100,500],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'compress-soft-snap':()=>noise(0.17,0.17,4000),
  'expand-soft-crackle':()=>bandNoise(0.19,0.04,1100,3),
  'wrap-soft-pop':()=>sweep(0.21,0.08,3700,8700),
  'unwrap-soft-click':()=>sweep(0.23,0.1,4500,1300),
  'indent-soft-beep':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(600),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'align-soft-boop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(800),t);m.type='sine';m.frequency.setValueAtTime(fs(2000.0),t);mg.gain.setValueAtTime(2400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'sort-soft-blip':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2100,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'filter-soft-bleep':()=>{const f=1200+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'group-soft-warble':()=>tone(400,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'split-soft-trill':()=>{tone(700,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(900,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'merge-soft-roll':()=>{[900,1100,500].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'join-soft-rush':()=>chord([1100,500,1300,600],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'clip-soft-whoosh':()=>noise(0.21,0.21,5000),
  'input-hard-swish':()=>bandNoise(0.23,0.08,4700,7),
  'output-hard-swoosh':()=>sweep(0.05,0.08,500,2500),
  'edit-hard-thwip':()=>sweep(0.07,0.1,6500,700),
  'delete-hard-zip':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(1000),t);o.frequency.exponentialRampToValueAtTime(fs(1200),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'insert-hard-zap':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1200),t);m.type='sine';m.frequency.setValueAtTime(fs(3000.0),t);mg.gain.setValueAtTime(3600,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'play-soft-tap':()=>tone(500,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'pause-soft-pulse':()=>{tone(600,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(800,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'stop-soft-drone':()=>{[800,1000,400].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'record-soft-sweep':()=>chord([1000,400,700,900],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'capture-soft-swell':()=>noise(0.13,0.13,3000),
  'stream-soft-fade':()=>bandNoise(0.15,0.08,2000,7),
  'buffer-soft-rise':()=>sweep(0.17,0.08,2900,5900),
  'cache-soft-drop':()=>sweep(0.19,0.1,6500,900),
  'render-soft-hit':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(300),t);o.frequency.exponentialRampToValueAtTime(fs(1200),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'export-soft-knock':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1200),t);m.type='sine';m.frequency.setValueAtTime(fs(3000.0),t);mg.gain.setValueAtTime(3600,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'import-soft-ring':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1000,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'convert-soft-hum':()=>{const f=600+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'trim-soft-buzz':()=>tone(800,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'crop-soft-whir':()=>{tone(1000,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(400,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'resize-soft-fizz':()=>{[400,700,900].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'rotate-soft-snap':()=>chord([700,900,1100,300],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'flip-soft-crackle':()=>noise(0.17,0.17,4000),
  'mirror-soft-pop':()=>bandNoise(0.19,0.04,1100,3),
  'blend-soft-click':()=>sweep(0.21,0.08,3700,8700),
  'fade-soft-beep':()=>sweep(0.23,0.1,4500,1300),
  'dissolve-soft-boop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(500),t);o.frequency.exponentialRampToValueAtTime(fs(600),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'wipe-soft-blip':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(600),t);m.type='sine';m.frequency.setValueAtTime(fs(1500.0),t);mg.gain.setValueAtTime(1800,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'slide-soft-bleep':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1900,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'push-soft-warble':()=>{const f=1000+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'pull-soft-trill':()=>tone(400,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'zoom-soft-roll':()=>{tone(700,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(900,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'pan-soft-rush':()=>{[900,1100,300].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'tilt-soft-whoosh':()=>chord([1100,300,1200,500],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'dolly-soft-swish':()=>noise(0.21,0.21,5000),
  'play-hard-swoosh':()=>bandNoise(0.23,0.08,4700,7),
  'pause-hard-thwip':()=>sweep(0.05,0.08,500,2500),
  'stop-hard-zip':()=>sweep(0.07,0.1,6500,700),
  'record-hard-zap':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(800),t);o.frequency.exponentialRampToValueAtTime(fs(1000),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'capture-hard-pow':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1000),t);m.type='sine';m.frequency.setValueAtTime(fs(2500.0),t);mg.gain.setValueAtTime(3000,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'stream-hard-thump':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2100,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'buffer-hard-thud':()=>{const f=700+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'push-soft-pulse':()=>tone(300,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'pull-soft-drone':()=>{tone(400,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(500,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'lift-soft-sweep':()=>{[500,600,200].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'drop-soft-swell':()=>chord([600,200,800,1000],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'throw-soft-fade':()=>noise(0.13,0.13,3000),
  'catch-soft-rise':()=>bandNoise(0.15,0.08,2000,7),
  'grab-soft-drop':()=>sweep(0.17,0.08,2900,5900),
  'release-soft-hit':()=>sweep(0.19,0.1,6500,900),
  'squeeze-soft-knock':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(250),t);o.frequency.exponentialRampToValueAtTime(fs(700),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'stretch-soft-ring':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(700),t);m.type='sine';m.frequency.setValueAtTime(fs(1750.0),t);mg.gain.setValueAtTime(2100,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'bend-soft-hum':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(800,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'twist-soft-buzz':()=>{const f=400+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'turn-soft-whir':()=>tone(500,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'flip-soft-fizz':()=>{tone(600,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(200,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'spin-soft-snap':()=>{[200,800,1000].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'roll-soft-crackle':()=>chord([800,1000,1500,250],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'rock-soft-pop':()=>noise(0.17,0.17,4000),
  'tilt-soft-click':()=>bandNoise(0.19,0.04,1100,3),
  'lean-soft-beep':()=>sweep(0.21,0.08,3700,8700),
  'fall-soft-boop':()=>sweep(0.23,0.1,4500,1300),
  'rise-soft-blip':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(300),t);o.frequency.exponentialRampToValueAtTime(fs(400),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'sink-soft-bleep':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(400),t);m.type='sine';m.frequency.setValueAtTime(fs(1000.0),t);mg.gain.setValueAtTime(1200,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'float-soft-warble':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1600,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'fly-soft-trill':()=>{const f=600+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'land-soft-roll':()=>tone(200,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'takeoff-soft-rush':()=>{tone(800,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(1000,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'dive-soft-whoosh':()=>{[1000,1500,250].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'jump-soft-swish':()=>chord([1500,250,700,300],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'hop-soft-swoosh':()=>noise(0.21,0.21,5000),
  'push-hard-thwip':()=>bandNoise(0.23,0.08,4700,7),
  'pull-hard-zip':()=>sweep(0.05,0.08,500,2500),
  'lift-hard-zap':()=>sweep(0.07,0.1,6500,700),
  'drop-hard-pow':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(500),t);o.frequency.exponentialRampToValueAtTime(fs(600),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'throw-hard-thump':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(600),t);m.type='sine';m.frequency.setValueAtTime(fs(1500.0),t);mg.gain.setValueAtTime(1800,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'catch-hard-thud':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1900,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'grab-hard-clack':()=>{const f=800+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'release-hard-clink':()=>tone(1000,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'squeeze-hard-ding':()=>{tone(1500,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(250,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},
  'home-soft-drone':()=>tone(400,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'back-soft-sweep':()=>{tone(500,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(600,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'forward-soft-swell':()=>{[600,800,350].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'up-soft-fade':()=>chord([800,350,450,700],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'down-soft-rise':()=>noise(0.13,0.13,3000),
  'top-soft-drop':()=>bandNoise(0.15,0.08,2000,7),
  'bottom-soft-hit':()=>sweep(0.17,0.08,2900,5900),
  'first-soft-knock':()=>sweep(0.19,0.1,6500,900),
  'last-soft-ring':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(550),t);o.frequency.exponentialRampToValueAtTime(fs(750),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'prev-soft-hum':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(750),t);m.type='sine';m.frequency.setValueAtTime(fs(1875.0),t);mg.gain.setValueAtTime(2250,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'next-soft-buzz':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(900,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'index-soft-whir':()=>{const f=500+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'contents-soft-fizz':()=>tone(600,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'search-soft-snap':()=>{tone(800,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(350,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'find-soft-crackle':()=>{[350,450,700].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'jump-soft-pop':()=>chord([450,700,900,550],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'skip-soft-click':()=>noise(0.17,0.17,4000),
  'scroll-soft-beep':()=>bandNoise(0.19,0.04,1100,3),
  'page-soft-boop':()=>sweep(0.21,0.08,3700,8700),
  'section-soft-blip':()=>sweep(0.23,0.1,4500,1300),
  'chapter-soft-bleep':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(400),t);o.frequency.exponentialRampToValueAtTime(fs(500),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'part-soft-warble':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(500),t);m.type='sine';m.frequency.setValueAtTime(fs(1250.0),t);mg.gain.setValueAtTime(1500,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'volume-soft-trill':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1700,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'edition-soft-roll':()=>{const f=800+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'version-soft-rush':()=>tone(350,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'branch-soft-whoosh':()=>{tone(450,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(700,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'merge-soft-swish':()=>{[700,900,550].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'fork-soft-swoosh':()=>chord([900,550,750,400],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'clone-soft-thwip':()=>noise(0.21,0.21,5000),
  'home-hard-zip':()=>bandNoise(0.23,0.08,4700,7),
  'back-hard-zap':()=>sweep(0.05,0.08,500,2500),
  'forward-hard-pow':()=>sweep(0.07,0.1,6500,700),
  'up-hard-thump':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(600),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'down-hard-thud':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(800),t);m.type='sine';m.frequency.setValueAtTime(fs(2000.0),t);mg.gain.setValueAtTime(2400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'top-hard-clack':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2050,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'bottom-hard-clink':()=>{const f=450+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'buy-soft-sweep':()=>tone(523,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'sell-soft-swell':()=>{tone(659,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(784,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'trade-soft-fade':()=>{[784,880,440].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'bid-soft-rise':()=>chord([880,440,554,1047],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'offer-soft-drop':()=>noise(0.13,0.13,3000),
  'deal-soft-hit':()=>bandNoise(0.15,0.08,2000,7),
  'save-soft-knock':()=>sweep(0.17,0.08,2900,5900),
  'spend-soft-ring':()=>sweep(0.19,0.1,6500,900),
  'earn-soft-hum':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(392),t);o.frequency.exponentialRampToValueAtTime(fs(698),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'win-soft-buzz':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(698),t);m.type='sine';m.frequency.setValueAtTime(fs(1745.0),t);mg.gain.setValueAtTime(2094,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'lose-soft-whir':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1023,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'gain-soft-fizz':()=>{const f=659+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'profit-soft-snap':()=>tone(784,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'loss-soft-crackle':()=>{tone(880,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(440,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'tax-soft-pop':()=>{[440,554,1047].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'fee-soft-click':()=>chord([554,1047,1319,392],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'tip-soft-beep':()=>noise(0.17,0.17,4000),
  'donate-soft-boop':()=>bandNoise(0.19,0.04,1100,3),
  'subscribe-soft-blip':()=>sweep(0.21,0.08,3700,8700),
  'renew-soft-bleep':()=>sweep(0.23,0.1,4500,1300),
  'cancel-soft-warble':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(523),t);o.frequency.exponentialRampToValueAtTime(fs(659),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'refund-soft-trill':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(659),t);m.type='sine';m.frequency.setValueAtTime(fs(1648.0),t);mg.gain.setValueAtTime(1977,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'exchange-soft-roll':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1884,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'return-soft-rush':()=>{const f=880+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'ship-soft-whoosh':()=>tone(440,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'deliver-soft-swish':()=>{tone(554,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(1047,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'track-soft-swoosh':()=>{[1047,1319,392].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'arrive-soft-thwip':()=>chord([1319,392,698,523],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'receive-soft-zip':()=>noise(0.21,0.21,5000),
  'buy-hard-zap':()=>bandNoise(0.23,0.08,4700,7),
  'sell-hard-pow':()=>sweep(0.05,0.08,500,2500),
  'trade-hard-thump':()=>sweep(0.07,0.1,6500,700),
  'bid-hard-thud':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(784),t);o.frequency.exponentialRampToValueAtTime(fs(880),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'offer-hard-clack':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(880),t);m.type='sine';m.frequency.setValueAtTime(fs(2200.0),t);mg.gain.setValueAtTime(2640,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'deal-hard-clink':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2140,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'save-hard-ding':()=>{const f=554+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'spend-hard-dong':()=>tone(1047,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'earn-hard-tink':()=>{tone(1319,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(392,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},
  'post-soft-swell':()=>tone(880,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'reply-soft-fade':()=>{tone(1108,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(1320,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'mention-soft-rise':()=>{[1320,1760,659].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'tag-soft-drop':()=>chord([1760,659,784,1047],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'invite-soft-hit':()=>noise(0.13,0.13,3000),
  'accept-soft-knock':()=>bandNoise(0.15,0.08,2000,7),
  'decline-soft-ring':()=>sweep(0.17,0.08,2900,5900),
  'block-soft-hum':()=>sweep(0.19,0.1,6500,900),
  'mute-soft-buzz':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(988),t);o.frequency.exponentialRampToValueAtTime(fs(1175),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'report-soft-whir':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1175),t);m.type='sine';m.frequency.setValueAtTime(fs(2938.0),t);mg.gain.setValueAtTime(3525,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'flag-soft-fizz':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1380,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'vote-soft-snap':()=>{const f=1108+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'poll-soft-crackle':()=>tone(1320,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'survey-soft-pop':()=>{tone(1760,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(659,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'quiz-soft-click':()=>{[659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'game-soft-beep':()=>chord([784,1047,523,988],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'challenge-soft-boop':()=>noise(0.17,0.17,4000),
  'request-soft-blip':()=>bandNoise(0.19,0.04,1100,3),
  'approve-soft-bleep':()=>sweep(0.21,0.08,3700,8700),
  'deny-soft-warble':()=>sweep(0.23,0.1,4500,1300),
  'ignore-soft-trill':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(880),t);o.frequency.exponentialRampToValueAtTime(fs(1108),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'archive-soft-roll':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1108),t);m.type='sine';m.frequency.setValueAtTime(fs(2770.0),t);mg.gain.setValueAtTime(3324,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'pin-soft-rush':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2420,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'unpin-soft-whoosh':()=>{const f=1760+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'highlight-soft-swish':()=>tone(659,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'feature-soft-swoosh':()=>{tone(784,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(1047,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'promote-soft-thwip':()=>{[1047,523,988].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'boost-soft-zip':()=>chord([523,988,1175,880],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'trend-soft-zap':()=>noise(0.21,0.21,5000),
  'post-hard-pow':()=>bandNoise(0.23,0.08,4700,7),
  'reply-hard-thump':()=>sweep(0.05,0.08,500,2500),
  'mention-hard-thud':()=>sweep(0.07,0.1,6500,700),
  'tag-hard-clack':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(1320),t);o.frequency.exponentialRampToValueAtTime(fs(1760),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'invite-hard-clink':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1760),t);m.type='sine';m.frequency.setValueAtTime(fs(4400.0),t);mg.gain.setValueAtTime(5280,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'accept-hard-ding':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2359,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'decline-hard-dong':()=>{const f=784+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'block-hard-tink':()=>tone(1047,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'mute-hard-tock':()=>{tone(523,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(988,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},
  'train-soft-fade':()=>tone(500,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'infer-soft-rise':()=>{tone(600,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(700,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'predict-soft-drop':()=>{[700,800,400].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'classify-soft-hit':()=>chord([800,400,900,1000],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'cluster-soft-knock':()=>noise(0.13,0.13,3000),
  'embed-soft-ring':()=>bandNoise(0.15,0.08,2000,7),
  'tokenize-soft-hum':()=>sweep(0.17,0.08,2900,5900),
  'parse-soft-buzz':()=>sweep(0.19,0.1,6500,900),
  'generate-soft-whir':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(450),t);o.frequency.exponentialRampToValueAtTime(fs(850),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'summarize-soft-fizz':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(850),t);m.type='sine';m.frequency.setValueAtTime(fs(2125.0),t);mg.gain.setValueAtTime(2550,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'translate-soft-snap':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1000,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'transcribe-soft-crackle':()=>{const f=600+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'synthesize-soft-pop':()=>tone(700,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'recognize-soft-click':()=>{tone(800,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(400,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'detect-soft-beep':()=>{[400,900,1000].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'segment-soft-boop':()=>chord([900,1000,1200,450],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'track-soft-blip':()=>noise(0.17,0.17,4000),
  'match-soft-bleep':()=>bandNoise(0.19,0.04,1100,3),
  'rank-soft-warble':()=>sweep(0.21,0.08,3700,8700),
  'score-soft-trill':()=>sweep(0.23,0.1,4500,1300),
  'recommend-soft-roll':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(500),t);o.frequency.exponentialRampToValueAtTime(fs(600),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'optimize-soft-rush':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(600),t);m.type='sine';m.frequency.setValueAtTime(fs(1500.0),t);mg.gain.setValueAtTime(1800,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'tune-soft-whoosh':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1800,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'prune-soft-swish':()=>{const f=800+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'quantize-soft-swoosh':()=>tone(400,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'distill-soft-thwip':()=>{tone(900,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(1000,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'ensemble-soft-zip':()=>{[1000,1200,450].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'bootstrap-soft-zap':()=>chord([1200,450,850,500],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'validate-soft-pow':()=>noise(0.21,0.21,5000),
  'train-hard-thump':()=>bandNoise(0.23,0.08,4700,7),
  'infer-hard-thud':()=>sweep(0.05,0.08,500,2500),
  'predict-hard-clack':()=>sweep(0.07,0.1,6500,700),
  'classify-hard-clink':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(700),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'cluster-hard-ding':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(800),t);m.type='sine';m.frequency.setValueAtTime(fs(2000.0),t);mg.gain.setValueAtTime(2400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'embed-hard-dong':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2100,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'tokenize-hard-tink':()=>{const f=900+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'parse-hard-tock':()=>tone(1000,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'generate-hard-twang':()=>{tone(1200,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(450,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},
  'start-soft-rise':()=>tone(400,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'pause-soft-drop':()=>{tone(500,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(600,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'resume-soft-hit':()=>{[600,800,1000].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'quit-soft-knock':()=>chord([800,1000,1200,200],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'save-soft-ring':()=>noise(0.13,0.13,3000),
  'load-soft-hum':()=>bandNoise(0.15,0.08,2000,7),
  'spawn-soft-buzz':()=>sweep(0.17,0.08,2900,5900),
  'despawn-soft-whir':()=>sweep(0.19,0.1,6500,900),
  'respawn-soft-fizz':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(1500),t);o.frequency.exponentialRampToValueAtTime(fs(1800),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'warp-soft-snap':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(1800),t);m.type='sine';m.frequency.setValueAtTime(fs(4500.0),t);mg.gain.setValueAtTime(5400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'portal-soft-crackle':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(900,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'teleport-soft-pop':()=>{const f=500+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'dash-soft-click':()=>tone(600,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'sprint-soft-beep':()=>{tone(800,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(1000,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'crouch-soft-boop':()=>{[1000,1200,200].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'crawl-soft-blip':()=>chord([1200,200,300,1500],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'climb-soft-bleep':()=>noise(0.17,0.17,4000),
  'swim-soft-warble':()=>bandNoise(0.19,0.04,1100,3),
  'fly-soft-trill-2':()=>sweep(0.21,0.08,3700,8700),
  'glide-soft-roll':()=>sweep(0.23,0.1,4500,1300),
  'sneak-soft-rush':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(400),t);o.frequency.exponentialRampToValueAtTime(fs(500),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'hide-soft-whoosh':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(500),t);m.type='sine';m.frequency.setValueAtTime(fs(1250.0),t);mg.gain.setValueAtTime(1500,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'reveal-soft-swish':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1700,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'discover-soft-swoosh':()=>{const f=800+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'explore-soft-thwip':()=>tone(1000,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'collect-soft-zip':()=>{tone(1200,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(200,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'craft-soft-zap':()=>{[200,300,1500].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'build-soft-pow':()=>chord([300,1500,1800,400],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'destroy-soft-thump':()=>noise(0.21,0.21,5000),
  'start-hard-thud':()=>bandNoise(0.23,0.08,4700,7),
  'pause-hard-clack':()=>sweep(0.05,0.08,500,2500),
  'resume-hard-clink':()=>sweep(0.07,0.1,6500,700),
  'quit-hard-ding':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(600),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'save-hard-dong':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(800),t);m.type='sine';m.frequency.setValueAtTime(fs(2000.0),t);mg.gain.setValueAtTime(2400,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'load-hard-tink':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2700,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'spawn-hard-tock':()=>{const f=1200+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'ready-soft-drop':()=>tone(523,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'busy-soft-hit':()=>{tone(659,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(784,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'idle-soft-knock':()=>{[784,440,350].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'active-soft-ring':()=>chord([440,350,600,800],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'inactive-soft-hum':()=>noise(0.13,0.13,3000),
  'pending-soft-buzz':()=>bandNoise(0.15,0.08,2000,7),
  'queued-soft-whir':()=>sweep(0.17,0.08,2900,5900),
  'running-soft-fizz':()=>sweep(0.19,0.1,6500,900),
  'done-soft-snap':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(450),t);o.frequency.exponentialRampToValueAtTime(fs(550),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'error-soft-crackle':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(550),t);m.type='sine';m.frequency.setValueAtTime(fs(1375.0),t);mg.gain.setValueAtTime(1650,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'warn-soft-pop':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1023,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'info-soft-click':()=>{const f=659+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'debug-soft-beep':()=>tone(784,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'trace-soft-boop':()=>{tone(440,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(350,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'fatal-soft-blip':()=>{[350,600,800].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'critical-soft-bleep':()=>chord([600,800,1000,450],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'major-soft-warble':()=>noise(0.17,0.17,4000),
  'minor-soft-trill':()=>bandNoise(0.19,0.04,1100,3),
  'patch-soft-roll':()=>sweep(0.21,0.08,3700,8700),
  'build-soft-rush':()=>sweep(0.23,0.1,4500,1300),
  'deploy-soft-whoosh':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(523),t);o.frequency.exponentialRampToValueAtTime(fs(659),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'stage-soft-swish':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(659),t);m.type='sine';m.frequency.setValueAtTime(fs(1648.0),t);mg.gain.setValueAtTime(1977,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'prod-soft-swoosh':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1884,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'test-soft-thwip':()=>{const f=440+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'dev-soft-zip':()=>tone(350,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'local-soft-zap':()=>{tone(600,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(800,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'remote-soft-pow':()=>{[800,1000,450].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'online-soft-thump':()=>chord([1000,450,550,523],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'offline-soft-thud':()=>noise(0.21,0.21,5000),
  'ready-hard-clack':()=>bandNoise(0.23,0.08,4700,7),
  'busy-hard-clink':()=>sweep(0.05,0.08,500,2500),
  'idle-hard-ding':()=>sweep(0.07,0.1,6500,700),
  'active-hard-dong':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(784),t);o.frequency.exponentialRampToValueAtTime(fs(440),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'inactive-hard-tink':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(440),t);m.type='sine';m.frequency.setValueAtTime(fs(1100.0),t);mg.gain.setValueAtTime(1320,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'pending-hard-tock':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(2050,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'queued-hard-twang':()=>{const f=600+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'running-hard-pluck':()=>tone(800,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'done-hard-strum':()=>{tone(1000,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(450,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},
  'error-hard-bow':()=>{[450,550,523].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.99,0.011,0.04,0.25,0.07,0.06),i*53))},
  'warn-hard-slide':()=>chord([550,523,659,784],'sawtooth',0.23,0.014,0.045,0.3,0.09,0.08,54),
  'wind-soft-hit':()=>tone(100,'sine',0.05,0.002,0.01,0.1,0.03,0.02),
  'rain-soft-knock':()=>{tone(200,'triangle',0.07,0.005,0.015,0.15,0.05,0.04);setTimeout(()=>tone(300,'square',0.06,0.005,0.015,0.12,0.05,0.04),41)},
  'storm-soft-ring':()=>{[300,80,150].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.06,0.008,0.02,0.2,0.07,0.06),i*37))},
  'thunder-soft-hum':()=>chord([80,150,250,50],'sawtooth',0.11,0.011,0.025,0.25,0.09,0.08,48),
  'lightning-soft-buzz':()=>noise(0.13,0.13,3000),
  'snow-soft-whir':()=>bandNoise(0.15,0.08,2000,7),
  'hail-soft-fizz':()=>sweep(0.17,0.08,2900,5900),
  'fog-soft-snap':()=>sweep(0.19,0.1,6500,900),
  'mist-soft-crackle':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(60),t);o.frequency.exponentialRampToValueAtTime(fs(120),t+0.25);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.21*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.3);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.35)},
  'cloud-soft-pop':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(120),t);m.type='sine';m.frequency.setValueAtTime(fs(300.0),t);mg.gain.setValueAtTime(360,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.23*globalVol,t+0.014);g.gain.exponentialRampToValueAtTime(1e-5,t+0.7);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.75);m.start(t);m.stop(t+0.75)},
  'sun-soft-click':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(600,'square',0.04,0.002,0.02,0.1,0.11,0.06),i*60)},
  'moon-soft-beep':()=>{const f=200+Math.random()*211;tone(f,'sawtooth',0.07,0.005,0.025,0.15,0.13,0.08)},
  'star-soft-boop':()=>tone(300,'sine',0.09,0.008,0.03,0.2,0.03,0.02),
  'space-soft-blip':()=>{tone(80,'triangle',0.11,0.011,0.035,0.25,0.05,0.04);setTimeout(()=>tone(150,'square',0.09,0.011,0.035,0.2,0.05,0.04),53)},
  'void-soft-bleep':()=>{[150,250,50].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.14,0.014,0.04,0.3,0.07,0.06),i*49))},
  'dream-soft-warble':()=>chord([250,50,400,60],'sawtooth',0.15,0.002,0.045,0.1,0.09,0.08,60),
  'sleep-soft-trill':()=>noise(0.17,0.17,4000),
  'wake-soft-roll':()=>bandNoise(0.19,0.04,1100,3),
  'dawn-soft-rush':()=>sweep(0.21,0.08,3700,8700),
  'dusk-soft-whoosh':()=>sweep(0.23,0.1,4500,1300),
  'noon-soft-swish':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(100),t);o.frequency.exponentialRampToValueAtTime(fs(200),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'midnight-soft-swoosh':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(200),t);m.type='sine';m.frequency.setValueAtTime(fs(500.0),t);mg.gain.setValueAtTime(600,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.07*globalVol,t+0.005);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);m.start(t);m.stop(t+0.45)},
  'spring-soft-thwip':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1400,'square',0.11,0.008,0.04,0.2,0.11,0.06),i*72)},
  'summer-soft-zip':()=>{const f=80+Math.random()*223;tone(f,'sawtooth',0.11,0.011,0.045,0.25,0.13,0.08)},
  'fall-soft-zap':()=>tone(150,'sine',0.13,0.014,0.01,0.3,0.03,0.02),
  'winter-soft-pow':()=>{tone(250,'triangle',0.15,0.002,0.015,0.1,0.05,0.04);setTimeout(()=>tone(50,'square',0.12,0.002,0.015,0.08,0.05,0.04),65)},
  'forest-soft-thump':()=>{[50,400,60].forEach((f,i)=>setTimeout(()=>tone(f,'square',0.49,0.005,0.02,0.15,0.07,0.06),i*41))},
  'ocean-soft-thud':()=>chord([400,60,120,100],'sawtooth',0.19,0.008,0.025,0.2,0.09,0.08,72),
  'desert-soft-clack':()=>noise(0.21,0.21,5000),
  'wind-hard-clink':()=>bandNoise(0.23,0.08,4700,7),
  'rain-hard-ding':()=>sweep(0.05,0.08,500,2500),
  'storm-hard-dong':()=>sweep(0.07,0.1,6500,700),
  'thunder-hard-tink':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(300),t);o.frequency.exponentialRampToValueAtTime(fs(80),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.09*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'lightning-hard-tock':()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain(),m=ctx.createOscillator(),mg=ctx.createGain();o.type='triangle';o.frequency.setValueAtTime(fs(80),t);m.type='sine';m.frequency.setValueAtTime(fs(200.0),t);mg.gain.setValueAtTime(240,t);m.connect(mg);mg.connect(o.frequency);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.11*globalVol,t+0.011);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);soften(o,900).connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);m.start(t);m.stop(t+0.65)},
  'snow-hard-twang':()=>{for(let i=0;i<5;i++)setTimeout(()=>tone(1850,'square',0.31,0.014,0.02,0.3,0.11,0.06),i*54)},
  'hail-hard-pluck':()=>{const f=250+Math.random()*235;tone(f,'sawtooth',0.15,0.002,0.025,0.1,0.13,0.08)},
  'fog-hard-strum':()=>tone(50,'sine',0.17,0.005,0.03,0.15,0.03,0.02),
  'mist-hard-bow':()=>{tone(400,'triangle',0.19,0.008,0.035,0.2,0.05,0.04);setTimeout(()=>tone(60,'square',0.15,0.008,0.035,0.16,0.05,0.04),77)},

  // ── RETRO (20) ──
  'retro-blip':       ()=>tone(880,'square',.12,.002,.01,.05,.02,.03),
  'retro-bloop':      ()=>tone(220,'square',.14,.005,.02,.08,.04,.05),
  'retro-laser':      ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(fs(1200),t);o.frequency.exponentialRampToValueAtTime(fs(100),t+0.15);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.12*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.18);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.2)},
  'retro-jump':       ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(fs(200),t);o.frequency.exponentialRampToValueAtTime(fs(600),t+0.1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.1*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.15);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.18)},
  'retro-coin':       ()=>{tone(988,'square',.1,.002,.01,.04,.02,.03);setTimeout(()=>tone(1319,'square',.12,.002,.01,.06,.03,.04),50)},
  'retro-powerup':    ()=>{[523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.01,.04,.02,.03),i*40))},
  'retro-death':      ()=>{[500,450,400,350,300,250].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.01,.04,.03,.04),i*60))},
  'retro-select':     ()=>tone(660,'square',.08,.002,.008,.03,.02,.02),
  'retro-start':      ()=>{[262,330,392,523].forEach((f,i)=>setTimeout(()=>tone(f,'square',.12,.003,.01,.05,.03,.04),i*70))},
  'retro-pause':      ()=>{tone(440,'square',.1,.002,.01,.04,.02,.03);setTimeout(()=>tone(440,'square',.1,.002,.01,.04,.02,.03),120)},
  'retro-1up':        ()=>{[523,659,784,1047,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*50))},
  'retro-warp':       ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(fs(100),t);o.frequency.exponentialRampToValueAtTime(fs(2000),t+0.2);o.frequency.exponentialRampToValueAtTime(fs(100),t+0.4);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.1*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.45);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.5)},
  'retro-hit':        ()=>{tone(200,'square',.14,.001,.005,.02,.01,.02);noise(.08,.04)},
  'retro-miss':       ()=>tone(150,'square',.08,.002,.02,.06,.04,.05),
  'retro-shield':     ()=>{[800,1000,800,1000].forEach((f,i)=>setTimeout(()=>tone(f,'square',.06,.002,.008,.02,.02,.02),i*30))},
  'retro-bomb':       ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(fs(400),t);o.frequency.exponentialRampToValueAtTime(fs(30),t+0.3);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.15*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.4);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.45);noise(.12,.35)},
  'retro-pickup':     ()=>{tone(1047,'square',.1,.002,.008,.03,.02,.03);setTimeout(()=>tone(1319,'square',.08,.002,.008,.02,.02,.02),35)},
  'retro-door':       ()=>{tone(180,'square',.08,.005,.015,.06,.04,.04);setTimeout(()=>tone(240,'square',.06,.005,.015,.04,.03,.03),70)},
  'retro-stairs':     ()=>{[300,350,400,450,500].forEach((f,i)=>setTimeout(()=>tone(f,'square',.06,.002,.008,.02,.02,.02),i*35))},
  'retro-secret':     ()=>{[523,523,523,659,784,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'square',.08,.002,.008,.03,.02,.03),i*60))},

  // ── ARCADE (18) ──
  'arcade-insert-coin':()=>{tone(988,'square',.12,.002,.01,.03,.02,.03);setTimeout(()=>tone(1319,'square',.14,.002,.01,.05,.03,.04),60);setTimeout(()=>tone(1568,'square',.1,.002,.01,.04,.03,.03),120)},
  'arcade-ready':     ()=>{[392,494,587,784].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.003,.01,.04,.03,.03),i*80))},
  'arcade-go':        ()=>{tone(523,'square',.14,.002,.008,.03,.02,.03);setTimeout(()=>tone(784,'square',.16,.002,.008,.04,.03,.04),70);setTimeout(()=>tone(1047,'square',.12,.002,.008,.05,.03,.04),140)},
  'arcade-high-score':()=>{[784,880,988,1047,1175,1319,1175,1319,1568].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*55))},
  'arcade-game-over': ()=>{[440,415,392,370,349,330,311,294].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.003,.015,.05,.04,.05),i*80))},
  'arcade-continue':  ()=>{[330,330,392,330,392,523].forEach((f,i)=>setTimeout(()=>tone(f,'square',.08,.002,.008,.03,.02,.03),i*90))},
  'arcade-credit':    ()=>{tone(1175,'square',.1,.001,.008,.03,.02,.02);setTimeout(()=>tone(1568,'square',.12,.001,.008,.04,.03,.03),45)},
  'arcade-bonus-round':()=>{[523,659,784,1047,784,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*45))},
  'arcade-time-warning':()=>{const b=()=>{tone(880,'square',.12,.001,.005,.02,.01,.02)};b();setTimeout(b,120);setTimeout(b,240);setTimeout(b,360)},
  'arcade-perfect':   ()=>{[1047,1319,1568,2093].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*40))},
  'arcade-combo-x2':  ()=>{tone(660,'square',.1,.002,.008,.03,.02,.03);setTimeout(()=>tone(880,'square',.12,.002,.008,.04,.02,.03),50)},
  'arcade-combo-x3':  ()=>{[660,880,1100].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*45))},
  'arcade-combo-x4':  ()=>{[660,880,1100,1320].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.008,.03,.02,.03),i*40))},
  'arcade-whack':     ()=>{tone(300,'square',.15,.001,.005,.02,.01,.02);noise(.1,.03)},
  'arcade-miss-target':()=>sweep(.08,.06,800,200),
  'arcade-jackpot':   ()=>{[523,659,784,1047,1319,1568,1319,1568,2093].forEach((f,i)=>setTimeout(()=>tone(f,'square',.1,.002,.006,.03,.02,.02),i*50))},
  'arcade-ticket':    ()=>{tone(1200,'square',.06,.001,.005,.02,.01,.02);setTimeout(()=>tone(1400,'square',.05,.001,.005,.02,.01,.02),30)},
  'arcade-siren':     ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(fs(600),t);o.frequency.linearRampToValueAtTime(fs(900),t+0.15);o.frequency.linearRampToValueAtTime(fs(600),t+0.3);o.frequency.linearRampToValueAtTime(fs(900),t+0.45);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.08*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.5);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.55)},

  // ── NOSTALGIA (16) ──
  'dial-up':          ()=>{bandNoise(.08,.15,2400,5);setTimeout(()=>tone(1070,'square',.06,.002,.01,.04,.03,.08),160);setTimeout(()=>tone(1270,'square',.06,.002,.01,.04,.03,.08),280);setTimeout(()=>bandNoise(.06,.2,1800,3),400)},
  'floppy-read':      ()=>{const b=()=>bandNoise(.06,.03,3000,8);b();setTimeout(b,50);setTimeout(b,100);setTimeout(b,180);setTimeout(b,230)},
  'crt-on':           ()=>{sweep(.1,.08,200,8000);setTimeout(()=>tone(15700,'sine',.03,.01,.02,.1,.08,.12),100)},
  'crt-off':          ()=>{sweep(.1,.06,8000,200);tone(120,'sine',.08,.001,.01,.03,.04,.06)},
  'typewriter-key':   ()=>{tone(3500,'square',.08,.001,.003,.01,.01,.01);noise(.06,.02)},
  'typewriter-bell':  ()=>tone(2200,'sine',.12,.001,.01,.08,.06,.1),
  'cassette-play':    ()=>{tone(80,'sine',.04,.005,.01,.06,.03,.04);noise(.03,.08)},
  'cassette-rewind':  () => sweep(.1,.2,500,6000),
  'vhs-insert':       ()=>{noise(.05,.08);setTimeout(()=>tone(120,'sine',.04,.005,.02,.05,.04,.06),100);setTimeout(()=>noise(.03,.04),200)},
  'vinyl-scratch':    () => sweep(.15,.08,4000,500),
  'vinyl-crackle':    ()=>{for(let i=0;i<8;i++)setTimeout(()=>bandNoise(.03,.015,4000+Math.random()*2000,12),i*25+Math.random()*15)},
  'pager-beep':       ()=>{const b=()=>tone(1000,'square',.08,.001,.005,.02,.01,.02);b();setTimeout(b,80);setTimeout(b,160)},
  'nokia-beep':       ()=>{[659,587,370,415,587,523,294,330,523,440].forEach((f,i)=>setTimeout(()=>tone(f,'square',.06,.001,.005,.02,.01,.02),i*60))},
  'camera-shutter':   ()=>{noise(.12,.02);setTimeout(()=>noise(.1,.025),60)},
  'film-advance':     ()=>{for(let i=0;i<4;i++)setTimeout(()=>{noise(.04,.01);tone(2000+i*200,'square',.02,.001,.003,.01,.01,.01)},i*30)},
  'projector-click':  ()=>{tone(3000,'square',.06,.001,.002,.005,.01,.01);noise(.05,.015)},

  // ── LOOPS (12) ──
  'loop-loading':     ()=>{[400,500,600,500].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.005,.01,.04,.03,.03),i*100))},
  'loop-processing':  ()=>{[300,450,300,450].forEach((f,i)=>setTimeout(()=>tone(f,'triangle',.05,.003,.008,.03,.02,.02),i*80))},
  'loop-recording':   ()=>{[220,220,330,220].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.07,.005,.01,.05,.03,.04),i*120))},
  'loop-connecting':  ()=>{[500,700,500,700].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.05,.003,.008,.03,.02,.02),i*90))},
  'loop-scanning':    ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(300),t);o.frequency.linearRampToValueAtTime(fs(800),t+0.3);o.frequency.linearRampToValueAtTime(fs(300),t+0.6);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.65);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.7)},
  'loop-streaming':   ()=>{[600,650,700,650].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.04,.003,.006,.02,.02,.02),i*70))},
  'loop-syncing':     ()=>{tone(500,'triangle',.05,.003,.008,.03,.02,.02);setTimeout(()=>tone(500,'triangle',.05,.003,.008,.03,.02,.02),150);setTimeout(()=>tone(700,'triangle',.06,.003,.008,.04,.02,.03),300)},
  'loop-uploading':   ()=>{[400,500,600,700].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.04,.002,.006,.02,.02,.02),i*60))},
  'loop-downloading': ()=>{[700,600,500,400].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.04,.002,.006,.02,.02,.02),i*60))},
  'loop-buffering':   ()=>{[350,350,500,350].forEach((f,i)=>setTimeout(()=>tone(f,'triangle',.04,.003,.008,.02,.02,.02),i*110))},
  'loop-thinking':    ()=>{[440,550,660,550].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.03,.005,.01,.03,.02,.03),i*95))},
  'loop-heartbeat':   ()=>{tone(80,'sine',.1,.005,.02,.04,.03,.04);setTimeout(()=>tone(80,'sine',.08,.005,.02,.03,.03,.03),120)},

  // ── SELECTION (8) ──
  select: e => {
    const v = voice(jit(.13, .08), .15);
    if (e >= 1) tick(v, 2700, { ring: .006, level: .45, q: 2 });
    strike(v, 1046.5, { ring: .09, level: .55, material: 'wood' });
    thock(v, 420, { ring: .03, level: .35 });
    if (e === 2) thock(v, 210, { ring: .05, level: .35 });
  },
  'deselect':         ()=>tone(520,'sine',.08,.003,.01,.04,.03,.03),
  check: e => {
    const v = voice(.16, .15);
    tick(v, 2600, { ring: .006, level: .5, q: 2 });
    strike(v, 1318.51, { ring: .09, level: .45, material: 'wood' });
    if (e >= 1) thock(v, 330, { ring: .03, level: .4 });
    if (e === 2) strike(v, 659.25, { ring: .12, level: .35, material: 'wood' });
  },
  // Your pick: the old two steps down, G then D, as quick wood notes.
  uncheck: e => {
    const v = voice(.15, .15);
    if (e >= 1) tick(v, 2200, { ring: .004, level: .3, q: 2 });
    strike(v, 783.99, { ring: .07, level: .4, material: 'wood' });
    strike(v, 587.33, { at: .04, ring: .09, level: .45, material: 'wood' });
    if (e === 2) thock(v, 147, { at: .04, ring: .05, level: .35 });
  },
  'expand':           ()=>{[400,500,650].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.003,.008,.03,.02,.02),i*30))},
  'collapse':         ()=>{[650,500,400].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.003,.008,.03,.02,.02),i*30))},
  'redo':             ()=>{tone(500,'sine',.07,.003,.008,.03,.02,.02);setTimeout(()=>tone(650,'sine',.09,.003,.008,.04,.03,.03),45)},
  'reaction':         ()=>{tone(880,'sine',.08,.002,.006,.03,.02,.02);setTimeout(()=>tone(1100,'sine',.06,.002,.006,.02,.02,.02),30);setTimeout(()=>tone(1320,'sine',.04,.002,.006,.02,.02,.02),55)},

  // ── PROGRESS (10) ──
  'start':            ()=>{tone(350,'sine',.08,.005,.01,.05,.03,.03);setTimeout(()=>tone(500,'sine',.1,.005,.01,.06,.04,.04),60)},
  'progress-step':    ()=>tone(600,'sine',.07,.003,.008,.03,.02,.02),
  'queued':           ()=>{tone(300,'triangle',.06,.005,.01,.04,.03,.03);setTimeout(()=>tone(300,'triangle',.04,.005,.01,.03,.02,.02),100)},
  'checkpoint':       ()=>{tone(700,'sine',.1,.003,.01,.05,.03,.03);setTimeout(()=>tone(880,'sine',.08,.003,.01,.04,.03,.03),50)},
  'retry':            ()=>{sweep(.05,.04,600,1200);setTimeout(()=>tone(500,'sine',.07,.003,.008,.03,.02,.02),60)},
  'blocked':          ()=>{tone(200,'sawtooth',.08,.002,.01,.04,.03,.04);setTimeout(()=>tone(200,'sawtooth',.06,.002,.01,.03,.03,.03),80)},
  'resume':           ()=>{[350,450,600].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.07,.003,.008,.03,.02,.02),i*40))},
  'processing':       ()=>{tone(440,'triangle',.05,.003,.008,.03,.02,.02);setTimeout(()=>tone(550,'triangle',.05,.003,.008,.03,.02,.02),70);setTimeout(()=>tone(440,'triangle',.04,.003,.008,.02,.02,.02),140)},
  'streaming':        ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(400),t);o.frequency.linearRampToValueAtTime(fs(600),t+0.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.05*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},
  'pipeline':         ()=>{[300,400,500,600,700].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.04,.002,.006,.02,.02,.02),i*35))},

  // ── REWARD (10) ──
  'reward':           ()=>{[523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.12,.003,.01,.05,.04,.04),i*55))},
  'streak':           ()=>{[660,880,1100,1320].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.002,.008,.03,.02,.02),i*40))},
  'rank-up':          ()=>{[392,494,587,784,988].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.04,.03,.03),i*60))},
  'daily-bonus':      ()=>{tone(523,'sine',.1,.003,.01,.04,.03,.03);setTimeout(()=>tone(659,'sine',.12,.003,.01,.05,.04,.04),70);setTimeout(()=>{[784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.002,.008,.03,.02,.03),i*35))},140)},
  'multiplier':       ()=>{[500,750,1000,1250,1500].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.002,.006,.02,.02,.02),i*30))},
  'treasure':         ()=>{[262,330,392,523,659,784].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.05,.03,.04),i*50))},
  'gift':             ()=>{noise(.05,.03);setTimeout(()=>{[800,1000,1200].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.002,.008,.03,.02,.03),i*40))},40)},
  'crown':            ()=>{[523,784,1047,784,1047,1568].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.04,.03,.03),i*65))},
  'prestige':         ()=>{[1047,988,880,784,880,988,1047,1319,1568].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.003,.01,.04,.03,.03),i*50))},
  'jackpot':          ()=>{[523,659,784,1047,1319,1568,1319,1568,2093].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.002,.008,.03,.02,.03),i*45))},

  // ── HEALTH (10) ──
  'heartbeat':        ()=>{tone(60,'sine',.12,.005,.02,.04,.04,.05);setTimeout(()=>tone(60,'sine',.1,.005,.02,.03,.04,.04),130)},
  'breathe-in':       ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(200),t);o.frequency.linearRampToValueAtTime(fs(400),t+0.8);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.06*globalVol,t+0.4);g.gain.linearRampToValueAtTime(0.03*globalVol,t+0.8);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.85)},
  'breathe-out':      ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(400),t);o.frequency.linearRampToValueAtTime(fs(200),t+1);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.06*globalVol,t+.002);g.gain.linearRampToValueAtTime(0,t+1);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+1.05)},
  'meditation-bell':  ()=>tone(528,'sine',.14,.001,.02,.4,.3,.5),
  'timer-tick':       ()=>tone(1200,'sine',.04,.001,.003,.01,.01,.01),
  'timer-complete':   ()=>{[528,660,784].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.08,.06,.08),i*120))},
  'mood-positive':    ()=>{[400,500,600].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.07,.005,.01,.04,.03,.03),i*50))},
  'mood-neutral':     () => tone(440,'sine',.06,.01,.03,.25,.12,.06),
  'mood-negative':    ()=>{[500,420,350].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.005,.01,.04,.03,.03),i*55))},
  'hydration':        ()=>{tone(800,'sine',.06,.003,.008,.03,.02,.02);noise(.03,.02);setTimeout(()=>tone(1000,'sine',.05,.003,.008,.02,.02,.02),50)},

  // ── EDUCATION (10) ──
  'correct-answer':   ()=>{tone(523,'sine',.1,.003,.01,.04,.03,.03);setTimeout(()=>tone(659,'sine',.12,.003,.01,.05,.04,.04),50);setTimeout(()=>tone(784,'sine',.1,.003,.01,.04,.03,.03),100)},
  'wrong-answer':     ()=>{tone(300,'sawtooth',.08,.002,.01,.04,.03,.04);setTimeout(()=>tone(250,'sawtooth',.06,.002,.01,.03,.03,.03),70)},
  'hint':             ()=>{tone(880,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(880,'sine',.04,.003,.008,.02,.02,.02),100);setTimeout(()=>tone(1100,'sine',.06,.003,.008,.03,.02,.02),200)},
  'quiz-start':       ()=>{[392,494,587,784].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.003,.01,.04,.03,.03),i*60))},
  'quiz-end':         ()=>{[784,659,523,392].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.08,.005,.015,.06,.04,.05),i*80))},
  'lesson-complete':  ()=>{[523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.05,.04,.04),i*70))},
  'streak-study':     ()=>{[660,880,1100].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.07,.002,.008,.03,.02,.02),i*35))},
  'flashcard-flip':   ()=>{sweep(.04,.03,500,2000);setTimeout(()=>tone(700,'sine',.05,.002,.006,.02,.02,.02),40)},
  'bookmark-add':     ()=>{tone(600,'sine',.08,.003,.008,.03,.02,.03);setTimeout(()=>tone(750,'sine',.06,.003,.008,.03,.02,.02),40)},
  'new-concept':      ()=>{tone(440,'sine',.05,.005,.01,.04,.03,.03);setTimeout(()=>{[660,880].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.002,.008,.03,.02,.02),i*30))},80)},

  // ── DEVOPS (10) ──
  'build-start':      ()=>{tone(300,'triangle',.08,.005,.01,.04,.03,.03);setTimeout(()=>tone(400,'triangle',.06,.005,.01,.03,.02,.02),60);setTimeout(()=>tone(500,'triangle',.04,.005,.01,.02,.02,.02),120)},
  'build-pass':       ()=>{[523,659,784].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.04,.03,.03),i*50))},
  'build-fail':       () => { tone(250,'sawtooth',.12,.005,.02,.15,.08,.04); setTimeout(()=>tone(200,'sawtooth',.1,.005,.02,.1,.08,.04),80); },
  'deploy-start':     ()=>{[350,450,550,650].forEach((f,i)=>setTimeout(()=>tone(f,'triangle',.06,.003,.008,.03,.02,.02),i*45))},
  'deploy-success':   ()=>{[523,659,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.003,.01,.05,.04,.04),i*55))},
  'deploy-fail':      ()=>{[400,350,300,250].forEach((f,i)=>setTimeout(()=>tone(f,'sawtooth',.08,.002,.01,.04,.03,.04),i*60))},
  'test-pass':        ()=>{tone(600,'sine',.08,.003,.008,.03,.02,.02);setTimeout(()=>tone(800,'sine',.1,.003,.008,.04,.03,.03),40)},
  'test-fail':        ()=>{tone(350,'sawtooth',.08,.002,.01,.04,.03,.04);setTimeout(()=>tone(280,'sawtooth',.06,.002,.01,.03,.03,.03),60)},
  'commit':           ()=>{noise(.04,.02);setTimeout(()=>tone(700,'sine',.07,.002,.008,.03,.02,.02),30)},
  'merge':            ()=>{tone(400,'sine',.06,.003,.008,.03,.02,.02);tone(600,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(500,'sine',.08,.003,.01,.04,.03,.03),60)},

  // ── ACCESSIBILITY (8) ──
  'focus-ring':       ()=>tone(880,'sine',.05,.002,.006,.02,.02,.02),
  'tab-navigate':     ()=>tone(660,'sine',.04,.002,.005,.02,.01,.02),
  'screen-reader-enter':()=>{tone(400,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(600,'sine',.08,.003,.008,.04,.03,.03),45)},
  'screen-reader-exit':()=>{tone(600,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(400,'sine',.05,.003,.008,.03,.02,.02),45)},
  'landmark':         ()=>{tone(500,'sine',.06,.003,.01,.04,.03,.03);setTimeout(()=>tone(700,'sine',.05,.003,.008,.03,.02,.02),50);setTimeout(()=>tone(500,'sine',.04,.003,.008,.02,.02,.02),100)},
  'skip-link':        () => sweep(.1,.05,800,2000),
  'aria-expand':      ()=>{[500,600,720].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.05,.002,.006,.02,.02,.02),i*25))},
  'aria-alert':       ()=>{tone(800,'sine',.08,.002,.008,.03,.02,.02);setTimeout(()=>tone(800,'sine',.06,.002,.008,.02,.02,.02),100);setTimeout(()=>tone(1000,'sine',.08,.002,.008,.04,.03,.03),200)},

  // ── IOT (10) ──
  'device-pair':      ()=>{tone(500,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(650,'sine',.06,.003,.008,.03,.02,.02),50);setTimeout(()=>tone(800,'sine',.08,.003,.01,.04,.03,.03),100)},
  'device-unpair':    ()=>{tone(800,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(650,'sine',.05,.003,.008,.03,.02,.02),50);setTimeout(()=>tone(500,'sine',.04,.003,.008,.02,.02,.02),100)},
  'sensor-trigger':   ()=>{tone(1000,'sine',.08,.002,.006,.02,.02,.02);noise(.03,.015)},
  'sensor-clear':     ()=>{tone(600,'sine',.06,.003,.008,.03,.02,.02);setTimeout(()=>tone(800,'sine',.05,.003,.008,.02,.02,.02),40)},
  'firmware-update':  ()=>{[300,400,500,600,700,800].forEach((f,i)=>setTimeout(()=>tone(f,'triangle',.04,.002,.006,.02,.02,.02),i*40))},
  'battery-low':      ()=>{tone(300,'sawtooth',.06,.002,.01,.04,.03,.04);setTimeout(()=>tone(250,'sawtooth',.04,.002,.01,.03,.03,.03),100)},
  'battery-full':     ()=>{[400,500,600,800].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.003,.008,.03,.02,.02),i*40))},
  'thermostat-up':    ()=>{[400,500,600].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.05,.003,.008,.03,.02,.02),i*35))},
  'thermostat-down':  ()=>{[600,500,400].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.05,.003,.008,.03,.02,.02),i*35))},
  'smart-home':       ()=>{tone(440,'sine',.06,.005,.01,.04,.03,.03);setTimeout(()=>{[660,880].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.05,.002,.008,.03,.02,.02),i*30))},70)},

  // ── CINEMATIC (10) ──
  'dramatic-reveal':  ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(80),t);o.frequency.exponentialRampToValueAtTime(fs(400),t+0.6);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.15*globalVol,t+0.5);g.gain.exponentialRampToValueAtTime(1e-5,t+0.8);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.85)},
  'suspense':         ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(100),t);o.frequency.linearRampToValueAtTime(fs(110),t+0.8);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.04*globalVol,t+.002);g.gain.linearRampToValueAtTime(0.08*globalVol,t+0.6);g.gain.exponentialRampToValueAtTime(1e-5,t+0.85);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.9)},
  'plot-twist':       ()=>{tone(300,'sine',.06,.005,.015,.06,.04,.05);setTimeout(()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(300),t);o.frequency.exponentialRampToValueAtTime(fs(900),t+0.15);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.12*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.25);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.3)},120)},
  'flashback':        ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(600),t);o.frequency.exponentialRampToValueAtTime(fs(300),t+0.5);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.08*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.6);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.65);sweep(.04,.3,3000,500)},
  'time-lapse':       ()=>{[300,400,500,600,800,1000].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.04,.002,.006,.02,.02,.02),i*30))},
  'zoom-dramatic':    ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(200),t);o.frequency.exponentialRampToValueAtTime(fs(800),t+0.3);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.04*globalVol,t+.002);g.gain.linearRampToValueAtTime(0.12*globalVol,t+0.25);g.gain.exponentialRampToValueAtTime(1e-5,t+0.35);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.4)},
  'fade-to-black':    ()=>{initAudio();const t=now(),o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(fs(400),t);o.frequency.linearRampToValueAtTime(fs(200),t+0.8);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(0.08*globalVol,t+.002);g.gain.exponentialRampToValueAtTime(1e-5,t+0.9);o.connect(g);g.connect(masterGain);o.start(t);o.stop(t+0.95)},
  'title-card':       ()=>{[262,330,392,523].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.1,.005,.015,.08,.06,.08),i*100))},
  'credits-roll':     ()=>{[523,494,440,392,440,494,523,659].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.06,.005,.01,.04,.03,.04),i*80))},
  'the-end':          ()=>{[523,784,1047].forEach((f,i)=>setTimeout(()=>tone(f,'sine',.12,.005,.02,.1,.08,.1),i*150));setTimeout(()=>tone(1047,'sine',.08,.005,.02,.2,.15,.2),600)},
};

// ===== LEVELS =====
// Each sound's level in dB, matched by the benchmark (bench/) to a loudness target
// for its kind of sound. One character per sound, in getSounds() order:
// char code minus 80 is the offset in half dB. Regenerate after changing a sound.
const LEVELS='SJNjY_bN_OaPBOffMHtHlmttstccW_rsqtetpYPk`[tqQ[66X]XVTE[`[]t`R[Q[HXtktYt[UVUSTfrtdtegcttjelrttBV]^bo^ctbWqjdthdhXtRafl_GoONtkhahta]RhAJOYGEpl]oYd[H[hU_ZktZd`tthtePctdmtbelVR`btVtZN^h_tnW]rln]`potEAWttrrtktt@teXSttkdSE_thRANkteataD`dX7Jctt^SKptd]M?Wo`M8Het_[o[>[_NteWQttkdPE^thQ@MkteataE`bW6Ictttm]teYRttkdTD^thSANkteataEaeX6Kctttt_RLptd]N>XoaM;Het_[o[=Z_Q1D]tttgWt_SLptd]N?XobM;Het_[o[=Z_Q0D]tttgW6ot_SLptd]N?ZpcM;Get_[o]>[^Q0E]ttthW8odNt_SMptd]N>YpbM;Het_[o[?Z_Q0E]ttthW7pteYRttkdTD_thSANkteataD`eW6Kctttn^=tjTtdWRttkdSD]tfRANkteataC_eW7Jctttk]:tjSteYRttkdTD^thSANkteataE`eW7Kctttn]<tjTth]VttohTIctmVERotieteIdh]9Mgtttra@tteYSttkdTE_thSANkteataDaeW6Kctttn^=tkT+KtZMGjt^XD:Sk]F5D_tYUgW9VXL*?WttsbR.j]Itqkqd]_t[e__tthZpmfc]^[]]ef[c]gb^tt^taltttttttsttejttt`b]aYdeddlgWptmahhgkfttlpthrsn^dachae_b]_ORZtbfqht_tla_]httho`gj]hlttktthpjtnafpttptgpplDMXbpI^dj^';
const names=Object.keys(sounds),levelOf={};
names.forEach((n,i)=>{const c=LEVELS.charCodeAt(i);levelOf[n]=Number.isNaN(c)?1:Math.pow(10,(c-80)/40)});

// ===== PUBLIC API =====
// Sounds heard many times a minute: each play is a slightly different strike, and quick repeats land lighter.
const FREQUENT=new Set(['click','press','release','hover','typing','select','toggle-on','toggle-off','check','uncheck','backspace','enter','tab','scroll','tick','key']);
const EMPHASIS={subtle:0,normal:1,strong:2},lastPlay={},playing={};
// Going forward leans the pitch up a little, going back leans it down: heard, never melodic.
const DIRECTION={forward:1.05,back:.95};
// What touched the control: a fingertip lands softer than a mouse, a pen is crisper, a key a little quieter.
const INPUT={mouse:[1,1],touch:[.8,.85],pen:[1,1.15],keyboard:[.9,1]};
export function play(name,options){
  const o=options||{};
  if(!o.force&&typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const fn=sounds[name];if(!fn){console.warn(`[sonic-flow] Unknown sound: "${name}"`);return}
  initAudio();if(ctx.state==='suspended'&&ctx.resume)ctx.resume();
  const t=ctx.currentTime,since=t-(name in lastPlay?lastPlay[name]:-1),often=FREQUENT.has(name);lastPlay[name]=t;
  // Playing a sound again lets the last one go in a few milliseconds, so repeats never smear.
  const prev=playing[name];if(prev){prev.gain.cancelScheduledValues(t);prev.gain.setTargetAtTime(0,t,.012)}
  const [touch,crisp]=INPUT[o.input]||INPUT.mouse;
  const v=ctx.createGain();v.gain.value=levelOf[name]*touch*(often&&since<.22?.7+.3*Math.max(0,(since-.07)/.15):1);v.connect(bus);playing[name]=v;
  const pv=globalVol,pd=masterGain,ph=hard,pl=lean;
  if(typeof o.volume==='number')globalVol=Math.max(0,Math.min(1,o.volume));
  masterGain=v;hard=(often?1+(Math.random()*2-1)*.15:1)*crisp;lean=DIRECTION[o.direction]||1;
  try{fn(o.emphasis in EMPHASIS?EMPHASIS[o.emphasis]:1)}finally{globalVol=pv;masterGain=pd;hard=ph;lean=pl}
}
export function setVolume(v){globalVol=Math.max(0,Math.min(1,v))}
export function setPitch(s){globalPitch=s}
export function getSounds(){return names.slice()}
export function getOutput(){initAudio();return out}

// One listener per event on the whole page, so elements added later work and a second bind() adds nothing.
// Pointer events fire once per tap; touch plus mouse listeners fired twice, because phones copy taps into mouse events.
let bound=false;const toggles=new WeakMap();
export function bind(opts){
  if(opts&&typeof opts.volume==='number')setVolume(opts.volume);
  if(bound||typeof document==='undefined')return;
  bound=true;
  // Each play knows what touched the control: mouse, touch, pen, or a key (a click with no pointer).
  const input=e=>e.pointerType||((e.type==='click'&&e.detail===0)||/^focus/.test(e.type||'')?'keyboard':'mouse');
  const on=(type,attr,pick)=>document.addEventListener(type,e=>{const el=e.target instanceof Element&&e.target.closest(`[${attr}]`),name=el&&pick(el,e);if(name)play(name,{input:input(e)})},true);
  on('pointerover','data-sf-hover',(el,e)=>e.pointerType==='mouse'&&!el.contains(e.relatedTarget)&&(el.getAttribute('data-sf-hover')||'hover'));
  on('pointerdown','data-sf-press',el=>el.getAttribute('data-sf-press')||'press');
  on('pointerup','data-sf-release',el=>el.getAttribute('data-sf-release')||'release');
  // The next state comes from the element itself, so switches that start on play the right sound.
  on('click','data-sf-toggle',el=>{const aria=el.getAttribute('aria-checked')||el.getAttribute('aria-pressed'),st=el.type==='checkbox'?el.checked:aria?aria!=='true':!toggles.get(el);toggles.set(el,st);return st?'toggle-on':'toggle-off'});
  on('focusin','data-sf-focus',(el,e)=>e.target===el&&'focus');
  on('focusout','data-sf-blur',(el,e)=>e.target===el&&'blur');
  on('click','data-sf',el=>el.getAttribute('data-sf'));
}

if(typeof window!=='undefined')window.SonicFlow={play,bind,setVolume,setPitch,getSounds,getOutput};
export default {play,bind,setVolume,setPitch,getSounds,getOutput};
