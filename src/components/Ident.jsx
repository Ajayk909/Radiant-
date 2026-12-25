import { useEffect, useRef, useState } from 'react';
import { getPrefs, isStill } from '../lib/prefs.js';
import { playSting } from '../lib/sound.js';
import { Mark } from './Brand.jsx';

// The opening, in seconds:
//   0.0 darkness, one point of light     0.9 a beam leaves it and fans into seven
//   2.3 the beams draw back and harden    3.2 impact: the mark is there, light crosses it
//   3.4 the wordmark is lit from its middle outward    4.4 to 6.6 hold
const END = 6.6, SHORT_FROM = 2.15, SHORT_END = 5.0;

const FRAG = `precision highp float;
uniform vec2 uR; uniform float uT; uniform float uU;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float io(float x){x=clamp(x,0.,1.);return x*x*x*(x*(x*6.-15.)+10.);}
float eo(float x){x=clamp(x,0.,1.);return 1.-pow(1.-x,4.);}
void main(){
  float t=uT;
  vec2 q=(gl_FragCoord.xy-.5*uR)/uU+vec2(0.,.02);
  q/=1.+.035*io(t/6.6);
  float r=length(q),a=atan(q.x,q.y);
  float open=io((t-1.15)/1.2); open+=.06*sin(open*3.14159)*step(1.15,t);
  float st=.41888*open, emit=eo((t-.9)/1.), cond=io((t-2.3)/.92);
  float dust=n(vec2(a*9.,r*6.-t*.8))*.6+n(vec2(a*34.,r*20.-t*1.7))*.4;
  float soft=mix(.05,.0016,cond);
  vec3 col=vec3(0.);
  for(int j=0;j<7;j++){
    float k=float(j)-3., u=abs(k)/3.;
    float da=abs(a-k*st), w=mix(mix(.028,.085,open),.1344,cond);
    float d=(w-da)*r, sf=soft*mix(.25+r*1.6,1.,cond);
    float m=smoothstep(-sf,sf,d);
    float R1=mix(2.8*emit,.262-.01*k*k,cond), e=mix(.6,.0016,cond);
    m*=1.-smoothstep(R1-e,R1+e*.6,r);
    float r0=.062*cond; m*=mix(1.,smoothstep(r0-.0016,r0+.0016,r),cond);
    vec3 c=u<.34?mix(vec3(1.,.64,.27),vec3(1.,.44,.14),u*3.):u<.67?mix(vec3(1.,.44,.14),vec3(.97,.26,.12),(u-.333)*3.):mix(vec3(.97,.26,.12),vec3(.8,.075,.17),(u-.667)*3.);
    float beam=exp(-r*1.7)*(.22+1.15*dust)*mix(2.4,.62,open);
    float solid=1.15+.5*smoothstep(.26,.05,r);
    float sw=exp(-pow((a-mix(-2.4,2.6,(t-3.25)/1.05))*3.6,2.))*cond;
    float late=exp(-pow((a-mix(-2.4,2.6,(t-5.05)/1.3))*4.5,2.))*.45;
    col+=c*m*mix(beam,solid,cond)+vec3(1.,.9,.74)*m*(sw+late)*1.1;
    col+=c*exp(-max(-d,0.)*34.)*(1.-smoothstep(.2,.42,r))*smoothstep(.03,.1,r)*.1*cond;
  }
  float life=smoothstep(.12,1.,t)*(.8+.2*n(vec2(t*8.,3.)));
  float pt=.00075/(r*r+.00022)*life*(1.-.93*cond);
  col+=vec3(1.,.8,.52)*pt;
  col+=vec3(1.,.5,.22)*exp(-abs(q.y)*230.)*exp(-abs(q.x)*4.2)*life*.8*(1.-cond);
  for(int l=0;l<2;l++){
    float s=float(l); vec2 g=vec2(a*(11.+s*9.),log(r+.015)*(4.5+s*2.5)+t*(1.1+s*.8));
    vec2 id=floor(g),f=fract(g)-.5; float rn=h(id+s*17.);
    vec2 o=(vec2(h(id+3.1),h(id+7.7))-.5)*.6;
    col+=vec3(1.,.7,.4)*smoothstep(.09,0.,length(f-o))*step(.8,rn)*smoothstep(.5,1.4,t)*(1.-smoothstep(2.7,3.3,t))*.55*exp(-r*1.1);
  }
  float f=max(t-3.18,0.), fl=exp(-f*3.4)*step(3.18,t);
  col+=vec3(1.,.46,.2)*fl*exp(-r*3.2)*.75;
  col+=vec3(1.,.6,.34)*exp(-pow((r-f*1.25-.05)*13.,2.))*fl*.2*smoothstep(.02,.2,f);
  col+=vec3(.9,.25,.12)*exp(-r*4.6)*.13*cond;
  col=1.-exp(-col*1.35);
  col+=(h(gl_FragCoord.xy+fract(t)*91.)-.5)*.022;
  gl_FragColor=vec4(max(col,0.)+vec3(.016,.013,.014),1.);
}`;

function startGL(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  try { gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); }
  catch (e) { console.warn('Opening: shader unavailable', e); return null; }
  gl.useProgram(p);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(p, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
  const u = (k) => gl.getUniformLocation(p, k); const [uR, uT, uU] = [u('uR'), u('uT'), u('uU')];
  let scale = Math.min(devicePixelRatio || 1, 1.5);
  return {
    draw(t) {
      const w = Math.round(innerWidth * scale), hh = Math.round(innerHeight * scale);
      if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; gl.viewport(0, 0, w, hh); }
      gl.uniform2f(uR, w, hh); gl.uniform1f(uT, t); gl.uniform1f(uU, Math.min(innerHeight * 1.32, innerWidth * 1.05) * scale);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    lighter() { scale = Math.max(0.5, scale * 0.7); },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

export default function Ident({ mode = 'full', onDone }) {
  const cv = useRef(null), word = useRef(null), root = useRef(null);
  const [plain, setPlain] = useState(false);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => { document.documentElement.classList.add('opening'); return () => document.documentElement.classList.remove('opening'); }, []);
  useEffect(() => {
    let raf, finished = false, stop = () => {};
    const still = isStill();
    const from = mode === 'short' ? SHORT_FROM : 0, end = mode === 'short' ? SHORT_END : END;
    const finish = () => {
      if (finished) return; finished = true; cancelAnimationFrame(raf); stop();
      const el = root.current; if (!el || still) return done.current();
      el.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.18)' }], { duration: 620, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' }).finished.then(() => done.current());
    };
    const key = (e) => { if (!['Control', 'Alt', 'Meta', 'Shift'].includes(e.key)) finish(); };
    addEventListener('keydown', key);
    const gl = still ? null : startGL(cv.current);
    if (!gl) { setPlain(true); const id = setTimeout(finish, 1600); return () => { clearTimeout(id); removeEventListener('keydown', key); }; }
    playSting(from).then((s) => { if (finished) s(); else stop = s; });
    const t0 = performance.now(); let prev = t0, slow = 0;
    const frame = (now) => {
      const t = from + Math.max(0, now - t0) / 1000;
      slow = now - prev > 34 ? slow + 1 : Math.max(0, slow - 0.5); prev = now; if (slow > 6) { gl.lighter(); slow = 0; }
      gl.draw(t);
      const w = word.current; if (w) {
        const x = Math.max(0, Math.min(1, (t - 3.3) / 1.15)), e = 1 - (1 - x) ** 4;
        w.style.setProperty('--lit', `${e * 72}%`); w.style.opacity = Math.min(1, x * 3);
        w.style.transform = `translateX(-50%) scale(${1.05 - 0.05 * e})`;
      }
      if (t >= end) finish(); else raf = requestAnimationFrame(frame);
    };
    gl.draw(from); raf = requestAnimationFrame(frame);
    return () => { finished = true; cancelAnimationFrame(raf); removeEventListener('keydown', key); gl.free(); stop(); };
  }, [mode]);
  const skip = () => dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  return (
    <div className={`ident ${plain ? 'plain' : ''}`} ref={root} onClick={skip} role="presentation">
      <canvas ref={cv} />
      {plain && <div className="ident-mark"><Mark size={320} title="Radiant" /></div>}
      <div className="ident-word" ref={word}>RADIANT</div>
    </div>
  );
}
export const openingMode = () => {
  const o = getPrefs().opening; if (o !== 'full') return o;
  try { if (sessionStorage.getItem('radiant.opened')) return 'short'; sessionStorage.setItem('radiant.opened', '1'); } catch { /* storage off */ }
  return 'full';
};
