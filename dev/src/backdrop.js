// The living backdrop: relights one picture of a house from the real state of the home.
// Draws a frame only while something is changing, then goes idle.

const VERT = `#version 300 es
in vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex, uOn;
uniform vec2 uRes; uniform vec4 uRect;
uniform float uElev, uCloud, uBlur, uRoof, uGarage, uPorch, uDim, uTime, uPrecip, uWet, uMode, uHasOn, uShot;
uniform float uWin[6];
uniform vec3 uCol[6]; uniform int uN;
uniform vec3 uTint, uGlow; uniform float uDeep;
out vec4 o;

float h21(vec2 p){ p=fract(p*vec2(234.34,435.345)); p+=dot(p,p+34.23); return fract(p.x*p.y); }
float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s; }

vec3 k4(float e, vec3 n, vec3 d, vec3 g, vec3 y){
  vec3 c=mix(n,d,smoothstep(-15.,-5.,e)); c=mix(c,g,smoothstep(-4.,3.,e)); return mix(c,y,smoothstep(4.,18.,e)); }

vec3 sky(vec2 uv, float t){            // t: 0 at the horizon, 1 at the top of the screen
  float e=uElev;
  vec3 hi=k4(e,vec3(.020,.038,.085),vec3(.105,.290,.520),vec3(.200,.400,.620),vec3(.130,.360,.640));
  vec3 md=k4(e,vec3(.045,.080,.165),vec3(.400,.490,.640),vec3(.560,.640,.720),vec3(.330,.560,.780));
  vec3 lo=k4(e,vec3(.095,.130,.225),vec3(.800,.640,.610),vec3(.940,.740,.560),vec3(.640,.780,.880));
  vec3 c=mix(lo,md,smoothstep(0.,.36,t)); c=mix(c,hi,smoothstep(.22,1.,t));
  float day=smoothstep(-8.,8.,e), night=1.-smoothstep(-14.,-5.,e);
  vec2 q=vec2(uv.x*1.5,t*4.6)+vec2(uTime*.004,0.);
  float f=fbm(q+vec2(fbm(q*.7)*.9,0.));
  float cv=smoothstep(.62-uCloud*.42,.95-uCloud*.30,f);
  vec3 cl=k4(e,vec3(.075,.095,.150),vec3(.640,.540,.610),vec3(.980,.800,.680),vec3(.930,.950,.970));
  cl=mix(cl,cl*.62+.05*day,uCloud*uCloud*.8);
  vec3 grey=mix(vec3(.060,.075,.110),vec3(.520,.580,.640),day)*mix(.72,1.08,1.-t);
  c=mix(c,grey,smoothstep(.45,1.,uCloud)*.82);
  c=mix(c,cl,cv*mix(.42,.72,uCloud)*smoothstep(-.02,.16,t));
  if(night>.01 && uBlur<.6){ vec2 g=gl_FragCoord.xy/2.6; vec2 id=floor(g); float r=h21(id);
    float s=step(.9966,r)*smoothstep(.55,.05,length(fract(g)-.5)); c+=s*night*(1.-cv)*(1.-uCloud)*(.25+.75*h21(id+7.))*smoothstep(.1,.4,t)*(1.-uBlur*1.6); }
  return c;
}
// The home's color, at the same brightness. The sky takes the tint, with a glowing horizon (evergreen and brass unless the home picked another). A house keeps its own colors: walls only lose the blue cast, and take the tint once they are blurred behind a page.
vec3 brandSky(vec3 c){
  float l=dot(c,vec3(.3,.59,.11)), day=smoothstep(-2.,12.,uElev), cool=smoothstep(-.02,.07,(c.b-c.r)/(l+.12)), pink=smoothstep(-.10,.10,(c.b-c.g)/(l+.05))*(1.-cool);
  c=mix(c,l*uGlow,pink*.8); vec3 g=l*mix(uTint,mix(vec3(1.),uTint,.2),smoothstep(.25,.85,l));
  float far=smoothstep(0.,.6,uBlur); return mix(c,g,cool*mix(1.,mix(.72,1.,far),day))*mix(uDeep,1.,day*(1.-far)); }
vec3 brand(vec3 c){
  float l=dot(c,vec3(.3,.59,.11)), day=smoothstep(-2.,12.,uElev), far=smoothstep(0.,.6,uBlur), k=(c.b-c.r)/(l+.06), cool=smoothstep(.0,.14,k);
  vec3 g=l*mix(vec3(.95,1.02,.99),uTint,max(far,smoothstep(.55,1.05,k)));
  return mix(c,g,cool*mix(1.,mix(.45,1.,far),day))*mix(1.,uDeep,far); }
const vec2 TS=vec2(2800.,1748.);
vec3 tap(vec2 uv, vec2 q, float lod){
  vec2 inset=vec2(exp2(lod)*.75+.5)/TS*2.; uv=clamp(uv,inset,1.-inset);
  return textureLod(uTex,(uv+q)*.5,lod).rgb; }
vec3 blurTap(vec2 uv, vec2 q, float b){
  if(b<.02) return tap(uv,q,0.);
  vec3 s=vec3(0.); float r=b*.034, l=1.+b*3.;
  for(int i=0;i<18;i++){ float a=float(i)*2.39996, d=sqrt((float(i)+.5)/18.); s+=tap(uv+vec2(cos(a),sin(a)*1.6)*d*r,q,l); }
  return s/18.; }
float rc(vec2 p, vec4 r, float s){ vec2 a=smoothstep(r.xy-s,r.xy+s,p)*(1.-smoothstep(r.zw-s,r.zw+s,p)); return a.x*a.y; }

vec3 roofCol(float x){            // colour pattern along the roofline, three bulbs to a colour
  if(uN<=1) return uCol[0];
  float s=x/46.; int i=int(floor(s))%uN, j=(i+1)%uN; float f=smoothstep(.32,.68,fract(s));
  return mix(uCol[i],uCol[j],f); }

void main(){
  vec2 px=vec2(gl_FragCoord.x,uRes.y-gl_FragCoord.y);
  vec2 uv=(px-uRect.xy)/uRect.zw;
  float hor=uRect.y+uRect.w*.60;
  float t=clamp((hor-px.y)/max(hor,1.),0.,1.);
  vec3 c=brandSky(sky(vec2(px.x/uRes.y,px.y/uRes.y),t));
  float day=smoothstep(-6.,10.,uElev), night=1.-smoothstep(-13.,-4.,uElev);

  if(uMode<.5){
    vec2 raw=uv; if(uv.x<.028){ float q=.028-uv.x; uv.x=.028+.062-abs(mod(q,.124)-.062); } if(uv.x>1.) uv.x=1.-(.03-abs(mod(uv.x-1.,.06)-.03));
    vec2 P=uv*vec2(1500.,937.);
    vec2 S=uv;
    // garage door slides up out of the way
    vec4 G=vec4(985.,637.,1241.,781.); float gd=rc(P,G,1.2), open=0.;
    if(uGarage>.001){ float lift=uGarage*(G.w-G.y); if(P.y+lift>G.w) open=gd; else if(gd>.5) S.y+=lift/937.; }
    vec2 cu=clamp(S,0.,1.);
    float bb=max(uBlur,smoothstep(.93,1.02,uv.y)*.55); cu.y=min(cu.y,.97); vec3 a=blurTap(cu,vec2(0.),bb);
    float fg=blurTap(cu,vec2(0.,1.),uBlur).r; if(uv.y>1.) fg=1.; if(uv.y<0.) fg=0.;
    float gl=blurTap(clamp(uv,0.,1.),vec2(1.,0.),uBlur).r*step(uv.y,1.)*step(0.,uv.y);
    float bl=tap(clamp(uv,0.,1.),vec2(1.,1.),1.).r*step(uv.y,1.)*step(0.,uv.y);
    float sf=1.4+uBlur*26.;
    P=vec2(P.x,S.y*937.);
    float w0=rc(P,vec4(300.,432.,444.,546.),sf), w1=rc(P,vec4(267.,617.,477.,745.),sf),
          w2=rc(P,vec4(598.5,474.5,682.,553.5),sf), w3=rc(P,vec4(763.,481.,841.,558.),sf),
          w4=max(rc(P,vec4(726.,632.,745.,726.),sf),rc(P,vec4(760.,632.,850.,726.),sf)),
          w5=max(rc(P,vec4(670.,650.,684.,741.),sf),rc(P,vec4(985.,640.,1237.,667.),sf));
    float lu=dot(a,vec3(.3,.59,.11));
    float warm=smoothstep(.10,.30,lu);
    float win=w0+w1+w2+w3+w4+w5*warm;
    float lit=w0*uWin[0]+w1*uWin[1]+w2*uWin[2]+w3*uWin[3]+w4*uWin[4]+w5*warm*uWin[5];
    float pr=max(max(smoothstep(78.,8.,distance(P,vec2(615.,664.))),smoothstep(70.,8.,distance(P,vec2(957.,668.)))),smoothstep(70.,8.,distance(P,vec2(1279.,669.))));
    pr*=1.-min(win,1.);
    // surfaces under dusk light
    vec3 dusk=a;
    vec3 cool=vec3(lu)*vec3(.80,.90,1.16);
    vec3 noPorch=mix(a,min(a,cool*.42),pr*smoothstep(.06,.22,a.r-a.b+.06));
    dusk=mix(noPorch,a,uPorch);
    // daylight: lift the blue cast and open the exposure
    vec3 dy=pow(max(noPorch,0.),vec3(.86))*vec3(2.35,2.12,1.72); dy=dy/(1.+dy*.42)*1.16;
    dy=mix(dy,vec3(dot(dy,vec3(.3,.59,.11))),uCloud*.35)*mix(1.,.80,uCloud);
    vec3 nt=mix(noPorch,a,uPorch); nt=mix(nt*vec3(.34,.42,.58),a,uPorch*pr*.85);
    vec3 s=mix(dusk,dy,day); s=mix(s,nt,night);
    // golden hour warmth
    s*=mix(vec3(1.),vec3(1.12,1.0,.86),smoothstep(-3.,3.,uElev)*(1.-smoothstep(5.,14.,uElev))*(1.-uCloud));
    // windows: lit rooms glow, dark rooms reflect the sky
    vec3 refl=mix(vec3(.030,.042,.062),vec3(.26,.34,.41),day)*(.65+.5*smoothstep(740.,440.,P.y))+lu*mix(.05,.10,day);
    vec3 glow=a*mix(1.06,1.0,day)*mix(1.,.92,day);
    s=mix(s,mix(refl,glow,clamp(lit/max(win,.001),0.,1.)),min(win,1.));
    if(open>0.){ float gy=(px.y-uRect.y)/uRect.w*937.; float k=(gy-G.y)/(G.w-G.y);
      vec3 in_=mix(vec3(.80,.66,.47),vec3(.42,.33,.24),smoothstep(0.,.75,k)); in_=mix(in_,vec3(.36,.34,.32),smoothstep(.74,.78,k));
      in_*=mix(.8,1.,day)*(1.-.45*smoothstep(.0,.10,1.-k)*0.); s=mix(s,in_,open); }
    // lawn runs on below the picture
    float dn=smoothstep(.90,1.55,uv.y); vec3 deep=mix(mix(vec3(.044,.070,.074),vec3(.022,.034,.044),night),vec3(.105,.170,.115),day);
    s=mix(s,deep,dn);
    c=mix(c,brand(s),fg);
    // roofline lighting, in the colour the real lights are set to
    float bulb=smoothstep(.72,.95,gl); vec3 av=vec3(0.); for(int i=0;i<6;i++) if(i<uN) av+=uCol[i]; av/=float(max(uN,1));
    vec3 rc_=mix(mix(roofCol(uv.x*1500.),av,.55),roofCol(uv.x*1500.),smoothstep(.42,.8,gl));
    float gv=uRoof*mix(1.,.34,day);
    vec3 add=rc_*gl*1.02+mix(rc_,vec3(1.),.62)*bulb*.55+rc_*bl*.10*(1.-day);
    c=1.-(1.-clamp(c,0.,1.))*(1.-clamp(add*gv,0.,1.));
    c+=vec3(1.,.72,.42)*(w0*uWin[0]+w1*uWin[1]+w4*uWin[4])*0.02*night;
  } else {
    // the customer's own photo, with an optional lights-on version
    // Below the photo the ground carries on: a mirrored strip that slides out of focus, never the last row of pixels repeated.
    float under=max(uv.y-1.,0.), fall=smoothstep(.90,1.06,uv.y); vec2 cu=vec2(uv.x,uv.y>1.?1.-.05*(1.-exp(-under/.05)):uv.y);
    vec2 rad=max(vec2(uBlur*.03),fall*vec2(.15+.12*smoothstep(0.,.2,under),.030)); float l=max(uBlur*4.5,fall*4.6+smoothstep(0.,.16,under)*1.5); vec3 a=vec3(0.),b=vec3(0.);
    for(int i=0;i<16;i++){ float an=float(i)*2.39996,d=sqrt((float(i)+.5)/16.); vec2 q=cu+vec2(cos(an),sin(an))*d*rad; q=clamp(1.-abs(1.-abs(q)),.002,.998);
      a+=textureLod(uTex,q,l).rgb; b+=textureLod(uOn,q,l).rgb; } a/=16.; b/=16.; if(uHasOn>1.5) b*=1.-fall;
    float pair=uHasOn>.5&&uHasOn<1.5?1.:0., traced=uHasOn>1.5?1.:0.;
    vec3 s=mix(a,b,pair*uRoof);
    // a daytime photo is darkened toward evening; a dusk photo is opened up a little at noon
    float eve=1.-smoothstep(-6.,7.,uElev);
    vec3 dsk=mix(s,s*vec3(.50,.53,.70),uShot*eve); s=mix(mix(s*mix(1.,1.28,day),s,uShot),dsk,uShot);
    vec3 ng=mix(a*vec3(.42,.47,.60),a*vec3(.20,.25,.40),uShot);
    vec3 nt=mix(ng,b*vec3(.86,.88,.95),pair*uRoof); s=mix(s,nt,night*.9);
    s=brand(s);
    if(traced>.5){ float bulb=smoothstep(.70,.95,b.r); vec3 av=vec3(0.); for(int i=0;i<6;i++) if(i<uN) av+=uCol[i]; av/=float(max(uN,1));
      vec3 pc=roofCol(uv.x*1500.); vec3 rc_=mix(mix(pc,av,.55),pc,smoothstep(.42,.8,b.r)); float gv=uRoof*mix(1.,.30,day);
      vec3 add=rc_*b.r*(.35+.75*sqrt(clamp(a,0.,1.)))+mix(rc_,vec3(1.),.62)*bulb*.6+rc_*b.g*.16*(1.-day);
      s=1.-(1.-clamp(s,0.,1.))*(1.-clamp(add*gv,0.,1.)); }
    vec3 gr=textureLod(uTex,vec2(.5,.93),8.).rgb; gr/=max(dot(gr,vec3(.3,.59,.11)),.08); // the ground's own tint, for the dark it settles into
    s=mix(s,vec3(.035,.05,.055)*mix(vec3(1.),clamp(gr,.6,1.5),.45)*(1.+day),smoothstep(-.02,.46,uv.y-.92)*.97);
    float top=smoothstep(0.,.18,uv.y); c=mix(c,s,top);
  }
  if(uPrecip>.5 && uBlur<.9){ float A=(1.-uBlur)*uWet; vec2 q=px/uRes.y;
    if(uPrecip<1.5){ for(int i=0;i<3;i++){ float z=1.+float(i)*.7; vec2 r=q*vec2(70.,5.)*z; r.x+=q.y*7.*z; r.y-=uTime*(2.6+z); vec2 id=floor(r); float n=h21(id+z*13.);
        c+=step(.93,n)*smoothstep(.5,.1,abs(fract(r.x)-.5))*smoothstep(0.,.5,fract(r.y))*smoothstep(1.,.6,fract(r.y))*.055*A; } }
    else { for(int i=0;i<4;i++){ float z=1.+float(i)*.62; vec2 r=q*9.*z; r.y-=uTime*(.30+.10*z); r.x+=sin(uTime*.35+float(i)*2.+q.y*3.)*.35; vec2 id=floor(r); float n=h21(id+z*31.);
        vec2 of=vec2(fract(n*17.3),fract(n*91.7))*.7+.15; c+=step(.66,n)*smoothstep(.075,.012,length(fract(r)-of))*.50*A; } } }
  c*=1.-uDim;
  c+=(h21(gl_FragCoord.xy+fract(uTime))-.5)/255.*1.6;
  o=vec4(c,1.);
}`;

const ease = (a, b, k) => a + (b - a) * k;

// Turns a traced roofline into light: red holds bulbs and the wash on the wall below, green the haze.
export function glowMask(lines, w, asp) {
  const h = Math.round(w / asp), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.globalCompositeOperation = 'lighter';
  const gap = w * .0105, R = w * .040, spr = document.createElement('canvas'); spr.width = spr.height = 128; const q = spr.getContext('2d'), g = q.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,0,0,.30)'); g.addColorStop(.35, 'rgba(255,0,0,.12)'); g.addColorStop(1, 'rgba(255,0,0,0)'); q.fillStyle = g; q.fillRect(0, 0, 128, 128);
  for (const l of lines) { let carry = 0; const X = l.map((q) => q[0] * w), x0 = Math.min(...X) - w * .003, x1 = Math.max(...X) + w * .003; for (let i = 1; i < l.length; i++) { const [ax, ay] = [l[i - 1][0] * w, l[i - 1][1] * h], [bx, by] = [l[i][0] * w, l[i][1] * h], d = Math.hypot(bx - ax, by - ay) || 1; let t = carry;
    for (; t <= d; t += gap) { const px = ax + (bx - ax) * t / d, py = ay + (by - ay) * t / d; x.save(); x.beginPath(); x.rect(x0, py - w * .002, x1 - x0, R * 3); x.clip(); x.drawImage(spr, px - R * .9, py - R * 1.25, R * 1.8, R * 3); x.restore(); x.fillStyle = '#c00'; x.beginPath(); x.arc(px, py, w * .0021, 0, 7); x.fill(); x.fillStyle = '#f00'; x.beginPath(); x.arc(px, py, w * .0014, 0, 7); x.fill(); } carry = t - d; }
    x.save(); x.filter = `blur(${w * .018}px)`; x.strokeStyle = '#0f0'; x.lineWidth = w * .022; x.lineJoin = x.lineCap = 'round'; x.beginPath(); l.forEach((p, i) => x[i ? 'lineTo' : 'moveTo'](p[0] * w, p[1] * h)); x.stroke(); x.restore(); }
  return c;
}

// Where a home photo sits on a screen. (x, y) is the spot in the photo to feature, z the zoom.
export function placePhoto(w, h, asp, wide, { x = .5, y = .5, z = 1 } = {}) {
  const iw = Math.max(w, (wide ? h * .86 : h * .30) * asp) * z, ih = iw / asp, ty = wide ? h * .36 : h * .335;
  const top = ty - y * ih; return [Math.min(0, Math.max(w - iw, w * .5 - x * iw)), Math.min(wide ? h * .1 : h * .22, Math.max(h * .47 - ih, top)), iw];
}

export class Backdrop {
  constructor(canvas, assetBase) {
    this.c = canvas; this.base = assetBase; this.anim = false; this.fps = 24; this.maxPx = 1.5e6;
    this.cur = null; this.t0 = performance.now();
    this.target = { elev: -5, cloud: .2, blur: 0, roof: 0, garage: 0, porch: 1, dim: 0, wet: 0, win: [0, 0, 0, 0, 0, 0], col: [[1, .8, .55]] };
    this.precip = 0; this.mode = 0; this.hasOn = 0; this.ready = false;
    this._lost = (e) => { e.preventDefault(); this.ready = false; };
    this._rest = () => this.init();
    canvas.addEventListener('webglcontextlost', this._lost); canvas.addEventListener('webglcontextrestored', this._rest);
    this.init();
  }
  init() {
    const gl = this.gl = this.c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
    if (!gl) { this.failed = true; return; }
    const mk = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn('faraday backdrop', gl.getShaderInfoLog(x)); return x; };
    const pr = this.pr = gl.createProgram(); gl.attachShader(pr, mk(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, mk(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { this.failed = true; return; }
    gl.useProgram(pr); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const l = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
    this.u = new Proxy({}, { get: (o, k) => (o[k] ??= gl.getUniformLocation(pr, k)) });
    this.blank = this.tex(null, 1); this.load(this.photo || {});
  }
  tex(img, unit) {
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (img) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0]));
    return t;
  }
  async load({ off, on, lines, shot } = {}) {
    this.photo = { off, on, lines, shot }; const key = this._key = {};
    const get = async (src) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.src = src; await i.decode(); return i; };
    const fit = (i) => { const m = Math.min(1, 2048 / Math.max(i.naturalWidth, i.naturalHeight)); if (m === 1) return i; const c = document.createElement('canvas'); c.width = i.naturalWidth * m; c.height = i.naturalHeight * m; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return c; };
    try {
      let a, b; if (off) { a = await get(off); b = on ? await get(on).catch(() => null) : null; } else a = await get(this.base);
      if (this._key !== key || this.gl.isContextLost()) return;
      this.aspect = a.naturalWidth / a.naturalHeight; this.mode = off ? 1 : 0; this.shot = shot === 'day' ? 1 : 0; const tr = off && lines?.some((l) => l.length > 1); if (tr) b = glowMask(lines, Math.min(1600, a.naturalWidth), this.aspect); this.hasOn = tr ? 2 : b ? 1 : 0;
      this.tex(off ? fit(a) : a, 0); this.tex(b ? (tr ? b : fit(b)) : null, 1); this.ready = true; this.resize(); this.kick(); this.c.classList.add('ready');
    } catch (e) { if (off) this.load({}); else this.failed = true; }
  }
  layout(fn) { this.layoutFn = fn; this.resize(); }
  resize() {
    const w = this.c.clientWidth, h = this.c.clientHeight; if (!w || !h || !this.gl) return;
    let r = Math.min(devicePixelRatio || 1, 2); r = Math.min(r, Math.sqrt(this.maxPx / (w * h)));
    const W = Math.round(w * r), H = Math.round(h * r); if (this.c.width !== W || this.c.height !== H) { this.c.width = W; this.c.height = H; }
    const [x, y, iw] = this.layoutFn ? this.layoutFn(w, h, this.mode ? this.aspect : 1.6) : [0, 0, w];
    this.rect = [x * r, y * r, iw * r, iw * r / (this.mode ? this.aspect : 1500 / 937)]; this.kick();
  }
  set(s) { Object.assign(this.target, s); if (!this.cur) this.cur = structuredClone(this.target); this.kick(); }
  kick() { if (!this.raf && this.ready) { this.last = 0; this.raf = requestAnimationFrame((t) => this.tick(t)); } }
  tick(t) {
    this.raf = 0; if (!this.ready || !this.c.isConnected || document.hidden) return;
    const moving = this._move(this.last ? Math.min(.1, (t - this.last) / 1000) : .016);
    const wx = this.precip && this.anim && this.cur.blur < .9;
    if (moving || !this.last || (wx && t - (this.drawn || 0) > 1000 / this.fps - 3)) { this.draw(t); this.drawn = t; }
    this.last = t; if (moving || wx) this.raf = requestAnimationFrame((q) => this.tick(q));
  }
  _move(dt) {
    const c = this.cur ??= structuredClone(this.target), g = this.target; let mv = false; const k = this.still ? 1 : 1 - Math.exp(-dt * 5.5), kb = this.still ? 1 : 1 - Math.exp(-dt * 9);
    for (const n of ['elev', 'cloud', 'blur', 'roof', 'garage', 'porch', 'dim', 'wet', 'deep']) { const d = Math.abs(g[n] - c[n]); if (d > (n === 'elev' ? .02 : .003)) { c[n] = ease(c[n], g[n], n === 'blur' ? kb : k); mv = true; } else c[n] = g[n]; }
    for (let i = 0; i < 6; i++) { if (Math.abs(g.win[i] - c.win[i]) > .004) { c.win[i] = ease(c.win[i], g.win[i], k); mv = true; } else c.win[i] = g.win[i]; }
    for (const n of ['tint', 'glow']) for (let j = 0; j < 3; j++) if (Math.abs(g[n][j] - c[n][j]) > .004) { c[n][j] = ease(c[n][j], g[n][j], k); mv = true; } else c[n][j] = g[n][j];
    while (c.col.length < g.col.length) c.col.push([...c.col[c.col.length % Math.max(1, c.col.length)] || [1, 1, 1]]); if (c.col.length > g.col.length) c.col.length = g.col.length;
    g.col.forEach((q, i) => { for (let j = 0; j < 3; j++) if (Math.abs(q[j] - c.col[i][j]) > .004) { c.col[i][j] = ease(c.col[i][j], q[j], k); mv = true; } else c.col[i][j] = q[j]; });
    return mv;
  }
  draw(t) {
    const gl = this.gl, u = this.u, c = this.cur; if (gl.isContextLost()) return;
    gl.viewport(0, 0, this.c.width, this.c.height); gl.uniform1i(u.uTex, 0); gl.uniform1i(u.uOn, 1);
    gl.uniform2f(u.uRes, this.c.width, this.c.height); gl.uniform4fv(u.uRect, this.rect);
    for (const [n, v] of [['uElev', c.elev], ['uCloud', c.cloud], ['uBlur', c.blur], ['uRoof', c.roof], ['uGarage', c.garage], ['uPorch', c.porch], ['uDim', c.dim], ['uWet', c.wet], ['uDeep', c.deep], ['uTime', (t - this.t0) / 1000 + 40], ['uPrecip', this.precip], ['uMode', this.mode], ['uHasOn', this.hasOn], ['uShot', this.shot || 0]]) gl.uniform1f(u[n], v);
    gl.uniform1fv(gl.getUniformLocation(this.pr, 'uWin'), c.win); const f = new Float32Array(18); c.col.slice(0, 6).forEach((q, i) => f.set(q, i * 3));
    gl.uniform3fv(gl.getUniformLocation(this.pr, 'uCol'), f); gl.uniform3fv(u.uTint, c.tint); gl.uniform3fv(u.uGlow, c.glow); gl.uniform1i(u.uN, Math.min(6, c.col.length)); gl.drawArrays(gl.TRIANGLES, 0, 3); this.onDraw?.();
  }
  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; this.ready = false; this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
