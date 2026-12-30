/** A box proposal accepted: the ruby burns from the tip up and becomes a heart of flame. The fire is simulated. */
import * as T from "three";
import { beatAt, col, dispose, heartShape, loop, renderer, ruby, still, studio } from "./ruby";

const NX = 192;
const HEAD = `#version 300 es
precision highp float;precision highp sampler2D;out vec4 o;uniform vec2 px;uniform float t,dt,g,flare,burn,beat;uniform sampler2D A,B;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<4;i++){s+=a*n(p);p=m*p;a*=.5;}return s;}
`;
// Every field lives in one texture: xy = velocity (cells per second), z = heat.
const SHADERS = {
// MacCormack advection keeps the thin filaments that plain advection smears away
fwd:`void main(){vec2 uv=gl_FragCoord.xy*px;vec2 v=texture(A,uv).xy;o=texture(A,uv-dt*v*px);}`,
adv:`void main(){vec2 uv=gl_FragCoord.xy*px;vec4 s=texture(A,uv),f=texture(B,uv);vec2 v=s.xy;
 vec4 back=texture(B,uv+dt*v*px);vec4 r=f+.5*(s-back);
 vec2 q=(floor((uv-dt*v*px)/px-.5)+.5)*px;
 vec4 a=texture(A,q),b=texture(A,q+vec2(px.x,0)),c=texture(A,q+vec2(0,px.y)),d=texture(A,q+px);
 o=clamp(r,min(min(a,b),min(c,d)),max(max(a,b),max(c,d)));}`,
force:`float curl(vec2 u){return .5*((texture(A,u+vec2(px.x,0)).y-texture(A,u-vec2(px.x,0)).y)-(texture(A,u+vec2(0,px.y)).x-texture(A,u-vec2(0,px.y)).x));}
void main(){vec2 uv=gl_FragCoord.xy*px;vec4 s=texture(A,uv);vec2 v=s.xy;float T=s.z;
 // vorticity confinement: the curls that make fire look alive
 float c=curl(uv),l=abs(curl(uv-vec2(px.x,0))),r=abs(curl(uv+vec2(px.x,0))),d=abs(curl(uv-vec2(0,px.y))),u=abs(curl(uv+vec2(0,px.y)));
 vec2 gr=.5*vec2(r-l,u-d);gr/=length(gr)+1e-4;v+=dt*7.*vec2(gr.y,-gr.x)*c;
 v.y+=dt*150.*T;
 // air drawn in from the sides, and a restless draught low down
 v.x+=dt*(.5-uv.x)*(8.+70.*smoothstep(.3,.8,uv.y));v.x*=.955;
 v.x+=dt*(n(vec2(uv.x*7.,uv.y*6.-t*2.2))-.5)*360.*smoothstep(.02,.2,T);
 v*=.992;
 // cooling: faster where it is hottest, plus patches that tear tongues apart
 float reach=.42*clamp(1.-(uv.y-.10)/.76,0.,1.)+.02;
 float outside=smoothstep(-.06,.12,abs(uv.x-.5)-reach);
 float patchy=fbm(vec2(uv.x*16.,uv.y*13.-t*3.6));
 T=max(0.,T-dt*(.75+.17*T*T+1.5*smoothstep(.58,.92,uv.y)+1.1*smoothstep(.45,.8,patchy)*smoothstep(.12,.35,uv.y)));
 // the heart's outline is what burns; q is in heart units, matching the 3D heart
 vec2 q=vec2((uv.x-.5)*px.y/px.x,uv.y-.36)/.22+vec2(0,.2);
 float k=pow(q.x*q.x+.006,1./3.);
 float f=q.x*q.x+q.y*q.y-1.-1.08*q.y*k;
 vec2 gf=vec2(2.*q.x-1.08*q.y*(2./3.)*q.x/(k*k),2.*q.y-1.08*k);
 float sd=f/max(length(gf),.35);
 float rim=exp(-pow((sd-.05)/.11,2.));
 float side=mix(.55,1.,smoothstep(-.7,.7,q.y));
 float fuel=smoothstep(.28,.72,fbm(q*2.6-vec2(0,t*2.3))+.14*(n(q*11.+t*5.)-.5));
 side*=1.+.55*exp(-q.x*q.x*2.5)*smoothstep(.2,.8,q.y);
 float heat=rim*step(q.y,mix(-1.3,1.8,burn))*side*(.45+1.25*fuel)*(1.+.5*flare)*g;
 if(heat>T){T=mix(T,heat,min(1.,dt*16.));v.y+=dt*70.*heat;}
 T=max(0.,T-dt*3.5*smoothstep(-.08,-.35,sd));
 if(uv.x<px.x*2.||uv.x>1.-px.x*2.||uv.y<px.y*2.){v=vec2(0);T=0.;}
 T*=smoothstep(1.,.86,uv.y);
 o=vec4(v,T,1);}`,
div:`void main(){vec2 u=gl_FragCoord.xy*px;o=vec4(.5*(texture(A,u+vec2(px.x,0)).x-texture(A,u-vec2(px.x,0)).x+texture(A,u+vec2(0,px.y)).y-texture(A,u-vec2(0,px.y)).y),0,0,1);}`,
jac:`void main(){vec2 u=gl_FragCoord.xy*px;o=vec4((texture(A,u+vec2(px.x,0)).x+texture(A,u-vec2(px.x,0)).x+texture(A,u+vec2(0,px.y)).x+texture(A,u-vec2(0,px.y)).x-texture(B,u).x)*.25,0,0,1);}`,
sub:`void main(){vec2 u=gl_FragCoord.xy*px;vec4 s=texture(A,u);s.xy-=.5*vec2(texture(B,u+vec2(px.x,0)).x-texture(B,u-vec2(px.x,0)).x,texture(B,u+vec2(0,px.y)).x-texture(B,u-vec2(0,px.y)).x);o=s;}`,
show:`uniform vec2 res;
vec3 fire(float T){
 // glowing gas, from dull red through orange and yellow to a pale heart
 vec3 c=vec3(0);
 c+=vec3(.55,.022,.002)*smoothstep(.07,.34,T);
 c+=vec3(.95,.20,.0)*smoothstep(.22,.62,T);
 c+=vec3(.35,.46,.02)*smoothstep(.52,.95,T);
 c+=vec3(.15,.42,.20)*smoothstep(.85,1.35,T);
 c+=vec3(0,.12,.45)*smoothstep(1.2,1.8,T);
 return c;}
void main(){vec2 uv=gl_FragCoord.xy/res;
 // fine flicker below the size of a simulation cell
 vec2 w=vec2(fbm(uv*vec2(38.,26.)-vec2(0,t*5.))-.5,fbm(uv*vec2(34.,24.)-vec2(3.,t*5.6))-.5);
 float T=texture(A,uv+w*px*3.4).z*.95;
 float fold=fbm(vec2(uv.x*17.,uv.y*7.5-t*3.2)+w*3.);
 T*=(.48+1.05*fold)*(1.-.3*smoothstep(.5,.9,uv.y));
 vec3 c=fire(T)*1.05;
 float glow=0.;for(int i=0;i<16;i++){float a=float(i)*2.399,r=.014+.13*float(i)/16.;glow+=texture(A,uv+vec2(cos(a),sin(a)*res.x/res.y)*r).z;}
 glow/=16.;c+=vec3(.42,.10,.012)*glow*(1.+.6*flare);
 // embers carried up by the draught
 vec2 p=vec2((uv.x-.5)*res.x/res.y,uv.y);
 for(int i=0;i<28;i++){float k=float(i),s=h(vec2(k,7.));float life=fract(t*(.26+.4*s)+h(vec2(k,2.)));
  vec2 q=vec2((h(vec2(k,4.))-.5)*.5+sin(life*9.+k)*.045*life+(s-.5)*.3*life,.17+life*(.5+.35*s));
  vec2 dv=p-q;float e=exp(-length(dv*vec2(1.,.4))*560.)*(1.-life)*(1.-life);
  c+=vec3(2.8,1.15,.2)*e*g*step(.4,h(vec2(k,9.))-flare*.6);}
 // the same outline as the 3D heart, filled with living flame
 vec2 q=vec2((uv.x-.5)*res.x/res.y,uv.y-.36)/(.2156*(1.+beat))+vec2(0,.2);
 float k=pow(q.x*q.x+.006,1./3.);
 float fq=q.x*q.x+q.y*q.y-1.-1.08*q.y*k;
 vec2 gf=vec2(2.*q.x-1.08*q.y*(2./3.)*q.x/(k*k),2.*q.y-1.08*k);
 float sd=fq/max(length(gf),.35);
 float edge=sd+(fbm(q*6.-vec2(0,t*3.))-.5)*.07;
 float inside=smoothstep(.035,-.025,edge);
 float line=mix(-1.3,1.8,burn),nf=q.y+(fbm(q*3.5+vec2(0,t*.6))-.5)*.55;
 float burnt=smoothstep(line+.05,line-.05,nf)*step(.001,burn);
 vec2 wq=vec2(fbm(q*2.1-vec2(0,t*1.5)),fbm(q*2.1+vec2(4.3,-t*1.9)))-.5;
 float tex=fbm(vec2(q.x*2.9,q.y*2.-t*2.3)+wq*3.2);
 float heatIn=.34+1.05*smoothstep(.22,.78,tex)+.34*exp(-pow((sd+.09)/.17,2.))-.16*smoothstep(0.,1.2,q.y);
 c*=1.-.92*inside*burnt;
 c=mix(c,fire(heatIn)*1.05,inside*burnt);
 // the burning front that eats the ruby
 c+=vec3(2.2,1.0,.2)*exp(-pow((nf-line)/.09,2.))*inside*step(.001,burn)*(1.-smoothstep(.85,1.,burn));
 c+=vec3(.55,.14,.015)*exp(-max(sd,0.)*5.)*(1.-inside)*burnt*(.8+.4*flare);
 c=1.-exp(-c*1.5);
 float ex=smoothstep(0.,.13,min(uv.x,1.-uv.x))*smoothstep(0.,.05,uv.y)*smoothstep(1.,.9,uv.y);
 vec3 bg=vec3(0);
 o=vec4(bg+c*ex*(1.-bg)+(h(gl_FragCoord.xy+t)-.5)/255.,1);}`};

/** Null when this browser cannot do float render targets; the page then shows the result without the show. */
export function fireScene(host: HTMLElement) {
  const W = host.clientWidth || 340, H = host.clientHeight || 400, NY = Math.round((NX * H) / W);
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false });
  if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;

  // The ruby below, the fire above it: black adds nothing on "screen".
  const R = renderer(host, W, H), under = R.domElement;
  const S = new T.Scene(), half = 1 / 0.22 / 2, C = new T.OrthographicCamera((-half * W) / H, (half * W) / H, half, -half, 0.1, 40);
  C.position.set(0, 0.636, 9);
  studio(R, S);
  const heart = new T.Mesh(heartShape(), ruby());
  const ember = new T.PointLight(0xff7a20, 0, 12);
  ember.position.set(0, 1.6, 1.4);
  S.add(heart, ember);

  const dpr = Math.min(window.devicePixelRatio, 1.5);
  canvas.width = W * dpr; canvas.height = H * dpr;
  for (const c of [under, canvas]) Object.assign(c.style, { position: "absolute", left: "0", top: "0", width: "100%", height: "100%" });
  canvas.style.mixBlendMode = "screen";
  host.appendChild(canvas);

  const shader = (kind: number, source: string) => {
    const made = gl.createShader(kind)!;
    gl.shaderSource(made, source);
    gl.compileShader(made);
    return made;
  };
  const vertex = shader(gl.VERTEX_SHADER, "#version 300 es\nlayout(location=0) in vec2 a;void main(){gl_Position=vec4(a,0,1);}");
  const program = (source: string) => {
    const p = gl.createProgram()!;
    gl.attachShader(p, vertex);
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, HEAD + source));
    gl.linkProgram(p);
    const u = Object.fromEntries(["px", "t", "dt", "g", "flare", "burn", "beat", "A", "B", "res"].map((n) => [n, gl.getUniformLocation(p, n)]));
    return { p, u };
  };
  const P = Object.fromEntries(Object.entries(SHADERS).map(([k, source]) => [k, program(source)])) as Record<keyof typeof SHADERS, ReturnType<typeof program>>;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const field = () => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, NX, NY, 0, gl.RGBA, gl.HALF_FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const buffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, buffer };
  };
  type Field = ReturnType<typeof field>;
  let state = field(), spare = field(), pressure = field(), pressure2 = field();
  const forward = field(), divergence = field();

  let time = 0, grow = 0, flare = 0, burn = 0, beat = 0;
  const run = (k: keyof typeof SHADERS, out: Field | null, a: Field, b?: Field) => {
    const { p, u } = P[k];
    gl.useProgram(p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out && out.buffer);
    gl.viewport(0, 0, out ? NX : canvas.width, out ? NY : canvas.height);
    gl.uniform2f(u.px!, 1 / NX, 1 / NY);
    gl.uniform1f(u.t!, time); gl.uniform1f(u.dt!, 1 / 60); gl.uniform1f(u.g!, grow);
    gl.uniform1f(u.flare!, flare); gl.uniform1f(u.burn!, burn); gl.uniform1f(u.beat!, beat);
    gl.uniform2f(u.res!, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1i(u.A!, 0);
    if (b) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform1i(u.B!, 1); }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const step = () => {
    time += 1 / 60;
    const since = Math.max(0, time - 1.4), k = Math.min(1, since / 1.5), m = time % 1.3;
    burn = k * k * (3 - 2 * k);
    beat = 0.04 * beatAt(m, 0.2) + 0.028 * beatAt(m, 0.46);
    grow = since === 0 ? 0.04 : Math.min(1, 0.04 + 0.96 * (1 - Math.exp(-since * 2.2)));
    flare = since === 0 ? 0 : Math.exp(-Math.pow((since - 0.6) * 2.6, 2));
    run("fwd", forward, state);
    run("adv", spare, state, forward);
    run("force", state, spare);
    run("div", divergence, state);
    for (let i = 0; i < 22; i++) { run("jac", pressure2, pressure, divergence); [pressure, pressure2] = [pressure2, pressure]; }
    run("sub", spare, state, pressure);
    [state, spare] = [spare, state];
  };

  const draw = () => {
    run("show", null, state);
    // The ruby is cut away from the tip up, along the burning front.
    const front = ((-1.5 + 3.1 * burn) * 0.2156 + 0.36) * 100;
    const mask = burn > 0 ? `linear-gradient(to top, transparent ${(front - 3).toFixed(1)}%, #000 ${(front + 3).toFixed(1)}%)` : "none";
    under.style.maskImage = mask;
    under.style.setProperty("-webkit-mask-image", mask);
    under.style.opacity = String(1 - Math.max(0, (burn - 0.85) / 0.15));
    heart.scale.setScalar(0.98 * (1 + beat));
    heart.rotation.y = Math.sin(time * 0.7) * 0.18 * (1 - Math.min(1, burn * 3));
    ember.intensity = grow * (0.9 + 0.35 * Math.sin(time * 13) * Math.sin(time * 7.3)) + flare * 1.6;
    ember.color.copy(col(0xff7a20));
    R.render(S, C);
  };

  const reset = () => {
    time = 0; burn = 0;
    for (const f of [state, spare, forward, pressure, pressure2, divergence]) { gl.bindFramebuffer(gl.FRAMEBUFFER, f.buffer); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  };

  let stop = () => {};
  return {
    /** From the ruby, or (already seen) already alight. `revealed` fires when the result may show. */
    play(fresh: boolean, revealed: () => void) {
      stop();
      reset();
      const calm = still();
      if (calm || !fresh) for (let i = 0; i < 270; i++) step();
      let told = false, owed = 0;
      const frame = (dt: number) => {
        owed = Math.min(owed + dt, 3 / 60);
        while (owed >= 1 / 60) { step(); owed -= 1 / 60; }
        draw();
        if (!told && time > 3) { told = true; revealed(); }
      };
      frame(0);
      stop = calm ? () => {} : loop(host, frame);
    },
    dispose() {
      stop();
      dispose(R, S);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
