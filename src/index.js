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
 *  - Beyond the 26 core sounds, each sound is designed from its name: the first
 *    word sets pitch, direction, mood and material, the middle word the weight,
 *    and the last word how it is played.
 */

let ctx,bus,out,roomIn,noiseBuf,masterGain,globalVol=.7,globalPitch=0,hard=1,lean=1;
// Notes a sound schedules for later keep the volume, output, strike and direction of the play() that scheduled them.
const setTimeout=(fn,ms)=>{const v=globalVol,d=masterGain,h=hard,l=lean;return window.setTimeout(()=>{const pv=globalVol,pd=masterGain,ph=hard,pl=lean;globalVol=v;masterGain=d;hard=h;lean=l;try{fn()}finally{globalVol=pv;masterGain=pd;hard=ph;lean=pl}},ms)};

const FLAT=-3;      // lowpass Q in dB that leaves the corner flat, with no resonant bump
const LN1000=6.908; // a ring time is the time to fall 60 dB

// Returns false where there is no Web Audio (a server render, a very old browser): play() then does nothing.
function initAudio(){
  if(ctx)return true;
  const AC=typeof window!=='undefined'&&(window.AudioContext||window.webkitAudioContext);
  if(!AC)return false;
  try{ctx=new AC()}catch(e){return false}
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
  return true;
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
  // ===== THE CORE SET: struck by hand, and the ones you picked =====
  success: e => {
    const v = voice(.17, .7);
    tick(v, 1300, { ring: .004, level: .35, type: 'lowpass', q: .5 });
    [523.25, 659.25, 783.99].forEach((f, i) =>
      strike(v, f, { at: i * .055, ring: .45 - i * .03, level: [.42, .38, .36][i], material: 'felt' }));
    if (e >= 1) strike(v, 1046.5, { at: .11, ring: .3, level: .1, material: 'felt' });
    if (e === 2) strike(v, 261.63, { ring: .55, level: .3, material: 'felt' });
  },
  error: e => {
    const v = voice(.147, .3);
    tick(v, 800, { ring: .005, level: .4, type: 'lowpass', q: .5 });
    strike(v, 220, { ring: .2, level: .5, material: 'felt' });
    if (e >= 1) strike(v, 523.25, { ring: .15, level: .3, material: 'felt' });
    thock(v, 110, { ring: .07, level: .35 });
    if (e === 2) thock(v, 70, { ring: .1, level: .4 });
  },
  warning: e => {
    const v = voice(.12, .35);
    [0, .15].forEach((at, i) => {
      tick(v, 1200, { at, ring: .004, level: .3, type: 'lowpass', q: .5 });
      strike(v, 440, { at, ring: .22, level: i ? .4 : .48, material: 'felt' });
    });
    if (e >= 1) strike(v, 659.25, { ring: .18, level: .16, material: 'felt' });
    if (e === 2) strike(v, 220, { ring: .3, level: .28, material: 'felt' });
  },
  complete: e => {
    const v = voice(.2, .7);
    tick(v, 1500, { ring: .003, level: .2, type: 'lowpass' });
    const notes = e >= 1 ? [392, 523.25, 659.25, 783.99, 1046.5] : [392, 523.25, 659.25];
    notes.forEach((f, i, a) => strike(v, f, { at: i * .045, ring: .5 - i * .04, level: .42 - i * .05,
      material: 'glass', shimmer: i === a.length - 1 ? 2 : 0 }));
    if (e === 2) strike(v, 196, { ring: .6, level: .28, material: 'felt' });
  },
  undo: e => {
    const v = voice(.3, .25);
    const notes = e >= 1 ? [587.33, 493.88, 392] : [587.33, 392];
    notes.forEach((f, i) => strike(v, f, { at: i * .075, ring: .15 + i * .03, level: .42 - i * .03, material: 'felt', atk: .004 }));
    if (e === 2) strike(v, 196, { at: .15, ring: .25, level: .25, material: 'felt' });
  },
  hover: e => {
    const v = voice(jit(.13, .08), e >= 1 ? .12 : 0);
    blip(v, jit(800, .01), { to: 1200, glide: .02, ring: .05, level: 1, wave: 'triangle', hp: 600, atk: .005 });
    if (e === 2) blip(v, 600, { ring: .06, level: .4, atk: .005 });
  },
  click: e => {
    const v = voice(jit(.2, .1), .12), p = jit(1, .015);
    if (e >= 1) tick(v, 3400 * p, { ring: .005, level: .55, q: 1.4 });
    tick(v, 1500 * p, { ring: .012, level: .5, q: 3 });
    thock(v, 240 * p, { ring: .045, level: .5 });
    if (e === 2) thock(v, 120 * p, { ring: .07, level: .45 });
  },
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
  release: e => {
    const v = voice(jit(.16, .1), .1), p = jit(1, .015);
    tick(v, 3300 * p, { ring: .003, level: .25, q: 1.8 });
    strike(v, 392 * p, { ring: .06, level: .55, material: 'wood', atk: .002 });
    if (e === 2) thock(v, 196 * p, { ring: .04, level: .35 });
  },
  notification: e => {
    const v = voice(.15, .8);
    strike(v, 1174.66, { ring: .7, level: .4, material: 'bell', atk: .003 });
    if (e >= 1) strike(v, 1567.98, { at: .085, ring: .8, level: .3, material: 'bell', atk: .003 });
    if (e === 2) strike(v, 587.33, { ring: .9, level: .25, material: 'bell', atk: .003 });
  },
  alert: e => {
    const v = voice(.18, .6);
    tick(v, 2500, { ring: .003, level: .25, type: 'lowpass', q: .5 });
    strike(v, 987.77, { ring: .65, level: .4, material: 'glass', shimmer: 2 });
    if (e >= 1) strike(v, 1479.98, { ring: .55, level: .28, material: 'glass' });
    if (e === 2) strike(v, 493.88, { ring: .7, level: .25, material: 'glass' });
  },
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
  delete: e => {
    const v = voice(.3, .25);
    air(v, 1400, 380, { dur: .14, swell: .02, level: .45 });
    strike(v, 246.94, { at: .025, ring: .18, level: .45, material: 'felt' });
    if (e >= 1) thock(v, 130, { at: .025, ring: .06, level: .35 });
    if (e === 2) thock(v, 80, { at: .025, ring: .1, level: .45 });
  },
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
  typing: e => {
    const v = voice(jit(.14, .15), .05), f = [800, 1000, 1200, 900, 1100][Math.floor(Math.random() * 5)];
    blip(v, f, { ring: .035, level: 1, atk: .002 });
    if (e >= 1) tick(v, 3000, { ring: .003, level: .35, q: 1 });
    if (e === 2) thock(v, 260, { ring: .03, level: .5 });
  },
  copy: e => {
    const v = voice(.14, .4);
    tick(v, 1500, { ring: .003, level: .3, type: 'lowpass', q: .5 });
    strike(v, 783.99, { ring: .22, level: .4, material: 'felt' });
    if (e >= 1) strike(v, 1174.66, { ring: .18, level: .22, material: 'felt' });
    if (e === 2) strike(v, 392, { ring: .3, level: .25, material: 'felt' });
  },
  'page-in': e => {
    const v = voice(.3, .3);
    strike(v, 440, { ring: .16, level: .42, material: 'felt', atk: .005 });
    strike(v, 659.25, { at: .06, ring: .2, level: .4, material: 'felt', atk: .005 });
    if (e >= 1) air(v, 700, 1400, { dur: .12, swell: .04, level: .06 });
    if (e === 2) strike(v, 220, { ring: .22, level: .25, material: 'felt' });
  },
  'page-out': e => {
    const v = voice(.3, .3);
    strike(v, 659.25, { ring: .16, level: .38, material: 'felt', atk: .005 });
    strike(v, 440, { at: .06, ring: .2, level: .42, material: 'felt', atk: .005 });
    if (e >= 1) air(v, 1400, 700, { dur: .12, swell: .04, level: .06 });
    if (e === 2) strike(v, 220, { at: .06, ring: .22, level: .25, material: 'felt' });
  },
  'modal-open': e => {
    const v = voice(.3, .45);
    strike(v, 392, { ring: .32, level: .45, material: 'glass', atk: .008 });
    strike(v, 587.33, { at: .075, ring: .4, level: .4, material: 'glass', atk: .008, shimmer: e >= 1 ? 1.5 : 0 });
    if (e === 2) strike(v, 196, { ring: .45, level: .3, material: 'felt', atk: .008 });
  },
  'modal-close': e => {
    const v = voice(.3, .35);
    strike(v, 587.33, { ring: .2, level: .4, material: 'felt', atk: .005 });
    strike(v, 392, { at: .06, ring: .26, level: .45, material: 'felt', atk: .005 });
    if (e >= 1) thock(v, 196, { at: .06, ring: .04, level: .2 });
    if (e === 2) strike(v, 196, { at: .06, ring: .3, level: .3, material: 'felt' });
  },
  select: e => {
    const v = voice(jit(.13, .08), .15);
    if (e >= 1) tick(v, 2700, { ring: .006, level: .45, q: 2 });
    strike(v, 1046.5, { ring: .09, level: .55, material: 'wood' });
    thock(v, 420, { ring: .03, level: .35 });
    if (e === 2) thock(v, 210, { ring: .05, level: .35 });
  },
  check: e => {
    const v = voice(.16, .15);
    tick(v, 2600, { ring: .006, level: .5, q: 2 });
    strike(v, 1318.51, { ring: .09, level: .45, material: 'wood' });
    if (e >= 1) thock(v, 330, { ring: .03, level: .4 });
    if (e === 2) strike(v, 659.25, { ring: .12, level: .35, material: 'wood' });
  },
  uncheck: e => {
    const v = voice(.15, .15);
    if (e >= 1) tick(v, 2200, { ring: .004, level: .3, q: 2 });
    strike(v, 783.99, { ring: .07, level: .4, material: 'wood' });
    strike(v, 587.33, { at: .04, ring: .09, level: .45, material: 'wood' });
    if (e === 2) thock(v, 147, { at: .04, ring: .05, level: .35 });
  },
};

// ===== THE DESIGNED SET =====
// Every sound outside the core set is built from its name. The subject word decides pitch, direction,
// mood and material; the texture word decides how it is played. Iconic sounds have recipes of their own.
MATERIALS.metal=[[1,1],[1.47,.42],[2.09,.26],[3.56,.1]]; // small metal plate: inharmonic, bright, short
const st=(f,n)=>f*Math.pow(2,n/12);
const hashOf=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
// A pitched line: glides through points, with optional vibrato, tremolo, and a softened buzzy wave.
function line(v,f,{at=0,pts=[],ring=.2,level=1,wave='sine',atk=.005,vib=0,rate=5.5,trem=0,trate=24,lp,bp}={}){
  const t=now()+at,o=ctx.createOscillator(),g=env(t,atk,ring,level),end=t+atk+ring*1.15+.04;
  o.type=wave;o.frequency.setValueAtTime(fs(f),t);let tt=t;for(const[ff,dt]of pts){tt+=dt;o.frequency.exponentialRampToValueAtTime(fs(ff),tt)}
  let src=o;
  if(wave!=='sine'||lp||bp){const fl=ctx.createBiquadFilter();fl.type=bp?'bandpass':'lowpass';fl.Q.value=bp?2:FLAT;fl.frequency.value=Math.min(4200,bp||lp||f*3+500);o.connect(fl);src=fl}
  if(vib){const l=ctx.createOscillator(),lg=ctx.createGain();l.frequency.value=rate;lg.gain.value=fs(f)*vib;l.connect(lg);lg.connect(o.frequency);l.start(t);l.stop(end)}
  if(trem){const a=ctx.createGain(),l=ctx.createOscillator(),lg=ctx.createGain();a.gain.value=1-trem/2;l.frequency.value=trate;lg.gain.value=trem/2;l.connect(lg);lg.connect(a.gain);src.connect(a);src=a;l.start(t);l.stop(end)}
  src.connect(g);g.connect(v);o.start(t);o.stop(end)}
// A swelling note that grows, then lets go: a bowed string, a breath, a drone.
function grow(v,f,{at=0,dur=.5,level=1,wave='sine',vib=0,rate=5,lp,pts=[]}={}){
  const t=now()+at,o=ctx.createOscillator(),g=ctx.createGain(),rise=dur*.4,end=t+dur*2.2+.05;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+rise);g.gain.setTargetAtTime(0,t+rise,dur*.6/4);
  o.type=wave;o.frequency.setValueAtTime(fs(f),t);let tt=t;for(const[ff,dt]of pts){tt+=dt;o.frequency.exponentialRampToValueAtTime(fs(ff),tt)}
  let src=o;if(wave!=='sine'||lp){const fl=ctx.createBiquadFilter();fl.type='lowpass';fl.Q.value=FLAT;fl.frequency.value=Math.min(4200,lp||f*3);o.connect(fl);src=fl}
  if(vib){const l=ctx.createOscillator(),lg=ctx.createGain();l.frequency.value=rate;lg.gain.value=fs(f)*vib;l.connect(lg);lg.connect(o.frequency);l.start(t);l.stop(end)}
  src.connect(g);g.connect(v);o.start(t);o.stop(end)}
// A plucked string: bright at the pick, darkening as it rings.
function string(v,f,{at=0,ring=.4,level=1,bright=7,bend=0}={}){
  const t=now()+at,o=ctx.createOscillator(),lp=ctx.createBiquadFilter(),g=env(t,.002,ring,level),end=t+ring*1.15+.04;
  o.type='sawtooth';o.frequency.setValueAtTime(fs(bend?st(f,bend):f),t);if(bend)o.frequency.exponentialRampToValueAtTime(fs(f),t+.06);
  lp.type='lowpass';lp.Q.value=FLAT;lp.frequency.setValueAtTime(Math.min(4200,f*bright),t);lp.frequency.setTargetAtTime(Math.min(4200,f*1.3),t+.003,ring/6);
  o.connect(lp);lp.connect(g);g.connect(v);o.start(t);o.stop(end)}
// Sparse grains of noise: embers, static, a needle in a groove.
function grains(v,{at=0,dur=.3,n=9,lo=1500,hi=4000,level=1,q=2}={}){for(let i=0;i<n;i++)tick(v,lo+(hi-lo)*Math.random(),{at:at+dur*Math.pow(Math.random(),1.2),ring:.002+Math.random()*.005,level:level*(.35+.65*Math.random()),q})}

// How each texture word is played. P: f pitch, d direction (1 up, -1 down, 2 arc, -2 dip), m mood (1 good, -1 bad, 2 urgent),
// mat material, L length, w weight (0 soft, 1 normal, 2 hard), c chip (electronic voice), at start time.
const up=P=>P.d===-1||P.d===-2?-1:1;
const TEX={
  tone:(v,P)=>strike(v,P.f,{at:P.at,ring:.35*P.L,material:P.mat,atk:.006}),
  ping:(v,P)=>strike(v,Math.min(3000,P.f*2),{at:P.at,ring:.3*P.L,material:'glass',atk:.002}),
  chime:(v,P)=>{const n=up(P)>0?[0,4,7]:[7,4,0];n.forEach((s,i)=>strike(v,st(P.f,s+(P.m<0?-1*(s===4):0)),{at:P.at+i*.085,ring:.55*P.L,level:1-i*.12,material:'bell'}))},
  bloop:(v,P)=>line(v,P.f*.7,{at:P.at,pts:[[P.f*(up(P)>0?1.3:.5),.07]],ring:.11*P.L,atk:.004}),
  tick:(v,P)=>{tick(v,Math.max(1600,Math.min(4000,P.f*3)),{at:P.at,ring:.004,level:.8,q:1.6,atk:.002});strike(v,Math.min(3200,P.f*2),{at:P.at,ring:.03,level:.25,material:'wood',atk:.001})},
  tap:(v,P)=>{tick(v,1100,{at:P.at,ring:.006,level:.5,type:'lowpass'});strike(v,P.f,{at:P.at,ring:.07*P.L,level:.8,material:'felt',atk:.002})},
  pulse:(v,P)=>[0,1,2].forEach(i=>line(v,st(P.f,i*2*up(P)*(P.d?1:0)),{at:P.at+i*.12,ring:.09*P.L,level:1-i*.2,atk:.03,wave:P.c?'triangle':'sine'})),
  drone:(v,P)=>{grow(v,P.f/2,{at:P.at,dur:.55*P.L,level:.8,pts:P.d?[[st(P.f/2,up(P)),.6*P.L]]:[]});grow(v,P.f/2*1.006,{at:P.at,dur:.55*P.L,level:.5});grow(v,P.f*.75,{at:P.at+.05,dur:.45*P.L,level:.2})},
  sweep:(v,P)=>{const a=Math.max(300,P.f*.6),b=Math.min(4200,P.f*4);air(v,up(P)>0?a:b,up(P)>0?b:a,{at:P.at,dur:.26*P.L,swell:.08*P.L,level:1,q:1.6})},
  swell:(v,P)=>{grow(v,P.f,{at:P.at,dur:.4*P.L,level:.8,pts:P.d?[[st(P.f,2*up(P)),.4*P.L]]:[]});air(v,P.f,P.f*2,{at:P.at,dur:.35*P.L,swell:.2*P.L,level:.3,q:.8})},
  fade:(v,P)=>{strike(v,P.f,{at:P.at,ring:.9*P.L,material:P.mat,atk:.012});line(v,P.f*2,{at:P.at,pts:[[st(P.f*2,up(P)*-1),.6*P.L]],ring:.6*P.L,level:.12,atk:.02})},
  rise:(v,P)=>{const k=up(P);grow(v,P.f,{at:P.at,dur:.25*P.L,level:.9,pts:[[st(P.f,7*k),.22*P.L]],wave:P.c?'triangle':'sine'});air(v,P.f,st(P.f,12*k),{at:P.at,dur:.25*P.L,swell:.15*P.L,level:.25})},
  drop:(v,P)=>{const k=P.d===1||P.d===2?1:-1;line(v,st(P.f,-12*k),{at:P.at,pts:[[P.f,.1*P.L]],ring:.18*P.L,atk:.003,wave:P.c?'triangle':'sine'});thock(v,P.f/2,{at:P.at+.08*P.L,ring:.05,level:.4})},
  hit:(v,P)=>{tick(v,2200,{at:P.at,ring:.004,level:.6,q:1.2});strike(v,P.f,{at:P.at,ring:.22*P.L,material:P.mat});thock(v,P.f/2,{at:P.at,ring:.06,level:.6})},
  knock:(v,P)=>[0,1].forEach(i=>{thock(v,st(P.f/2,i?2*up(P)*(P.d?1:0):0),{at:P.at+i*.1,ring:.05,level:1-i*.15});strike(v,P.f,{at:P.at+i*.1,ring:.04,level:.35,material:'wood',atk:.001})}),
  ring:(v,P)=>strike(v,P.f,{at:P.at,ring:.75*P.L,material:'bell',atk:.003,shimmer:1.5}),
  hum:(v,P)=>{line(v,P.f/2,{at:P.at,pts:P.d?[[st(P.f/2,2*up(P)),.4*P.L]]:[],ring:.5*P.L,atk:.06,vib:.004,rate:4.5});line(v,P.f,{at:P.at,ring:.4*P.L,atk:.06,level:.3,wave:'triangle'})},
  buzz:(v,P)=>line(v,P.f/2,{at:P.at,ring:.28*P.L,atk:.008,wave:'sawtooth',lp:P.f*1.6,trem:.8,trate:30}),
  whir:(v,P)=>{line(v,P.f,{at:P.at,pts:[[st(P.f,5*up(P)),.3*P.L]],ring:.35*P.L,atk:.04,wave:'triangle',vib:.012,rate:16});air(v,800,1800,{at:P.at,dur:.3*P.L,swell:.12,level:.25,q:2})},
  fizz:(v,P)=>{air(v,2400,3400,{at:P.at,dur:.22*P.L,swell:.02,level:.5,q:1.2});grains(v,{at:P.at,dur:.2*P.L,n:12,lo:2000,hi:3300,level:.5})},
  snap:(v,P)=>{tick(v,3000,{at:P.at,ring:.003,level:1,q:.9});tick(v,1300,{at:P.at,ring:.012,level:.5,q:2});strike(v,Math.min(3000,P.f*2),{at:P.at+.002,ring:.04,level:.3,material:'wood',atk:.001})},
  crackle:(v,P)=>{grains(v,{at:P.at,dur:.35*P.L,n:14,lo:900,hi:3600,level:.8});strike(v,P.f,{at:P.at,ring:.2*P.L,level:.2,material:P.mat,atk:.01})},
  pop:(v,P)=>{line(v,P.f*1.8,{at:P.at,pts:[[P.f*.9,.025]],ring:.06*P.L,atk:.002});tick(v,1800,{at:P.at,ring:.003,level:.4,type:'lowpass'})},
  click:(v,P)=>{tick(v,2600,{at:P.at,ring:.004,level:.7,q:1.8});thock(v,P.f/2,{at:P.at,ring:.03,level:.5})},
  beep:(v,P)=>line(v,P.f,{at:P.at,ring:.1*P.L,atk:.004,wave:'square',lp:P.f*2.2}),
  boop:(v,P)=>line(v,P.f*.75,{at:P.at,pts:[[P.f*.68,.08]],ring:.14*P.L,atk:.006,wave:'triangle'}),
  blip:(v,P)=>line(v,P.f*1.5,{at:P.at,pts:[[P.f*1.5*(up(P)>0?1.12:.9),.02]],ring:.045*P.L,atk:.003,wave:'triangle'}),
  bleep:(v,P)=>[0,1].forEach(i=>line(v,i?st(P.f,P.m<0?-3:5*up(P)):P.f,{at:P.at+i*.07,ring:.06*P.L,atk:.003,wave:'square',lp:P.f*2})),
  warble:(v,P)=>line(v,P.f,{at:P.at,ring:.38*P.L,atk:.02,wave:'triangle',vib:.03,rate:9}),
  trill:(v,P)=>{for(let i=0;i<6;i++)strike(v,i%2?st(P.f,P.m<0?1:2):P.f,{at:P.at+i*.045,ring:.08,level:1-i*.08,material:P.mat==='bell'?'glass':P.mat,atk:.002})},
  roll:(v,P)=>{let t=0;for(let i=0;i<8;i++){strike(v,st(P.f,i*.25*up(P)*(P.d?1:0)),{at:P.at+t,ring:.06,level:.4+i*.06,material:'felt',atk:.002});t+=.06-i*.005}},
  rush:(v,P)=>air(v,up(P)>0?400:3200,up(P)>0?3200:400,{at:P.at,dur:.38*P.L,swell:.18*P.L,level:1,q:.6,type:'lowpass'}),
  whoosh:(v,P)=>{air(v,300,2600,{at:P.at,dur:.16*P.L,swell:.1*P.L,level:1,q:1});air(v,2600,500,{at:P.at+.13*P.L,dur:.2*P.L,swell:.03,level:.7,q:1})},
  swish:(v,P)=>air(v,up(P)>0?1800:3400,up(P)>0?3400:1800,{at:P.at,dur:.1*P.L,swell:.03,level:1,q:1.4}),
  swoosh:(v,P)=>air(v,up(P)>0?500:3200,up(P)>0?3200:500,{at:P.at,dur:.26*P.L,swell:.09*P.L,level:1,q:.9,type:'lowpass'}),
  thwip:(v,P)=>{line(v,P.f*.5,{at:P.at,pts:[[Math.min(3000,P.f*2),.05]],ring:.06*P.L,atk:.003});air(v,2000,4000,{at:P.at,dur:.06,swell:.015,level:.4,q:1.5})},
  zip:(v,P)=>{for(let i=0;i<10;i++)tick(v,Math.min(4000,1200+i*230*up(P)+(up(P)<0?2300:0)),{at:P.at+i*.012*P.L,ring:.003,level:.5+i*.04,q:3,atk:.002})},
  zap:(v,P)=>line(v,Math.min(3000,P.f*3),{at:P.at,pts:[[P.f*.5,.14*P.L]],ring:.16*P.L,atk:.003,wave:'sawtooth',lp:2600}),
  pow:(v,P)=>{air(v,2400,250,{at:P.at,dur:.16*P.L,swell:.004,level:1,q:.7,type:'lowpass'});thock(v,Math.max(90,P.f/3),{at:P.at,ring:.12,level:.9,drop:1.8});tick(v,2000,{at:P.at,ring:.004,level:.5})},
  thump:(v,P)=>{thock(v,Math.max(90,Math.min(170,P.f/3)),{at:P.at,ring:.1*P.L,level:1,drop:1.6});air(v,500,200,{at:P.at,dur:.08,swell:.004,level:.3,q:.7,type:'lowpass'})},
  thud:(v,P)=>{thock(v,Math.max(80,Math.min(140,P.f/4)),{at:P.at,ring:.13*P.L,level:1,drop:1.2,fall:.04});air(v,320,140,{at:P.at,dur:.1,swell:.006,level:.45,q:.7,type:'lowpass'})},
  clack:(v,P)=>[0,1].forEach(i=>{tick(v,i?1700:2300,{at:P.at+i*.03,ring:.005,level:.7,q:2.2});strike(v,st(P.f*1.5,i?-3:0),{at:P.at+i*.03,ring:.05,level:.5,material:'wood',atk:.001})}),
  clink:(v,P)=>{const f=Math.min(3200,P.f*2.5);strike(v,f,{at:P.at,ring:.2*P.L,material:'glass',atk:.001});strike(v,f*1.06,{at:P.at+.012,ring:.16*P.L,level:.6,material:'glass',atk:.001})},
  ding:(v,P)=>strike(v,Math.min(2600,P.f*1.5),{at:P.at,ring:.6*P.L,material:'bell',atk:.002}),
  dong:(v,P)=>strike(v,Math.max(160,P.f*.5),{at:P.at,ring:.9*P.L,material:'bell',atk:.004}),
  tink:(v,P)=>strike(v,Math.min(3400,P.f*3),{at:P.at,ring:.12*P.L,material:'metal',atk:.001}),
  tock:(v,P)=>{thock(v,P.f*.4,{at:P.at,ring:.04,level:.7,drop:1.2});strike(v,P.f*.75,{at:P.at,ring:.06,level:.6,material:'wood',atk:.001})},
  twang:(v,P)=>string(v,P.f*.75,{at:P.at,ring:.45*P.L,bend:up(P)>0?-3:3,bright:9}),
  pluck:(v,P)=>string(v,P.f,{at:P.at,ring:.35*P.L}),
  strum:(v,P)=>{const n=P.m<0?[0,3,7,12]:[0,4,7,12];(up(P)>0?n:n.slice().reverse()).forEach((s,i)=>string(v,st(P.f/2,s),{at:P.at+i*.028,ring:.5*P.L,level:1-i*.1,bright:5}))},
  bow:(v,P)=>grow(v,P.f/2,{at:P.at,dur:.55*P.L,level:1,wave:'sawtooth',lp:P.f*1.4,vib:.006,rate:5.2,pts:P.d?[[st(P.f/2,up(P)),.5*P.L]]:[]}),
  slide:(v,P)=>line(v,P.f,{at:P.at,pts:[[st(P.f,7*up(P)),.2*P.L]],ring:.3*P.L,atk:.02,wave:'triangle'}),
};
// Textures that carry a note, so a good, bad or urgent mood can answer them with a second one.
const TONAL=new Set('tone ping tap ring ding tink clink hit beep boop blip bloop pop pluck twang tock fade knock'.split(' '));
// Sounds with a signature of their own: the texture word sets the voice and the length.
const SIG={
  meow:(v,P)=>line(v,P.f,{at:P.at,pts:[[P.f*1.35,.1*P.L],[P.f*.8,.22*P.L]],ring:.32*P.L,atk:.03,wave:'triangle',lp:1800,vib:.01}),
  moo:(v,P)=>grow(v,175,{at:P.at,dur:.4*P.L,level:1,wave:'sawtooth',lp:650,vib:.008,pts:[[190,.15*P.L],[160,.35*P.L]]}),
  baa:(v,P)=>line(v,460,{at:P.at,pts:[[430,.3*P.L]],ring:.35*P.L,atk:.02,wave:'triangle',lp:1500,vib:.045,rate:7.5}),
  bark:(v,P)=>{air(v,1200,600,{at:P.at,dur:.07,swell:.004,level:.6,q:2});line(v,520,{at:P.at,pts:[[330,.07]],ring:.08*P.L,atk:.003,wave:'sawtooth',lp:1400})},
  quack:(v,P)=>line(v,620,{at:P.at,pts:[[470,.1*P.L]],ring:.11*P.L,atk:.004,wave:'sawtooth',bp:1300}),
  oink:(v,P)=>[0,1].forEach(i=>line(v,280,{at:P.at+i*.13,pts:[[230,.06]],ring:.07*P.L,atk:.004,wave:'sawtooth',bp:900,trem:.5,trate:45})),
  croak:(v,P)=>line(v,150,{at:P.at,pts:[[130,.2*P.L]],ring:.24*P.L,atk:.01,wave:'sawtooth',lp:700,trem:1,trate:32}),
  hoot:(v,P)=>[0,1].forEach(i=>{grow(v,i?370:392,{at:P.at+i*.26*P.L,dur:.14*P.L,level:1-i*.2});air(v,500,400,{at:P.at+i*.26*P.L,dur:.15*P.L,swell:.05,level:.2,q:1.5})}),
  howl:(v,P)=>grow(v,330,{at:P.at,dur:.55*P.L,level:1,wave:'triangle',lp:1600,vib:.02,rate:5,pts:[[620,.3*P.L],[400,.4*P.L]]}),
  tweet:(v,P)=>[0,1,2].forEach(i=>line(v,2300,{at:P.at+i*.07,pts:[[3200,.04]],ring:.04,atk:.003,level:1-i*.15})),
  chirp:(v,P)=>line(v,1900,{at:P.at,pts:[[3000,.05*P.L]],ring:.06*P.L,atk:.003}),
  buzz:(v,P)=>line(v,220,{at:P.at,pts:[[240,.2*P.L],[215,.2*P.L]],ring:.4*P.L,atk:.03,wave:'sawtooth',lp:1200,trem:.6,trate:42}),
  buzzer:(v,P)=>line(v,150,{at:P.at,ring:.3*P.L,atk:.006,wave:'square',lp:900,trem:.9,trate:50}),
  hum:(v,P)=>{line(v,120,{at:P.at,ring:.6*P.L,atk:.08,vib:.003});line(v,240,{at:P.at,ring:.5*P.L,atk:.08,level:.4,wave:'triangle'})},
  whine:(v,P)=>grow(v,900,{at:P.at,dur:.35*P.L,level:.8,wave:'triangle',vib:.008,rate:7,pts:[[1050,.35*P.L]]}),
  siren:(v,P)=>grow(v,600,{at:P.at,dur:.6*P.L,level:1,wave:'triangle',lp:2000,pts:[[950,.3*P.L],[600,.3*P.L],[950,.3*P.L]]}),
  horn:(v,P)=>[0,1].forEach(i=>line(v,i?311:233,{at:P.at+i*.16*P.L,ring:.22*P.L,atk:.02,wave:'sawtooth',lp:1100})),
  alarm:(v,P)=>{for(let i=0;i<4;i++)line(v,i%2?1175:1397,{at:P.at+i*.1,ring:.08,atk:.003,wave:'square',lp:2600})},
  clock:(v,P)=>[0,1].forEach(i=>{thock(v,i?700:900,{at:P.at+i*.26*P.L,ring:.025,level:.6,drop:1.1});strike(v,i?1400:1800,{at:P.at+i*.26*P.L,ring:.03,level:.4,material:'wood',atk:.001})}),
  timer:(v,P)=>{for(let i=0;i<3;i++)strike(v,1760,{at:P.at+i*.13,ring:.03,level:.6,material:'metal',atk:.001});strike(v,1318.51,{at:P.at+.42,ring:.5*P.L,material:'bell'})},
  heart:(v,P)=>[0,.15].forEach((d,i)=>thock(v,i?95:110,{at:P.at+d,ring:.09,level:1-i*.25,drop:1.3,fall:.03})),
  bell:(v,P)=>strike(v,P.f,{at:P.at,ring:.85*P.L,material:'bell',shimmer:1.5}),
  thunder:(v,P)=>{air(v,320,70,{at:P.at,dur:1.1*P.L,swell:.12,level:1,q:.6,type:'lowpass'});thock(v,90,{at:P.at+.03,ring:.25,level:.6,drop:1.2,fall:.06})},
  lightning:(v,P)=>{tick(v,3600,{at:P.at,ring:.004,level:1,q:.8});grains(v,{at:P.at,dur:.18*P.L,n:16,lo:1500,hi:4000,level:.8});air(v,300,90,{at:P.at+.08,dur:.6*P.L,swell:.05,level:.5,q:.6,type:'lowpass'})},
  rain:(v,P)=>{for(let i=0;i<10;i++){const f=900+Math.random()*1300;line(v,f,{at:P.at+Math.random()*.6*P.L,pts:[[f*1.5,.03]],ring:.03,atk:.002,level:.35+Math.random()*.4})}},
  storm:(v,P)=>{SIG.rain(v,P);air(v,260,90,{at:P.at,dur:.9*P.L,swell:.25,level:.7,q:.6,type:'lowpass'})},
  wind:(v,P)=>air(v,350,900,{at:P.at,dur:.9*P.L,swell:.4*P.L,level:1,q:3}),
  snow:(v,P)=>{for(let i=0;i<5;i++)strike(v,st(2093,[0,3,7,10,12][i]),{at:P.at+i*.11*P.L,ring:.25,level:.3,material:'glass',atk:.01});air(v,2000,3000,{at:P.at,dur:.6*P.L,swell:.3,level:.15,q:.8})},
  hail:(v,P)=>{for(let i=0;i<12;i++)strike(v,2000+Math.random()*1200,{at:P.at+Math.random()*.4*P.L,ring:.02,level:.4+Math.random()*.4,material:'glass',atk:.001})},
  fog:(v,P)=>{air(v,250,450,{at:P.at,dur:.8*P.L,swell:.45*P.L,level:.8,q:.6,type:'lowpass'});grow(v,P.f/2,{at:P.at,dur:.6*P.L,level:.25})},
  mist:(v,P)=>{air(v,1200,1800,{at:P.at,dur:.7*P.L,swell:.35*P.L,level:.6,q:.8});grow(v,P.f,{at:P.at,dur:.5*P.L,level:.2})},
  ocean:(v,P)=>{air(v,200,1300,{at:P.at,dur:.55*P.L,swell:.45*P.L,level:1,q:.5,type:'lowpass'});air(v,1300,250,{at:P.at+.5*P.L,dur:.7*P.L,swell:.05,level:.6,q:.5,type:'lowpass'})},
  fire:(v,P)=>{grains(v,{at:P.at,dur:.5*P.L,n:14,lo:900,hi:3000,level:.8});air(v,200,400,{at:P.at,dur:.5*P.L,swell:.2,level:.5,q:.6,type:'lowpass'})},
  ice:(v,P)=>{strike(v,2637,{at:P.at,ring:.3*P.L,material:'glass',shimmer:3});tick(v,3400,{at:P.at+.04,ring:.003,level:.5})},
  key:(v,P)=>[0,1,2].forEach(i=>strike(v,[2100,2450,1900][i],{at:P.at+i*.035,ring:.06,level:.5,material:'metal',atk:.001})),
  lock:(v,P)=>{tick(v,2400,{at:P.at,ring:.004,level:.6});thock(v,240,{at:P.at+.05,ring:.04,level:.8});strike(v,1300,{at:P.at+.05,ring:.06,level:.4,material:'metal',atk:.001})},
  coin:(v,P)=>[0,1].forEach(i=>strike(v,Math.min(3000,i?st(P.f,4):P.f),{at:P.at+i*.06,ring:.35*P.L,level:1-i*.1,material:'metal',atk:.001})),
  wave:(v,P)=>SIG.ocean(v,P),
};
// The subject words: what each is about. d direction, m mood, r register in Hz, mat material, sig signature.
const SUBJ={};
const about=(words,o)=>words.split(' ').forEach(w=>SUBJ[w]=Object.assign(SUBJ[w]||{},o));
about('accept approve arrive award boost boot bootstrap build climb collect discover earn expand feature gain go install invite join lift load online open play promote ready recover renew repair respawn restore resume rise spawn start subscribe takeoff trend up upload wake win next forward unwrap reveal generate synthesize capture import deliver buy profit receive dawn spring summer sun grab catch infer embed',{d:1});
about('archive block cancel close crash decline delete deny despawn destroy dive down drop fail fall fatal hibernate hide ignore inactive land lose loss mute offline pause purge quit quarantine return sink sleep stop uninstall unpin wipe flush prune crop trim compress dusk midnight winter release sell spend',{d:-1});
about('jump hop throw fly glide orbit float rock lean tilt flip twist rotate turn roll spin bounce bend stretch',{d:2});
about('squeeze pinch crouch sneak crawl',{d:-2});
about('accept approve award done ok pass check heart star trophy medal crown gem win earn gain profit deal donate ready go active online verify validate match recognize treasure save feature boost promote highlight reward like tip renew restore recover repair arrive deliver ship',{m:1});
about('error fail cross fatal critical crash loss lose deny decline block report reject delete destroy quit quarantine purge offline inactive ignore uninstall tax fee debug trace',{m:-1});
about('alert alarm warn siren buzzer critical fatal remind timer schedule event news call',{m:2});
about('tweet chirp star gem ice bolt key clip pin coin medal sparkle snow hail lightning tip fee tax crown spark sun moon trophy token tokenize hash',{r:1400});
about('thunder storm ocean desert forest moo horn build destroy crash bottom down sink land quit hibernate sleep midnight void space dive fall deploy heavy thud',{r:220});
about('ice gem star snow mirror clean verify validate translate predict infer classify embed cluster quantize distill',{mat:'glass'});
about('lock key shield protect clip pin bolt build craft repair compress encrypt decrypt hash coin tax fee spend earn refund deal trade bid offer sell buy profit loss medal trophy award gain exchange',{mat:'metal'});
about('alert alarm bell clock remind event schedule timer crown win notify chapter edition',{mat:'bell'});
about('knock tap poke prod nudge jab slap pat rub stroke tickle bump forest desert drag sort index tag vote poll',{mat:'wood'});
about('heart dream sleep cloud fog mist moon hold squeeze lean wait idle',{mat:'felt'});
about('export request rank',{d:1});about('resize convert branch',{d:2});about('merge buffer',{d:-2});
about('bump uninstall',{r:220});about('flag fork',{r:1400});about('score',{d:1,m:1});
'meow moo baa bark quack oink croak hoot howl tweet chirp buzz buzzer hum whine siren horn alarm clock timer heart bell thunder lightning rain storm wind snow hail fog mist ocean wave fire ice key lock coin'.split(' ').forEach(w=>about(w,{sig:w}));
// What each kind of sound sounds like when its name says nothing more: register, material, voice and length.
const KIND={feedback:[660,'felt'],interaction:[523,'wood'],notification:[880,'bell'],system:[587,'glass'],form:[698,'wood'],media:[523,'glass'],
  gesture:[440,'felt'],navigation:[622,'felt'],commerce:[784,'metal'],social:[698,'felt'],ai:[740,'glass'],gaming:[659,'metal',1],status:[523,'glass'],
  ambient:[330,'felt',0,1.6],retro:[523,'metal',1],arcade:[587,'metal',1],nostalgia:[440,'wood'],loops:[523,'glass',0,1],selection:[784,'wood'],
  progress:[587,'glass'],reward:[784,'bell'],health:[440,'felt',0,1.3],education:[659,'felt'],devops:[523,'glass'],accessibility:[880,'glass'],iot:[698,'glass'],cinematic:[220,'bell',0,1.8]};
// Pitches sit on a pentatonic scale, so every designed sound is in tune with the core set.
const PENTA=[0,2,4,7,9];
function tune(f,steps){const s=Math.round(12*Math.log2(f/261.63));let o=Math.floor(s/12),k=PENTA.reduce((b,p,i)=>Math.abs(p-(s-o*12))<Math.abs(PENTA[b]-(s-o*12))?i:b,0)+steps;o+=Math.floor(k/5);k=((k%5)+5)%5;return 261.63*Math.pow(2,o+PENTA[k]/12)}
// Builds one sound from its parts and plays it. spec: [texture, subject traits, weight, extra options].
function designed(name,cat,tex,trait,w,e,extra){
  const K=KIND[cat]||KIND.feedback,h=hashOf(name),o=Object.assign({},trait,extra);
  const ALT={felt:'wood',wood:'felt',glass:'metal',bell:'glass',metal:'glass'},spread=o.f?1:[.8,.9,1,1.12,1.25][(h>>>8)%5];
  const P={f:o.f||tune(o.r||K[0],(h%9)-4),d:o.d||0,m:o.m||0,mat:o.mat||((h>>>16)%3?K[1]:ALT[K[1]]),L:(o.L||K[3]||1)*(w===0?1.1:w===2?.85:1)*spread,w,c:o.c!==undefined?o.c:K[2],at:0};
  // A good or bad subject leans its glides up or down when its name gives no direction.
  if(!P.d&&Math.abs(P.m)===1)P.d=P.m;
  const pv=hard;hard*=[.75,1,1.3][e]*[.7,1,1.35][w];
  try{
    const v=voice(.2,cat==='ambient'||cat==='cinematic'?.6:.3);
    const once=at=>{P.at=at;
      // A signature sound carries its texture word as a quieter accent.
      if(o.sig&&SIG[o.sig]){SIG[o.sig](v,P);if(!o.pure){const a=ctx.createGain();a.gain.value=.45;a.connect(v);TEX[tex](a,Object.assign({},P,{L:P.L*.6}))}}
      else if(o.notes)o.notes.forEach((s,i)=>TEX[tex](v,Object.assign({},P,{f:st(P.f,s),at:at+i*(o.G||.08)})));
      else{TEX[tex](v,P);
        // A mood or a direction answers the first note with a second.
        if(TONAL.has(tex)){const s=P.m===1?7:P.m<0?-3:P.d===1?5:P.d===-1?-5:P.d===2?5:P.d===-2?-5:0;
          if(s)TEX[tex](v,Object.assign({},P,{f:st(P.f,s),at:at+.075}));if(Math.abs(P.d)===2)TEX[tex](v,Object.assign({},P,{at:at+.15}))}}
      // Air and noise textures carry a quiet note of their subject, so the first word is heard too.
      if(o.tag&&!o.sig&&!TONAL.has(tex)){const a=ctx.createGain(),s=P.m===1?7:P.m<0?-3:P.d>0?5:P.d<0?-5:0;a.gain.value=.35;a.connect(v);
        strike(a,P.f,{at,ring:.2,material:P.mat,atk:.004});if(s)strike(a,st(P.f,s),{at:at+.08,ring:.22,material:P.mat,atk:.004})}
      if(w===2&&!o.sig)tick(v,2400,{at,ring:.003,level:.35,q:1.4});
      if(o.and)o.and.forEach(t=>TEX[t](v,Object.assign({},P)));};
    const n=o.x||(P.m===2&&!o.sig?2:1),gap=o.g||.16;for(let i=0;i<n;i++)once(i*gap);
  }finally{hard=pv}
}

// Recipes for sounds that are one particular thing.
Object.assign(SIG,{
  call:(v,P)=>[0,.5].forEach(d=>{for(let i=0;i<6;i++)strike(v,i%2?1480:1245,{at:P.at+d+i*.045,ring:.07,level:.7,material:'bell',atk:.002})}),
  bounce:(v,P)=>{let t=0,g=.16;for(let i=0;i<4;i++){thock(v,300,{at:P.at+t,ring:.04,level:1-i*.22,drop:1.5});strike(v,P.f,{at:P.at+t,ring:.05,level:.4-i*.08,material:'felt',atk:.002});t+=g;g*=.62}},
  crumple:(v,P)=>{grains(v,{at:P.at,dur:.28,n:18,lo:500,hi:2200,level:.9,q:1.2});thud(v,P)},
  drag:(v,P)=>{grains(v,{at:P.at,dur:.35,n:16,lo:400,hi:1400,level:.6,q:1});air(v,500,700,{at:P.at,dur:.35,swell:.1,level:.4,q:1.5})},
  rattle:(v,P)=>{for(let i=0;i<6;i++){tick(v,1300+i%2*500,{at:P.at+i*.05,ring:.01,level:.7,q:2});thock(v,i%2?260:300,{at:P.at+i*.05,ring:.025,level:.4})}},
  register:(v,P)=>{strike(v,1568,{at:P.at,ring:.6,material:'bell'});thock(v,150,{at:P.at+.12,ring:.08,level:.8});SIG.coin(v,Object.assign({},P,{at:P.at+.2}))},
  printer:(v,P)=>{for(let i=0;i<9;i++)tick(v,1500+(i%3)*300,{at:P.at+i*.035,ring:.006,level:.6,q:2.5});air(v,900,1300,{at:P.at,dur:.35,swell:.05,level:.3,q:2})},
  clap:(v,P)=>[0,.11,.2].forEach((d,i)=>{air(v,1600,900,{at:P.at+d,dur:.05,swell:.002,level:1-i*.15,q:1.3});tick(v,1100,{at:P.at+d,ring:.012,level:.6,q:1.2})}),
  crickets:(v,P)=>[0,.45,.9].forEach(d=>line(v,4000,{at:P.at+d,ring:.18,atk:.01,level:.35,trem:1,trate:38})),
  chatter:(v,P)=>{for(let i=0;i<7;i++){const f=180+Math.random()*120;line(v,f,{at:P.at+i*.16+Math.random()*.05,pts:[[f*(.85+Math.random()*.3),.12]],ring:.14,atk:.02,level:.4,wave:'sawtooth',bp:600+Math.random()*900})}},
  breath:(v,P)=>{air(v,500,900,{at:P.at,dur:.9,swell:.5,level:1,q:.7,type:'lowpass'});air(v,900,450,{at:P.at+.9,dur:1,swell:.1,level:.6,q:.7,type:'lowpass'})},
  bomb:(v,P)=>{air(v,2400,80,{at:P.at,dur:.6,swell:.004,level:1,q:.5,type:'lowpass'});thock(v,70,{at:P.at,ring:.3,level:1,drop:2.2,fall:.08});grains(v,{at:P.at+.05,dur:.5,n:12,lo:600,hi:2000,level:.4})},
  creak:(v,P)=>line(v,160,{at:P.at,pts:[[240,.35],[190,.2]],ring:.5,atk:.07,wave:'sawtooth',bp:1100,trem:.9,trate:46}),
  'dial-up':(v,P)=>{line(v,1180,{at:P.at,ring:.18,atk:.005,wave:'triangle'});line(v,2150,{at:P.at+.2,pts:[[1650,.1],[2400,.1]],ring:.3,atk:.005,wave:'square',lp:3000,trem:.5,trate:60});air(v,1500,3000,{at:P.at+.5,dur:.6,swell:.05,level:.6,q:4});line(v,980,{at:P.at+.55,pts:[[1300,.3]],ring:.5,atk:.005,wave:'square',lp:2600,trem:.7,trate:90,level:.5})},
  floppy:(v,P)=>{for(let i=0;i<7;i++)line(v,[180,240,200,260][i%4],{at:P.at+i*.07,ring:.05,atk:.004,wave:'square',lp:700,level:.7});grains(v,{at:P.at,dur:.5,n:10,lo:800,hi:1600,level:.4})},
  'crt-on':(v,P)=>{thock(v,120,{at:P.at,ring:.08,level:.9,drop:1.8});grow(v,3800,{at:P.at+.02,dur:.5,level:.12,pts:[[4000,.3]]});grains(v,{at:P.at,dur:.3,n:10,lo:2000,hi:4000,level:.5})},
  'crt-off':(v,P)=>{line(v,3600,{at:P.at,pts:[[400,.3]],ring:.35,atk:.003,level:.3});thock(v,110,{at:P.at,ring:.06,level:.7})},
  'typewriter-key':(v,P)=>{tick(v,2800,{at:P.at,ring:.004,level:1,q:1.2});thock(v,330,{at:P.at+.004,ring:.03,level:.8,drop:1.3});strike(v,1900,{at:P.at+.004,ring:.03,level:.25,material:'metal',atk:.001})},
  'typewriter-bell':(v,P)=>{strike(v,2349.32,{at:P.at,ring:.8,material:'bell',atk:.001});zip(v,P,.2)},
  'cassette-play':(v,P)=>{tick(v,1800,{at:P.at,ring:.006,level:.8});thock(v,200,{at:P.at+.03,ring:.06,level:.8});grow(v,90,{at:P.at+.05,dur:.3,level:.2,wave:'triangle'})},
  'cassette-rewind':(v,P)=>line(v,500,{at:P.at,pts:[[1300,.5]],ring:.6,atk:.05,wave:'sawtooth',lp:1600,trem:.5,trate:22,level:.6}),
  'vhs-insert':(v,P)=>{air(v,600,300,{at:P.at,dur:.15,swell:.05,level:.5,q:.8,type:'lowpass'});thock(v,140,{at:P.at+.14,ring:.1,level:1,drop:1.4});tick(v,1500,{at:P.at+.32,ring:.008,level:.6});grow(v,110,{at:P.at+.35,dur:.3,level:.25,wave:'triangle'})},
  'vinyl-scratch':(v,P)=>{air(v,500,2500,{at:P.at,dur:.12,swell:.04,level:1,q:2.5});air(v,2500,400,{at:P.at+.12,dur:.15,swell:.02,level:.8,q:2.5})},
  'vinyl-crackle':(v,P)=>{grains(v,{at:P.at,dur:.9,n:18,lo:1200,hi:3400,level:.7,q:1.5});air(v,200,300,{at:P.at,dur:.9,swell:.3,level:.15,q:.7,type:'lowpass'})},
  shutter:(v,P)=>{tick(v,2200,{at:P.at,ring:.006,level:1,q:1.5});thock(v,400,{at:P.at,ring:.025,level:.6});tick(v,1700,{at:P.at+.07,ring:.008,level:.8,q:1.5});thock(v,300,{at:P.at+.07,ring:.03,level:.5});zip(v,P,.12)},
  sonar:(v,P)=>{strike(v,1174.66,{at:P.at,ring:.9,material:'glass',atk:.004,shimmer:2});strike(v,1174.66,{at:P.at+.6,ring:.5,level:.25,material:'glass',atk:.004})},
  chest:(v,P)=>{line(v,180,{at:P.at,pts:[[260,.3]],ring:.35,atk:.03,wave:'sawtooth',bp:900,trem:.8,trate:40,level:.5});[0,4,7,12].forEach((s,i)=>strike(v,st(784,s),{at:P.at+.35+i*.06,ring:.5,level:.6,material:'glass',atk:.002}))},
  inhale:(v,P)=>air(v,350,1300,{at:P.at,dur:1.2,swell:.9,level:1,q:.6,type:'lowpass'}),
  exhale:(v,P)=>air(v,1300,300,{at:P.at,dur:1.3,swell:.25,level:1,q:.6,type:'lowpass'}),
  bowl:(v,P)=>{strike(v,440,{at:P.at,ring:1.4,material:'bell',atk:.008,shimmer:1.2});strike(v,1203,{at:P.at,ring:1.1,level:.25,material:'glass',atk:.008,shimmer:2})},
  drop:(v,P)=>{line(v,700,{at:P.at,pts:[[1700,.04]],ring:.06,atk:.002});line(v,1100,{at:P.at+.09,pts:[[1600,.03]],ring:.05,atk:.002,level:.35})},
  flip:(v,P)=>{air(v,900,2200,{at:P.at,dur:.08,swell:.03,level:.7,q:1.2});tick(v,1200,{at:P.at+.08,ring:.01,level:.6,type:'lowpass'});strike(v,880,{at:P.at+.09,ring:.2,level:.4,material:'felt'})},
  merge:(v,P)=>{line(v,523,{at:P.at,pts:[[659,.2]],ring:.3,atk:.02,wave:'triangle'});line(v,784,{at:P.at,pts:[[659,.2]],ring:.3,atk:.02,wave:'triangle'});strike(v,659,{at:P.at+.22,ring:.3,level:.5,material:'glass'})},
});
const thud=(v,P)=>TEX.thud(v,P),zip=(v,P,at)=>TEX.zip(v,Object.assign({},P,{at:P.at+at,L:.6}));
// Sounds with names of their own: kind, then texture and options.
// Options: f pitch, u d a v direction, p n ! mood, a material, s h weight, c chip voice, xN repeats, gMS gap,
// m=notes in semitones, GMS note gap, lN length, +texture layer, @recipe.
const SPEC=`feedback
success-soft tone m=0,4 G70 s
success-bright ping m=0,4,7 G45 f880
error-soft tone f220 n s
error-shake tap m=0,-2,0,-2 G55 f294
confirm tone m=0,5 G70 f587
deny buzz f220 x2 g120 n
cancel boop d f392
bloom swell m=0,4,7,12 G60 f262
sparkle ping m=0,4,7,9,12 G40 f1047 s
info tone f880 glass
tip ding f988 u
celebrate strum f659 u p +ping
milestone ring m=0,5,9 G110 f523
progress tap m=0,2 G60 f784 glass
achievement ding m=0,4,7,12 G70 f659
interaction
hover-soft tap f622 s l.7
hover-sharp blip f1175 h
click-soft click f392 s
click-mech clack f698 h
pop pop f523
pop-soft pop f392 s
scroll tick m=0,-2,-4 G35 f880 s
scroll-up tick m=0,2,4 G35 f880 s
swipe swish u
swipe-back swoosh d s
whoosh whoosh
pluck pluck f330
long-press swell f440 l.8 +tap
double-tap tap x2 g80 f587
ripple bloop m=0,-3,-5 G60 f784 d
bounce @bounce f523
snap snap
slide slide f523 u
notification
notify-soft ring m=0,4 G120 f698 s l.7
bell @bell f880
chime chime f988 u
ping ping f988
ping-soft ping f784 s
message ding m=0,5 G90 f784
mention tink m=0,7 G70 f880
call @call
hangup boop m=0,-5,-9 G110 f523
reminder ring m=0,0 G300 f784 s
email clink f698 u
sms bleep f1047 p
badge tink f1175
toast pop m=0,5 G60 f659
system
unlock @key f1568 +slide
lock @lock
save @lock f587 +tock
trash @crumple f392
refresh whir f587 u
load swoosh u f523 s
search ping f1047 l1.4 +swish
send whoosh u +blip
receive drop f659
download tink m=12,7,4,0 G60 f523
upload tink m=0,4,7,12 G60 f523
boot swell m=0,7,12 G120 f262
shutdown fade m=12,7,0 G140 f262 d
sync tap m=0,7,0,7 G70 f587 glass
form
backspace tick f392 d s
enter tock f523 h +tap
tab tick f880
select-all zip u s
paste tap m=0,4 G45 f698
focus ping f1175 s l.5
blur tap f523 s l.5 d
validate tink f1047 p
autocomplete blip m=0,4,7 G35 f880
dropdown-open slide f523 u l.5
dropdown-close slide f784 d l.5
slider-tick tick f1047 s
clear swish d s
submit thwip f659 +ding
media
play boop f523 u
pause tock x2 g90 f523 s
stop thud f523
skip swish u +tick
skip-back swish d +tick
vol-up blip m=0,2,4 G40 f659
vol-down blip m=4,2,0 G40 f659 d
mute boop d f440 s l.7
unmute boop u f440
record pulse f880 l.7 +tick
rewind whir d f523 l1.2
fast-forward whir u f523 l1.2
shuffle clack m=0,5,2,7 G50 f523
seek slide u f659 l.5 s
gesture
pinch slide d f784 l.6 +tap
zoom slide u f523 l.6 +tap
pull bow u f440 l.6
drop thud f392
drag @drag
drop-zone tap m=0,5 G80 f440
spread slide u f440 +swish
rotate zip u s l2
flick swish u h
shake @rattle
force-touch thump h f330
edge-swipe swoosh u
navigation
tab-switch tap f698
tab-next tap f698 u
tab-prev tap f698 d
sidebar-open swoosh u s +tap
sidebar-close swoosh d s +tap
breadcrumb tick m=0,2 G40 f784 s
back slide d f587 l.6
forward slide u f587 l.6
home tone m=7,0 G90 f523
menu tap m=0,4,7 G35 f587 s
commerce
cart-add clink f784 u
cart-remove tock f523 d
checkout @register f1319
payment @register f1175
coupon snap +clink
receipt @printer
refund @coin f1319 x2 g90
wishlist tap f784 p
shipping whoosh s +tap
order-complete chime f784 u l1.2 p
price-up blip m=0,4,7 G40 f784
price-down blip m=7,4,0 G40 f784
social
like pop f698 u
unlike pop f523 d s
follow tap m=0,7 G70 f698
unfollow tap m=7,0 G70 f698 s
share thwip f784 u
comment bloop f698 u
react pop m=0,5,9 G40 f880
bookmark tock f784 +snap
repost swish u +tap
block thud f330 n
emoji bloop m=0,4,7 G50 f880 s
clap @clap
ai
ai-thinking pulse f740 s l1.2
ai-streaming tick m=0,2,4,2,0,2 G45 f988 s
ai-generating warble f740 l1.2 s
ai-complete chime f740 u p
ai-error boop m=0,-1 G90 f494
ai-typing tick m=0,0,0 G110 f880 s
ai-response ping m=0,7 G80 f740
ai-cancel swish d +tock
ai-suggest ping m=0,4 G70 f988 s
ai-accept tink m=0,7 G60 f880
ai-reject tock m=0,-3 G70 f523 s
ai-retry whir u f740 l.6
gaming
score @coin f1760
level-up beep m=0,4,7,12 G70 f523
coin @coin f1568
powerup rise f523 +warble
damage pow f330 n
heal swell f587 u l1.2 +pluck
countdown beep x3 g300 f784
game-over beep m=7,4,0,-5 G180 f392
victory strum f523 u l1.2 +ping
bonus ding m=0,4,7 G60 f1047
combo blip m=0,2,4,7 G45 f880
shield bow f523 u +tink
xp tink m=0,12 G40 f1175
jump thwip f392 u +tap
status
online ping m=0,7 G70 f784
offline boop m=0,-5 G90 f523
away tone f523 s felt l1.2
busy tock x2 g120 f440
connecting pulse f659 u l.8
connected clink f784 p
disconnected boop m=0,-7 G100 f494
syncing whir a f698 s
permission knock f523
clipboard snap +tap
ambient
ambient-hum @hum
ambient-drone drone f220 l2
ambient-pulse pulse f262 l2
ambient-breath @breath
ambient-static crackle f523 s l2 +fizz
ambient-wind @wind
ambient-rain @rain
ambient-ocean @ocean
ambient-crickets @crickets
ambient-chatter @chatter
ambient-tick @clock
ambient-glow swell m=0,7 G150 f392
retro
retro-blip blip f880
retro-bloop boop f392
retro-laser zap f988
retro-jump slide u f392 l.5
retro-coin beep m=0,7,12 G45 f1047
retro-powerup beep m=0,2,4,7,9,12 G45 f523
retro-death beep m=7,6,4,1,-2,-6 G90 f523
retro-select blip f1175 s
retro-start beep m=0,7,4,12 G90 f523
retro-pause beep x2 g90 f880
retro-1up beep m=0,4,9,7,12 G75 f784
retro-warp warble d f523 l2
retro-hit pow f392
retro-miss whoosh l.6
retro-shield warble u f784 l1.2 +tink
retro-bomb @bomb
retro-pickup blip m=0,7 G45 f1047
retro-door @creak
retro-stairs beep m=0,2,4,5,7,9,11,12 G55 f392
retro-secret beep m=0,4,8,12,16 G70 f523
arcade
arcade-insert-coin @coin f1175 x3 g120
arcade-ready beep m=0,5,10 G150 f523
arcade-go rise f523 l.8 +pow
arcade-high-score beep m=0,4,7,12,7,12 G80 f659
arcade-game-over beep m=0,-2,-4,-7,-12 G150 f523
arcade-continue beep m=12,11,9,7,5,4,2,0 G100 f523 s
arcade-credit clink f988 h
arcade-bonus-round beep m=0,7,0,7,12 G70 f659
arcade-time-warning beep x6 g90 f1175
arcade-perfect ping m=0,4,7,11,12,16 G45 f784
arcade-combo-x2 pow x2 g80 f523
arcade-combo-x3 pow x3 g70 f587
arcade-combo-x4 pow x4 g60 f659
arcade-whack thump h f392 +pop
arcade-miss-target swoosh d
arcade-jackpot @coin f1760 x6 g70
arcade-ticket zip s +click
arcade-siren @siren
nostalgia
dial-up @dial-up
floppy-read @floppy
crt-on @crt-on
crt-off @crt-off
typewriter-key @typewriter-key
typewriter-bell @typewriter-bell
cassette-play @cassette-play
cassette-rewind @cassette-rewind
vhs-insert @vhs-insert
vinyl-scratch @vinyl-scratch
vinyl-crackle @vinyl-crackle
pager-beep beep x3 g110 f1760
nokia-beep beep m=0,4,7,4,0,4,7,12 G90 f880 s
camera-shutter @shutter
film-advance zip u l1.5 +clack
projector-click clack f523 h +thud
loops
loop-loading tap m=0,4,7,4 G150 f587 glass s
loop-processing hum f392 l1.4 +tick
loop-recording pulse f880 l1.2
loop-connecting ping x3 g300 f784 s
loop-scanning @sonar
loop-streaming tick m=0,2,4,7,4,2 G90 f784 s
loop-syncing tap m=0,7,0,7 G150 f587
loop-uploading blip m=0,2,4,7,9,12 G90 f523
loop-downloading blip m=12,9,7,4,2,0 G90 f523
loop-buffering pulse f523 s l1.4
loop-thinking tap m=0,4,7 G160 f659 s
loop-heartbeat @heart
selection
deselect tap f659 d s
expand slide u f587 l.4 +tap
collapse slide d f784 l.4 +tap
redo tap m=0,5,7 G50 f698 felt
reaction pop m=0,4,7 G35 f988
progress
start rise f440 l.8 +tap
progress-step tick f784
queued tock m=0,0 G120 f523 s
checkpoint ding m=0,5 G80 f698
retry whir u f587 l.6 +tick
blocked thud x2 g120 f330
resume tap m=0,7 G60 f587
processing tap m=0,2,0,2,0,2 G80 f784 s glass
streaming bloop m=0,2,4,7 G70 f659 s
pipeline tock m=0,2,4,7,9 G70 f523
reward
reward chime f784 p l1.2 +strum
streak ping m=0,4,7,12 G45 f1047
rank-up rise f523 l1.1 +chime
daily-bonus @coin f1397 x3 g100
multiplier tink m=0,7,12,19 G55 f784
treasure @chest
gift crackle s f523 l1.3 +ding
crown ring m=0,4,7 G90 f988
prestige strum m=0,5,9,12 G150 f523 u
jackpot @coin f1568 x8 g60
health
heartbeat @heart x2 g800
breathe-in @inhale
breathe-out @exhale
meditation-bell @bowl
timer-tick tock f880 s
timer-complete @timer
mood-positive tone m=0,4,7 G90 f523 felt
mood-neutral tone m=0,0 G150 f523 felt s
mood-negative tone m=0,-3,-7 G110 f523 felt
hydration @drop
education
correct-answer chime f880 u p
wrong-answer buzz f330 n
hint tap f880 u s +ping
quiz-start beep m=0,5,7 G110 f523
quiz-end fade m=7,4,0 G150 f523
lesson-complete strum f659 u p
streak-study tink m=0,4,7 G50 f1047
flashcard-flip @flip
bookmark-add tap f784 +snap
new-concept ping m=0,7,12 G90 f784 +swell
devops
build-start whir u f440 l.8
build-pass clink m=0,7 G70 f698
build-fail thud f330 n +buzz
deploy-start rush u l.8
deploy-success chime f698 u l1.2
deploy-fail fade m=0,-3,-7 G140 f440
test-pass tink f988 p
test-fail tock m=0,-6 G90 f523
commit snap +tock
merge @merge
accessibility
focus-ring ping f1175 s l.6
tab-navigate tick f988 s
screen-reader-enter tone m=0,7 G90 f659 glass
screen-reader-exit tone m=7,0 G90 f659 glass
landmark ring f784 s l.7
skip-link thwip u f659
aria-expand slide u f698 l.4
aria-alert ding m=0,0 G180 f988
iot
device-pair ping m=0,7,12 G70 f784
device-unpair ping m=12,7,0 G70 f784
sensor-trigger beep x2 g100 f988
sensor-clear blip d f784 s
firmware-update whir u f440 l1.2 +tick
battery-low boop m=0,-5 G120 f523 s
battery-full tone m=0,4,7,12 G70 f523 glass
thermostat-up tick m=0,2,4 G60 f698
thermostat-down tick m=4,2,0 G60 f698
smart-home chime f784 s
cinematic
dramatic-reveal rush u l1.4 +dong
suspense bow f220 l2.5 +drone
plot-twist zap f330 l1.5 +dong
flashback warble f523 l1.6 +swell
time-lapse tick m=0,2,4,5,7,9,11,12,14,16 G40 f523 s
zoom-dramatic rush u l.8 +pow
fade-to-black fade d f262 l2
title-card dong f262 +swell
credits-roll pluck m=0,4,7,12,7,4 G180 f392
the-end strum f262 d l2 +dong`;
// Parses one line of options into a texture and its settings.
function parseSpec(s){const[t,...rest]=s.split(' '),o={};let tex=t;
  if(t[0]==='@'){o.sig=t.slice(1);o.pure=1;tex='tone'}
  for(const k of rest){
    if(/^f\d/.test(k))o.f=+k.slice(1);else if(k==='u')o.d=1;else if(k==='d')o.d=-1;else if(k==='a')o.d=2;else if(k==='v')o.d=-2;
    else if(k==='p')o.m=1;else if(k==='n')o.m=-1;else if(k==='!')o.m=2;else if(MATERIALS[k])o.mat=k;
    else if(k==='s')o.w=0;else if(k==='h')o.w=2;else if(k==='c')o.c=1;else if(/^x\d/.test(k))o.x=+k.slice(1);
    else if(/^g\d/.test(k))o.g=k.slice(1)/1000;else if(/^G\d/.test(k))o.G=k.slice(1)/1000;else if(/^l[\d.]/.test(k))o.L=+k.slice(1);
    else if(k.startsWith('m='))o.notes=k.slice(2).split(',').map(Number);else if(k[0]==='+')(o.and||(o.and=[])).push(k.slice(1));
    else if(k[0]==='@')o.sig=k.slice(1)}
  return[tex,o]}
// The sounds named subject, weight and texture, by kind.
const NAMED=`feedback ok-soft-tone done-soft-ping ready-soft-chime wait-soft-bloop hold-soft-tick go-soft-tap stop-soft-pulse retry-soft-drone skip-soft-sweep pass-soft-swell fail-soft-fade check-soft-rise cross-soft-drop star-soft-hit heart-soft-knock flag-soft-ring pin-soft-hum clip-soft-buzz lock-soft-whir key-soft-fizz shield-soft-snap award-soft-crackle trophy-soft-pop medal-soft-click crown-soft-beep gem-soft-boop bolt-soft-blip fire-soft-bleep ice-soft-warble wave-soft-trill
interaction tap-soft-ping press-soft-chime hold-soft-bloop release-soft-tick drag-soft-tap flick-soft-pulse swipe-soft-drone pinch-soft-sweep spread-soft-swell twist-soft-fade tilt-soft-rise shake-soft-drop rotate-soft-hit orbit-soft-knock pan-soft-ring scan-soft-hum poke-soft-buzz prod-soft-whir nudge-soft-fizz bump-soft-snap tickle-soft-crackle stroke-soft-pop rub-soft-click pat-soft-beep slap-soft-boop jab-soft-blip
notification alert-soft-chime warn-soft-bloop info-soft-tick news-soft-tap update-soft-pulse event-soft-drone remind-soft-sweep schedule-soft-swell alarm-soft-fade timer-soft-rise clock-soft-drop bell-soft-hit horn-soft-knock siren-soft-ring buzzer-soft-hum chirp-soft-buzz tweet-soft-whir hoot-soft-fizz howl-soft-snap bark-soft-crackle meow-soft-pop moo-soft-click baa-soft-beep oink-soft-boop quack-soft-blip croak-soft-bleep buzz-soft-warble hum-soft-trill whine-soft-roll alert-hard-rush warn-hard-whoosh info-hard-swish news-hard-swoosh update-hard-thwip
system boot-soft-bloop reboot-soft-tick sleep-soft-tap wake-soft-pulse hibernate-soft-drone crash-soft-sweep recover-soft-swell backup-soft-fade restore-soft-rise sync-soft-drop update-soft-hit install-soft-knock uninstall-soft-ring extract-soft-hum compress-soft-buzz encrypt-soft-whir decrypt-soft-fizz scan-soft-snap detect-soft-crackle protect-soft-pop quarantine-soft-click repair-soft-beep defrag-soft-boop optimize-soft-blip clean-soft-bleep purge-soft-warble flush-soft-trill reset-soft-roll restart-soft-rush boot-hard-whoosh reboot-hard-swish sleep-hard-swoosh
form input-soft-tick output-soft-tap edit-soft-pulse delete-soft-drone insert-soft-sweep replace-soft-swell find-soft-fade replace-soft-rise format-soft-drop parse-soft-hit encode-soft-knock decode-soft-ring encrypt-soft-hum hash-soft-buzz sign-soft-whir verify-soft-fizz compress-soft-snap expand-soft-crackle wrap-soft-pop unwrap-soft-click indent-soft-beep align-soft-boop sort-soft-blip filter-soft-bleep group-soft-warble split-soft-trill merge-soft-roll join-soft-rush clip-soft-whoosh input-hard-swish output-hard-swoosh edit-hard-thwip delete-hard-zip insert-hard-zap
media play-soft-tap pause-soft-pulse stop-soft-drone record-soft-sweep capture-soft-swell stream-soft-fade buffer-soft-rise cache-soft-drop render-soft-hit export-soft-knock import-soft-ring convert-soft-hum trim-soft-buzz crop-soft-whir resize-soft-fizz rotate-soft-snap flip-soft-crackle mirror-soft-pop blend-soft-click fade-soft-beep dissolve-soft-boop wipe-soft-blip slide-soft-bleep push-soft-warble pull-soft-trill zoom-soft-roll pan-soft-rush tilt-soft-whoosh dolly-soft-swish play-hard-swoosh pause-hard-thwip stop-hard-zip record-hard-zap capture-hard-pow stream-hard-thump buffer-hard-thud
gesture push-soft-pulse pull-soft-drone lift-soft-sweep drop-soft-swell throw-soft-fade catch-soft-rise grab-soft-drop release-soft-hit squeeze-soft-knock stretch-soft-ring bend-soft-hum twist-soft-buzz turn-soft-whir flip-soft-fizz spin-soft-snap roll-soft-crackle rock-soft-pop tilt-soft-click lean-soft-beep fall-soft-boop rise-soft-blip sink-soft-bleep float-soft-warble fly-soft-trill land-soft-roll takeoff-soft-rush dive-soft-whoosh jump-soft-swish hop-soft-swoosh push-hard-thwip pull-hard-zip lift-hard-zap drop-hard-pow throw-hard-thump catch-hard-thud grab-hard-clack release-hard-clink squeeze-hard-ding
navigation home-soft-drone back-soft-sweep forward-soft-swell up-soft-fade down-soft-rise top-soft-drop bottom-soft-hit first-soft-knock last-soft-ring prev-soft-hum next-soft-buzz index-soft-whir contents-soft-fizz search-soft-snap find-soft-crackle jump-soft-pop skip-soft-click scroll-soft-beep page-soft-boop section-soft-blip chapter-soft-bleep part-soft-warble volume-soft-trill edition-soft-roll version-soft-rush branch-soft-whoosh merge-soft-swish fork-soft-swoosh clone-soft-thwip home-hard-zip back-hard-zap forward-hard-pow up-hard-thump down-hard-thud top-hard-clack bottom-hard-clink
commerce buy-soft-sweep sell-soft-swell trade-soft-fade bid-soft-rise offer-soft-drop deal-soft-hit save-soft-knock spend-soft-ring earn-soft-hum win-soft-buzz lose-soft-whir gain-soft-fizz profit-soft-snap loss-soft-crackle tax-soft-pop fee-soft-click tip-soft-beep donate-soft-boop subscribe-soft-blip renew-soft-bleep cancel-soft-warble refund-soft-trill exchange-soft-roll return-soft-rush ship-soft-whoosh deliver-soft-swish track-soft-swoosh arrive-soft-thwip receive-soft-zip buy-hard-zap sell-hard-pow trade-hard-thump bid-hard-thud offer-hard-clack deal-hard-clink save-hard-ding spend-hard-dong earn-hard-tink
social post-soft-swell reply-soft-fade mention-soft-rise tag-soft-drop invite-soft-hit accept-soft-knock decline-soft-ring block-soft-hum mute-soft-buzz report-soft-whir flag-soft-fizz vote-soft-snap poll-soft-crackle survey-soft-pop quiz-soft-click game-soft-beep challenge-soft-boop request-soft-blip approve-soft-bleep deny-soft-warble ignore-soft-trill archive-soft-roll pin-soft-rush unpin-soft-whoosh highlight-soft-swish feature-soft-swoosh promote-soft-thwip boost-soft-zip trend-soft-zap post-hard-pow reply-hard-thump mention-hard-thud tag-hard-clack invite-hard-clink accept-hard-ding decline-hard-dong block-hard-tink mute-hard-tock
ai train-soft-fade infer-soft-rise predict-soft-drop classify-soft-hit cluster-soft-knock embed-soft-ring tokenize-soft-hum parse-soft-buzz generate-soft-whir summarize-soft-fizz translate-soft-snap transcribe-soft-crackle synthesize-soft-pop recognize-soft-click detect-soft-beep segment-soft-boop track-soft-blip match-soft-bleep rank-soft-warble score-soft-trill recommend-soft-roll optimize-soft-rush tune-soft-whoosh prune-soft-swish quantize-soft-swoosh distill-soft-thwip ensemble-soft-zip bootstrap-soft-zap validate-soft-pow train-hard-thump infer-hard-thud predict-hard-clack classify-hard-clink cluster-hard-ding embed-hard-dong tokenize-hard-tink parse-hard-tock generate-hard-twang
gaming start-soft-rise pause-soft-drop resume-soft-hit quit-soft-knock save-soft-ring load-soft-hum spawn-soft-buzz despawn-soft-whir respawn-soft-fizz warp-soft-snap portal-soft-crackle teleport-soft-pop dash-soft-click sprint-soft-beep crouch-soft-boop crawl-soft-blip climb-soft-bleep swim-soft-warble fly-soft-trill-2 glide-soft-roll sneak-soft-rush hide-soft-whoosh reveal-soft-swish discover-soft-swoosh explore-soft-thwip collect-soft-zip craft-soft-zap build-soft-pow destroy-soft-thump start-hard-thud pause-hard-clack resume-hard-clink quit-hard-ding save-hard-dong load-hard-tink spawn-hard-tock
status ready-soft-drop busy-soft-hit idle-soft-knock active-soft-ring inactive-soft-hum pending-soft-buzz queued-soft-whir running-soft-fizz done-soft-snap error-soft-crackle warn-soft-pop info-soft-click debug-soft-beep trace-soft-boop fatal-soft-blip critical-soft-bleep major-soft-warble minor-soft-trill patch-soft-roll build-soft-rush deploy-soft-whoosh stage-soft-swish prod-soft-swoosh test-soft-thwip dev-soft-zip local-soft-zap remote-soft-pow online-soft-thump offline-soft-thud ready-hard-clack busy-hard-clink idle-hard-ding active-hard-dong inactive-hard-tink pending-hard-tock queued-hard-twang running-hard-pluck done-hard-strum error-hard-bow warn-hard-slide
ambient wind-soft-hit rain-soft-knock storm-soft-ring thunder-soft-hum lightning-soft-buzz snow-soft-whir hail-soft-fizz fog-soft-snap mist-soft-crackle cloud-soft-pop sun-soft-click moon-soft-beep star-soft-boop space-soft-blip void-soft-bleep dream-soft-warble sleep-soft-trill wake-soft-roll dawn-soft-rush dusk-soft-whoosh noon-soft-swish midnight-soft-swoosh spring-soft-thwip summer-soft-zip fall-soft-zap winter-soft-pow forest-soft-thump ocean-soft-thud desert-soft-clack wind-hard-clink rain-hard-ding storm-hard-dong thunder-hard-tink lightning-hard-tock snow-hard-twang hail-hard-pluck fog-hard-strum mist-hard-bow`;
// Wire every designed sound into the set, keeping the core set's own recipes.
{let cat='';
  for(const ln of SPEC.split('\n')){if(!ln.includes(' ')){cat=ln;continue}const i=ln.indexOf(' '),name=ln.slice(0,i),[tex,o]=parseSpec(ln.slice(i+1)),c=cat;
    if(!sounds[name])sounds[name]=e=>designed(name,c,tex,{},o.w!==undefined?o.w:1,e,o)}
  for(const ln of NAMED.split('\n')){const[c,...ns]=ln.split(' ');for(const name of ns){const m=name.match(/^(.+)-(soft|hard)-([a-z]+)(?:-2)?$/),subj=m[1];
    sounds[name]=e=>designed(name,c,m[3],SUBJ[subj]||{},m[2]==='soft'?0:2,e,{tag:1})}}}


// ===== LEVELS =====
// Each sound's level in dB, matched by the benchmark (bench/) to a loudness target
// for its kind of sound. One character per sound, in getSounds() order:
// char code minus 80 is the offset in half dB. Regenerate after changing a sound.
const LEVELS='SkbOPmvW_rtQTQ[YYrgON@JpmaD=DQETQ:9Q9E7Y6lit_g_ik_OTU=RDT{M9A=OO:IJO<CR]UL^]aMZJYYBA><P}a}iUY]CMTT}_AKU[b]NPMKHEFOSRRA[kRLj_]bSiQRVMsRR=TBX;<Yt;VY;RTSUW^kPLpf_IfLeM?QrBaGJ[PEKEJdFQRI9QJOmBQSXNCPKXp0.?MTXHJQcR,tgk_JIMqMRHNf_QT]kKJ?QNJRPTJK:TMLiW9uCIV_dyEa]Sj}MIlocO7A:1ZJEG=NJXVVLGG}[<PLYUHQ?<@>DFO8F7PVU;u:AJBe=cRM<GCZn9OB[V==IWpMV}=>CeV6==MYLO>iiCD;D?i^<@K<C?@[kUF8^9><LDOB;[SXkYJUGHe]GQG8TWfA:N/13M;B77U>[g]_eVXb7HjTF8Q9F=Z;I9J_IB:hH?HfiWL:=PUcTfHmYG3V;F;ORK7>YEakcc[GZkJILOPVgVfeA1Q1?7LSM;7U>OVT[VSXcCBHIIM_ZbTaQA1V5<4NNE.6P>STS^eVRLGCGIKKYOTS_R^SA6R446JCA-4R=RUUAV;DMGBGIIJRKcdTTUTSC60S353KOM77R@Ye^BeWW_GDHIJKSMZc_STT^XP:?;MFK7<VEV[ZJZBISHJJOMPXVYVWXfbdA;EG=E>TFK7=YE^lcalZXRNFNOOQXR[ZXchbfB:AL[E8MSS2<ZF_j_H[X^jMHINOSXSbfVSfVbWC@[rMAWLN7@[I[pgeo_IOSKNSQUZSe]_YZ[^HEEO_PZS49[F_[ZJlGKLBLMOOS]Scg_XYXZWKDHr_]KJKSBB8[EE;BPNF5W?7@CCEM=LOGHMDYUJCNeGAIK';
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
const finite=v=>typeof v==='number'&&Number.isFinite(v);
// null follows the system: silent when reduced motion is on. true or false is the person's own choice, and wins.
let enabled=null;
export function play(name,options){
  const o=options||{};
  if(enabled===false)return;
  if(!o.force&&enabled!==true&&typeof window!=='undefined'&&window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const fn=sounds[name];if(!fn){console.warn(`[sonic-flow] Unknown sound: "${name}"`);return}
  if(!initAudio())return;
  // A browser may refuse to start audio before a user gesture; that play stays silent instead of throwing.
  if(ctx.state==='suspended'&&ctx.resume){const r=ctx.resume();if(r&&r.catch)r.catch(()=>{})}
  const t=ctx.currentTime,since=t-(name in lastPlay?lastPlay[name]:-1),often=FREQUENT.has(name);lastPlay[name]=t;
  // Playing a sound again lets the last one go in a few milliseconds, so repeats never smear.
  const prev=playing[name];if(prev){prev.gain.cancelScheduledValues(t);prev.gain.setTargetAtTime(0,t,.012)}
  const [touch,crisp]=INPUT[o.input]||INPUT.mouse;
  const v=ctx.createGain();v.gain.value=levelOf[name]*touch*(often&&since<.22?.7+.3*Math.max(0,(since-.07)/.15):1);v.connect(bus);playing[name]=v;
  const pv=globalVol,pd=masterGain,ph=hard,pl=lean;
  if(finite(o.volume))globalVol=Math.max(0,Math.min(1,o.volume));
  masterGain=v;hard=(often?1+(Math.random()*2-1)*.15:1)*crisp;lean=DIRECTION[o.direction]||1;
  try{fn(o.emphasis in EMPHASIS?EMPHASIS[o.emphasis]:1)}finally{globalVol=pv;masterGain=pd;hard=ph;lean=pl}
}
export function setVolume(v){if(finite(v))globalVol=Math.max(0,Math.min(1,v));else console.warn(`[sonic-flow] setVolume needs a number from 0 to 1, got ${v}`)}
export function setPitch(s){if(finite(s))globalPitch=Math.max(-24,Math.min(24,s));else console.warn(`[sonic-flow] setPitch needs a number of semitones, got ${s}`)}
export function setEnabled(on){enabled=on===true||on===false?on:null}
export function getSounds(){return names.slice()}
export function getOutput(){return initAudio()?out:null}

// One listener per event on the whole page, so elements added later work and a second bind() adds nothing.
// Pointer events fire once per tap; touch plus mouse listeners fired twice, because phones copy taps into mouse events.
// bind() returns a function that removes its listeners, for components that unmount.
let unbind=null;const toggles=new WeakMap();
export function bind(opts){
  if(opts&&finite(opts.volume))setVolume(opts.volume);
  if(typeof document==='undefined')return ()=>{};
  if(unbind)return unbind;
  const added=[];
  // Each play knows what touched the control: mouse, touch, pen, or a key (a click with no pointer).
  const input=e=>e.pointerType||((e.type==='click'&&e.detail===0)||/^(focus|key)/.test(e.type||'')?'keyboard':'mouse');
  const on=(type,attr,pick)=>{const fn=e=>{const el=e.target instanceof Element&&e.target.closest(`[${attr}]`),name=el&&pick(el,e);if(name)play(name,{input:input(e)})};document.addEventListener(type,fn,true);added.push([type,fn])};
  // Enter and Space press a control the way a pointer does.
  const activates=e=>(e.key==='Enter'||e.key===' ')&&!e.repeat;
  on('pointerover','data-sf-hover',(el,e)=>e.pointerType==='mouse'&&!el.contains(e.relatedTarget)&&(el.getAttribute('data-sf-hover')||'hover'));
  on('pointerdown','data-sf-press',el=>el.getAttribute('data-sf-press')||'press');
  on('pointerup','data-sf-release',el=>el.getAttribute('data-sf-release')||'release');
  on('keydown','data-sf-press',(el,e)=>activates(e)&&(el.getAttribute('data-sf-press')||'press'));
  on('keyup','data-sf-release',(el,e)=>activates(e)&&(el.getAttribute('data-sf-release')||'release'));
  // The next state comes from the element itself, so switches that start on play the right sound.
  on('click','data-sf-toggle',el=>{const aria=el.getAttribute('aria-checked')||el.getAttribute('aria-pressed'),st=el.type==='checkbox'?el.checked:aria?aria!=='true':!toggles.get(el);toggles.set(el,st);return st?'toggle-on':'toggle-off'});
  on('focusin','data-sf-focus',(el,e)=>e.target===el&&'focus');
  on('focusout','data-sf-blur',(el,e)=>e.target===el&&'blur');
  on('click','data-sf',el=>el.getAttribute('data-sf'));
  return unbind=()=>{added.forEach(([type,fn])=>document.removeEventListener(type,fn,true));added.length=0;unbind=null};
}

if(typeof window!=='undefined')window.SonicFlow={play,bind,setVolume,setPitch,setEnabled,getSounds,getOutput};
export default {play,bind,setVolume,setPitch,setEnabled,getSounds,getOutput};
