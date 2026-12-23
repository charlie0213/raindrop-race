'use strict';
const gl = glc.getContext('webgl2', {
  antialias: false,
  alpha: false,
  depth: false,
  stencil: false,
  powerPreference: 'high-performance',
});
const fullscreen = `#version 300 es
out vec2 uv;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0,1);
}`;
const common = `
float hash21(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float valueNoise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),
             mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);
}
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float sat(float x){return clamp(x,0.,1.);}
`;
// The dynamic menisci have their own bounded draw calls. A fragment only
// pays for drops covering it, even in a traffic splash.
const streamVS = `#version 300 es
uniform vec2 world;
uniform vec4 axis;
uniform vec2 radii;
out vec2 pos;
void main(){
  vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);
  float b=max(radii.x,radii.y)+4.;
  pos=mix(min(axis.xy,axis.zw)-b,max(axis.xy,axis.zw)+b,c);
  gl_Position=vec4(2.*pos/world-1.,0.,1.);
}`;
const streamFS =
  `#version 300 es
precision highp float;
in vec2 pos;
uniform vec4 axis;
uniform vec2 radii;
uniform float phase,pixel;
out vec4 o;
` +
  common +
  `
void main(){
  vec2 ba=axis.zw-axis.xy;
  float L=max(.01,length(ba)),r=radii.x,b=radii.y;
  vec2 dir=L>.011?ba/L:vec2(0,-1),across=vec2(-dir.y,dir.x);
  vec2 d=pos-axis.xy;
  float a=dot(d,dir),x=dot(d,across);
  float t=clamp(a/L,0.,1.);
  float run=smoothstep(.5,2.,L/r);
  float bend=(valueNoise(pos*.095+phase)-.5)*min(1.6,r*.19);
  x+=bend+sin(t*3.14159)*run*sin(phase+.05*a)*1.1;
  // Envelope of spheres with a receding contact line and a thin uphill tail.
  float slope=clamp((r-b)/L,0.,.96);
  float h=clamp((a-abs(x)*slope/sqrt(max(.01,1.-slope*slope)))/L,0.,1.);
  float rr=mix(r,b,h);
  vec2 rel=vec2(x,a-h*L);
  float sd=length(rel)-rr;
  float cov=1.-smoothstep(-pixel*.76,pixel*.76,sd);
  if(cov<.001) discard;
  float along=(a-(L+b-r)*.5)/max(.1,(L+b+r)*.5);
  float side=x/max(rr,.1);
  vec2 n=across*side*sqrt(max(.1,1.-along*along*.55))+dir*along;
  vec2 rim=(across*rel.x+dir*rel.y)/max(.1,rr);
  n=mix(n,rim,smoothstep(-.52,0.,sd/max(.15,rr))*.68);
  o=vec4(.5+.48*clamp(n,-1.,1.),sat(-sd/r),cov);
}`;
// Lens blur: exposure-weighted aperture sampling, with a larger diffusion
// radius for the condensed areas. The original scene remains available to
// the water lenses, even when the background is far outside the focal plane.
const aperture =
  `#version 300 es
precision highp float;
in vec2 uv;
layout(location=0) out vec4 nearPlane;
layout(location=1) out vec4 diffusion;
uniform sampler2D worldMap;
uniform float aspect,speed,plane,night;
uniform int taps;
` +
  common +
  `
void main(){
  vec2 iscale=vec2(1./aspect,1.);
  float r=mix(.0062,.0011,plane);
  vec2 blur=iscale*vec2(r+speed*(.0007+.0042*smoothstep(.56,.99,uv.y)),r);
  vec3 a=vec3(0),b=vec3(0);vec2 sum=vec2(0);
  vec2 spiral=vec2(1.,0.);
  mat2 rotor=mat2(-.73736888,.67549029,-.67549029,-.73736888);
  for(int i=0;i<40;i++){
    if(i>=taps)break;
    vec2 off=spiral*sqrt((float(i)+.5)/float(taps));spiral=rotor*spiral;
    vec3 p=textureLod(worldMap,uv+blur*off,mix(.96,.2,plane)).rgb;
    vec3 q=vec3(0.);
    if(i<16) q=textureLod(worldMap,uv+iscale*off*.024*sqrt(max(1.,float(taps)/16.)),2.85).rgb;
    float f=max(p.r,max(p.g,p.b)),g=max(q.r,max(q.g,q.b));
    float wa=1.+(1.8+night*5.)*f*f*f*f,wb=i<16?1.+7.*g*g*g*g:0.;
    a+=p*p*wa;b+=q*q*wb;sum+=vec2(wa,wb);
  }
  nearPlane=vec4(sqrt(a/sum.x),1);diffusion=vec4(sqrt(b/sum.y),1);
}`;
const glassPass =
  `#version 300 es
precision highp float;
in vec2 uv;out vec4 o;
uniform sampler2D worldMap,beads,tracks,blurMap,airMap,streams,inside,breathMap;
uniform int hasBreath;
uniform float aspect,night,steam,seconds,speed,rain,plane,travel,wetStart;

uniform vec3 mine;
uniform int detail,region;
` +
  common +
  `
vec2 mirrored(vec2 v){return 1.-abs(mod(v,2.)-1.);}
vec3 env(vec2 v,float lod){return textureLod(worldMap,mirrored(v),lod).rgb;}
float sheets(vec2 p,float t,float scale){
  p*=scale;
  p.x+=p.y*(.21+speed*.66);
  p.y-=t*4.9*scale;
  vec2 grid=p*vec2(23.,1.66);
  vec2 id=floor(grid);
  float s=hash21(id);
  vec2 f=fract(grid)-.5;
  f.x+=(s-.5)*.78;
  f.y+=(fract(s*137.3)-.5)*.65;
  return smoothstep(.81,1.,s)*(1.-smoothstep(0.,.064,abs(f.x)))*(1.-smoothstep(.0,.129,abs(f.y)));
}
void main(){
  vec2 metric=vec2(aspect,1.),iso=1./metric;
  vec2 P=uv*metric,G=P*600.;
  vec2 edgeDist=min(uv,1.-uv)*metric;
  float edge=min(edgeDist.x,edgeDist.y);
  float grain=hash21(gl_FragCoord.xy);
  float haze=valueNoise(P*4.6)+.45*valueNoise(P*13.)+.23*valueNoise(P*39.);
  float speck=valueNoise(G*.43);
  vec4 marks=texture(tracks,uv);
  float finger=smoothstep(.025,.87,marks.g*marks.a+(.24*speck-.12)*marks.a);
  float wake=sat(marks.r*marks.a);
  float mist=steam*clamp(.32+.41*haze+.54*(1.-smoothstep(.0,.17,edge)),.1,1.28)*(1.-.96*finger)*(1.-.51*wake);
  vec2 warp=iso*(vec2(haze-.8,speck-.5)*.00088+vec2(speck-.5,haze-.8)*wake*.003);
  float water=0.;
  if(region==1||region==2){
    float line=region==1?.54:.56;
    water=smoothstep(line,line+.05,uv.y)*(1.-smoothstep(.82,.88,uv.y));
    vec2 wave=vec2(P.x*19.+seconds*.49,uv.y*128.-seconds*2.2);
    float chop=valueNoise(wave)-.5;
    float swell=valueNoise(vec2(P.x*5.-seconds*.52,P.y*52.+seconds*.85))-.5;
    warp+=water*iso*vec2(.005*chop,(.005*chop+.012*swell)*smoothstep(.50,.81,uv.y));
  }
  vec3 broad=texture(airMap,uv+warp).rgb;
  vec3 sharp=env(uv+warp,0.);
  vec3 base=texture(blurMap,uv+warp).rgb;
  float focus=sat(plane*.91+finger*.65+wake*.24+.045);
  if(water>0.)base+=water*.022*valueNoise(vec2(G.x*.075+seconds,G.y*.34+seconds*1.45));
  base=mix(base,sharp,focus);
  float ground=smoothstep(wetStart,wetStart+.055,uv.y);
  if(ground>0.){
    // Reflection rays reflected about a bumpy horizontal road surface.
    float z=1.35/max(.07,uv.y-.52);
    vec2 road=vec2((uv.x-.5)*aspect*z+mod(travel,256.),z);
    float ripple=valueNoise(road*vec2(12.,87.))-.5;
    float surfaceNoise=valueNoise(road*vec2(.75,2.4));
    vec2 refl=vec2(uv.x+ripple*.016/aspect,wetStart-(uv.y-wetStart)*1.65+.12*ripple);
    vec3 street=env(refl,1.85);
    base=mix(base,street*vec3(.8,.87,.91),ground*(.09+.23*surfaceNoise));
    float drops=hash21(floor(road*8.));
    vec2 pool=fract(road*8.)-.5;
    float age=fract(seconds*1.35+drops*11.);
    float wavelet=abs(length(pool*vec2(1.,1.32))-.49*age);
    base+=ground*(1.-smoothstep(.01,.07,wavelet))*(1.-age)*.13*step(.48,drops)*rain*surfaceNoise;
    base+=ground*(ripple*.027+smoothstep(.65,.92,lum(street))*street*.15);
  }
  float rainLine=0.;
  if(detail>0){
    rainLine=sheets(P,seconds,.85)+.57*sheets(P,seconds*.78,1.65);
    base+=vec3(.76,.85,.92)*min(1.5,rain)*rainLine*(.046+.15*lum(broad));
  }
  vec3 bloom=max(broad-vec3(.46),vec3(0.));
  base+=bloom*bloom*(.34+.45*night);
  vec3 bg=mix(base,broad,sat(mist*.78));
  vec3 ambient=mix(vec3(.64,.73,.78),vec3(.26,.34,.43),night);
  bg=mix(bg,ambient,mist*.29);
  bg+=mist*((grain-.5)*.052+(speck-.5)*.057);
  vec4 a=texture(beads,uv),m=texture(streams,uv);
  float drop=smoothstep(.35,.62,a.a);
  float cov=max(drop,m.a);
  float shadow=max(texture(beads,uv-vec2(.0006/aspect,.0022)).a,
                   texture(streams,uv-vec2(.0013/aspect,.0033)).a);
  bg*=1.-.31*shadow*(1.-cov);
  if(cov>.001){
    vec2 n=(a.rg-.502)*2.07;
    n=mix(n,(m.rg/max(.001,m.a)-.5)*2.083,smoothstep(.0,.81,m.a));
    float e=min(1.,length(n));
    // The upper edge is pinned more strongly. A compressed cap bulges
    // toward the lower contact line. Trace from air through water (1.333).
    vec3 N=normalize(vec3(n*.95,sqrt(max(.035,1.-dot(n,n)*.93))));
    vec3 I=normalize(vec3((uv-.5)*metric*.19,-1.));
    vec3 R=refract(I,N,1./1.333);
    vec2 deflect=(R.xy/max(.24,-R.z)-I.xy)*iso;
    vec2 hit=uv+deflect*vec2(1.24,1.43);
    float lod=mix(2.25,1.32,m.a)+e*.51;
    vec3 c=env(hit,lod);
    if(detail>1&&m.a>.3){
      c.r=env(hit-deflect*.011,lod).r;c.b=env(hit+deflect*.014,lod).b;
    }
    float fresnel=.0204+.9796*pow(1.-sat(dot(-I,N)),5.);
    vec2 ray=reflect(I,N).xy;
    vec3 reflection=env(.5+ray*vec2(.49,.49),1.5);
    float ring=smoothstep(.68,.982,e);
    c=mix(c,base,.12+.11*(1.-e));
    c*=1.14-.69*ring;
    c=mix(c,reflection,fresnel*.85);
    vec3 sky=env(vec2(uv.x+.16*n.x,.105),3.);
    vec3 local=env(uv+n*iso*.052,3.1);
    float lower=smoothstep(.31,.88,n.y)*(1.-smoothstep(.25,.92,abs(n.x)));
    c+=lower*(.065+sky*.36+local*.25);
    float rim=smoothstep(.8,.98,e);
    c+=rim*(.12*sky+.51*max(local-.23,0.));
    // Two catchlights and a soft caustic on the opposite side of the lens.
    vec2 lightDir=vec2(-.26+.18*(.5-uv.x),-.46);
    vec2 delta=(n-lightDir)*vec2(.86,1.36);
    float highlight=exp(-dot(delta,delta)*52.)+.24*exp(-dot(delta,delta)*8.);
    float streak=exp(-pow(abs(n.y+.65+.28*n.x)*19.,2.))*(1.-smoothstep(.0,.46,abs(n.x+.25)));
    c+=(highlight+.42*streak)*(.28+sky*.66+broad*.54);
    c+=lower*vec3(.18,.187,.19)*exp(-22.*abs(n.y-.72));
    c+=max(env(uv-.21*iso*n,2.8)-.53,0.)*(.33+.55*ring);
    c+=pow(lum(local),3.)*local*(.35+ring*.65);
    c=mix(c,broad,.15*mist);
    bg=mix(bg,c,cov*(1.-.32*plane));
  }
  if(mine.z>0.){
    float q=length((uv-mine.xy)*metric)/mine.z;
    float ring=exp(-pow(abs(q-1.96)*6.,2.));
    bg+=vec3(1.,.72,.34)*(.42*ring+.064*exp(-q*q*.4));
  }
  // Two ghost reflections inside laminated glass, edge frit, lens falloff.
  vec2 ghost=vec2(.0038/aspect,-.0022);
  bg+=max(env(uv+ghost,1.9)-.52,0.)*.066;
  vec2 mirrorUV=(uv-.5)*min(vec2(1.),vec2(aspect*.5,2./aspect))+.5;
  mirrorUV.x+=.007*(uv.y-.5)+.0009*sin(seconds*1.11);
  mirrorUV.y+=.0015*sin(seconds*.87);
  vec3 cabin=textureLod(inside,mirrorUV,1.54).rgb;
  vec3 incident=env(vec2(1.-uv.x,.45),5.45);
  bg+=cabin*(.13+incident*.42)*(1.-bg*.78);
  float markEdge=abs(marks.g*marks.a-texture(tracks,uv+vec2(.0016/aspect,.002)).g*marks.a);
  bg+=min(.12,markEdge*.29)*(.22+broad);
  if(detail>0){
    float hair=0.;
    for(int j=0;j<4;j++){
      float i=float(j);
      vec2 v=P-vec2(aspect*(.12+.27*i),.2+.62*fract(.7*i));
      float l=v.x+.16*v.y;
      float scratch=abs(v.y-(i-.93)*l*.24-.42*l*l);
      hair+=(1.-smoothstep(.0,.00105,scratch))*(1.-smoothstep(.01,.091,abs(l)));
    }
    bg+=hair*(.015+.085*lum(broad));
  }
  float rim=1.-smoothstep(.0,.052,edge);
  bg*=1.-.23*rim;
  vec2 dots=fract(G/5.2)-.5;
  float frit=(1.-smoothstep(.002,.024,edge))*.54;
  bg*=1.-.72*(1.-smoothstep(frit,frit+.11,length(dots)))*step(edge,.025);
  // An independent film of water scatters light on the inside of the pane.
  if(hasBreath==1){
    float film=texture(breathMap,uv).a;
    if(film>.002){
      float cloud=clamp(film*(1.0+.09*(haze-.85)+.08*(speck-.5)),0.,1.);
      vec3 milk=mix(broad,vec3(.81,.87,.90),.55+.09*night);
      milk+=(grain-.5)*.085+(speck-.5)*.049;
      bg=mix(bg,milk,cloud*.95);
      float lip=texture(breathMap,uv+iso*vec2(.001,.003)).a-film;
      bg+=vec3(.135,.15,.165)*lip;
    }
  }
  float falloff=dot(uv-.5,uv-.5);
  bg*=1.062-.54*falloff;
  bg=(bg-.16)*1.064+.16;
  bg=bg*vec3(.979,1.009,1.037)+vec3(.008,.013,.016);
  bg=mix(bg,1.-.14*exp(-max(vec3(0.),bg-.86)/.14),smoothstep(.855,.97,bg));
  bg+=(grain-.5)*.011;
  o=vec4(bg,1.);
}`;

let gpu;
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const u = { p };
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const n = gl.getActiveUniform(p, i).name;
    u[n] = gl.getUniformLocation(p, n);
  }
  ['worldMap', 'beads', 'tracks', 'blurMap', 'airMap', 'streams', 'inside', 'breathMap'].forEach(
    (name, i) => {
      if (u[name]) gl.uniform1i(u[name], i);
    },
  );
  return u;
}
function initGl() {
  gl.bindVertexArray(gl.createVertexArray());
  gpu = {
    surface: program(fullscreen, glassPass),
    blur: program(fullscreen.replace('1.-p.y', 'p.y'), aperture),
    drops: program(streamVS, streamFS),
    blurFB: gl.createFramebuffer(),
    streamFB: gl.createFramebuffer(),
    textures: [],
    size: '',
    widths: [],
    heights: [],
  };
  for (let i = 0; i < 8; i++) {
    const tex = gl.createTexture();
    gpu.textures.push(tex);
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, axis, gl.CLAMP_TO_EDGE);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      i === 0 || i === 6 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  }
}
function ensureBuffers(detail) {
  const size = glc.width + 'x' + glc.height + ':' + detail;
  if (gpu.size === size) return;
  gpu.size = size;
  const q = Math.min(
    detail === 2 ? 0.62 : detail === 1 ? 0.47 : 0.34,
    (detail === 2 ? 1470 : detail === 1 ? 964 : 560) / Math.max(sceneC.width, sceneC.height),
  );
  gpu.bw = Math.max(2, Math.round(q * sceneC.width));
  gpu.bh = Math.max(2, Math.round(q * sceneC.height));
  for (const [fb, units, w, h] of [
    [gpu.blurFB, [3, 4], gpu.bw, gpu.bh],
    [gpu.streamFB, [5], glc.width, glc.height],
  ]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    units.forEach((num, i) => {
      const tex = gpu.textures[num];
      gl.activeTexture(gl.TEXTURE0 + num);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    });
    gl.drawBuffers(units.map((n, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw Error('Framebuffer incomplete');
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function movers() {
  const u = gpu.drops;
  gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.streamFB);
  gl.viewport(0, 0, glc.width, glc.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(u.p);
  gl.uniform2f(u.world, S.W, H);
  gl.uniform1f(u.pixel, H / glc.height);
  const blob = (x, y, tx, ty, a, b) => {
    gl.uniform4f(u.axis, x, y, tx, ty);
    gl.uniform2f(u.radii, a, b);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  for (const r of [...S.runs, ...S.racers]) {
    if (r.gone || r.y > H + 100) continue;
    gl.uniform1f(u.phase, r.ph);
    const q = radius(r),
      st = clamp(r.L / q - 0.42, 0, 2.1);
    if (r.path && st > 0.22 && r.path.length > 2) {
      let startX = r.tx,
        startY = r.ty,
        thickness = q * Math.max(0.065, 0.23 - 0.046 * st);
      const lookback = Math.min(0.68, 0.31 + st * 0.185);
      for (let i = r.path.length - 1; i >= 0; i -= 2) {
        const p = r.path[i],
          age = r.age - p.t;
        if (age > lookback || thickness < 0.44) break;
        if ((p.x - r.x) * (r.tx - r.x) + (p.y - r.y) * (r.ty - r.y) < r.L * r.L * 0.91) continue;
        const size = thickness * (1 - 0.67 * smooth(0.22, lookback, age));
        blob(startX, startY, p.x, p.y, thickness, size);
        startX = p.x;
        startY = p.y;
        thickness = size;
      }
    }
    for (const e of r.eat) {
      const k = smooth(0, 1, e.t),
        m = e.r * Math.cbrt(Math.max(0, 1 - e.t));
      if (m > 0.35)
        blob(
          e.x + (r.x - e.x) * k,
          e.y + (r.y - e.y) * k,
          e.x + (r.x - e.x) * k * 0.72,
          e.y + (r.y - e.y) * k * 0.72,
          m,
          m * 0.82,
        );
    }
    blob(
      r.x,
      r.y,
      r.tx,
      r.ty,
      q * (1 - st * 0.077) * (1 - r.osc * 0.38),
      q * Math.max(0.115, 0.76 - st * 0.33),
    );
  }
  gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
}
function upload(i, c) {
  gl.activeTexture(gl.TEXTURE0 + i);
  if (c.width !== gpu.widths[i] || c.height !== gpu.heights[i]) {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, c.width, c.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gpu.widths[i] = c.width;
    gpu.heights[i] = c.height;
  }
  gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
  if (i === 0 || i === 6) gl.generateMipmap(gl.TEXTURE_2D);
}
function render(dt) {
  breath.update();
  if (!gl) {
    renderCompat(dt);
    return;
  }
  if (!gpu || gl.isContextLost()) return;
  drawWorld();
  drawSpill();
  fogWork(dt);
  dg.globalCompositeOperation = 'copy';
  dg.drawImage(microC, 0, 0);
  dg.globalCompositeOperation = 'source-over';
  for (const b of S.beads) {
    if (b.g <= 0) continue;
    const s = b.r * (0.38 + 0.62 * b.g);
    put(dg, BEADS[b.k], b.x, b.y, s * b.sq * (1 + b.pop), s * (1.04 - b.pop));
  }
  const detail = save.quality === 'ultra' ? 2 : save.quality === 'eco' || maxW < 1000 ? 0 : 1;
  const aspect = S.W / H,
    tun = tunnelAmount(S.ev),
    dark = scene.tm.dark * (1 - tun) + 0.87 * tun;
  const plane = save.focusPlane === 'world' ? 1 : save.focusPlane === 'balanced' ? 0.5 : 0;
  S.plane = (S.plane ?? plane) + (plane - (S.plane ?? plane)) * (1 - Math.exp(-dt * 6));
  ensureBuffers(detail);
  if (!gpu.widths[6]) upload(6, images.cabin);
  upload(0, sceneC);
  upload(1, dropC);
  upload(2, fogC);
  if (gpu.breathRevision !== breath.revision) {
    upload(7, breath.mask);
    gpu.breathRevision = breath.revision;
  }
  movers();
  const u = gpu.blur;
  gl.useProgram(u.p);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gpu.blurFB);
  gl.viewport(0, 0, gpu.bw, gpu.bh);
  gl.uniform1f(u.aspect, aspect);
  gl.uniform1f(u.plane, S.plane);
  gl.uniform1f(u.night, dark);
  gl.uniform1f(u.speed, S.speed);
  gl.uniform1i(u.taps, [9, 21, 40][detail]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, glc.width, glc.height);
  const v = gpu.surface;
  gl.useProgram(v.p);
  gl.uniform1f(v.aspect, aspect);
  gl.uniform1f(v.plane, S.plane);
  gl.uniform1f(v.seconds, S.clock % 1024);
  gl.uniform1f(v.night, dark);
  gl.uniform1f(v.steam, S.fog);
  gl.uniform1f(v.rain, S.rain);
  gl.uniform1f(v.speed, S.speed);
  gl.uniform1f(v.travel, S.dist % 256);
  gl.uniform1f(
    v.wetStart,
    tun > 0.5 ? 0.8 : scene.place === 'street' ? 0.815 : scene.place === 'highway' ? 0.69 : 0.894,
  );
  gl.uniform1i(v.detail, detail);
  gl.uniform1i(v.hasBreath, breath.active ? 1 : 0);
  gl.uniform1i(v.region, tun > 0.01 ? 0 : scene.place === 'sea' ? 1 : scene.place === 'harbor' ? 2 : 0);
  const m = S.mode === 'race' && !S.mine?.done ? S.mine : null;
  gl.uniform3f(v.mine, m ? m.x / S.W : 0, m ? m.y / H : 0, m ? radius(m) / H : 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  layoutTags();
}
