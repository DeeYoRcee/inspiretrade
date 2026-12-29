import { sampleStory } from './energy-story';

// The only palette for light: neutral graphite → silver → white.
// Squared before lighting; the stage remains the brief's warm near-black.
const COMMON = `
precision highp float;
uniform vec2 uResolution;
uniform float uTime,uAspect,uDpr,uMode,uDolly,uYaw,uPush;
uniform vec4 uA,uB,uC,uD,uF;
const float PI=3.14159265359;
vec3 screenWorld(vec3 p){
  float hh=6.0*tan(PI/12.0);
  return vec3((p.x-.5)*2.0*hh*uAspect,(.5-p.y)*2.0*hh,p.z);
}
vec3 catmull(vec3 a,vec3 b,vec3 c,vec3 d,float t){
  return .5*((2.0*b)+(-a+c)*t+(2.0*a-5.0*b+4.0*c-d)*t*t+(-a+3.0*b-3.0*c+d)*t*t*t);
}
// Authored loop: the brief did not supply its original 16 path coordinates.
vec3 pathPoint(int i){
  const vec3 p[16]=vec3[16](
    vec3(-.35,.88,0),vec3(-.15,.83,.1),vec3(.08,.70,0),vec3(.28,.43,-.15),
    vec3(.38,.19,-.25),vec3(.55,.13,-.1),vec3(.72,.20,.12),vec3(.76,.38,.25),
    vec3(.63,.51,.3),vec3(.43,.48,.15),vec3(.35,.61,-.1),vec3(.43,.78,-.15),
    vec3(.68,.8,0),vec3(.94,.62,.2),vec3(1.18,.45,.3),vec3(1.4,.38,.4));
  return p[clamp(i,0,15)];
}
vec3 tubePath(float t){
  float ft=t*13.0+1.0;
  int i=int(floor(ft));
  return catmull(pathPoint(i-1),pathPoint(i),pathPoint(i+1),pathPoint(i+2),fract(ft));
}
vec3 curve(float t,vec4 s,vec4 q){
  if(uMode<1.5){
    // Arc-length integration: length is revealed, never scaled from the root.
    float total=uA.z*t;
    vec3 p=vec3(0);
    float band=s.x*2.0-1.0;
    if(uMode<.5){
      band=sign(band)*pow(abs(band),.68);
      if(q.w<.55) band=mix(band,floor((band+1.0)*3.0)/3.0-1.0,.85);
    }
    float target=band*uA.w;
    float az=(q.x-.5)*1.4;
    for(int j=0;j<20;j++){
      float a=(float(j)+.5)/20.0*total;
      float bend=mix(1.0-exp(-a/.20),1.0-exp(-pow(a/.35,2.0)),s.z);
      float wave=sin(a*mix(1.6,3.6,q.y)+s.w*6.28-uTime*mix(.55,1.1,q.z)*1.4);
      float amp=mix(.06,.2,q.w)+uB.z*.35;
      float heading=target*bend+wave*amp*smoothstep(0.0,.35*max(uA.z,.01),a);
      heading+=uB.z*(1.0-q.z)*target*.55*a;
      heading=max(-1.62,heading-uB.y*pow(a,1.5));
      p+=vec3(-cos(heading),-sin(heading),sin(az)*sin(a*.8)*.4)*total/20.0;
    }
    p.xy+=uA.xy;
    p.z+=(s.z-.5)*.25;
    if(s.y<.035) p.z+=2.4;
    return screenWorld(p);
  }
  if(uMode<2.5){
    float ordered=floor(s.x*72.0)/72.0*2.0*PI;
    float phi=mix(s.x*2.0*PI,ordered,uD.w);
    float radius=uD.y;
    float x=(t-.5)*1.25;
    float horn=(.025+pow(t,1.65)*radius);
    vec2 circle=vec2(cos(phi),sin(phi))*horn;
    vec2 ends=mix(vec2(cos(phi),sin(phi)),vec2(cos(phi+uD.z),sin(phi+uD.z)),t)*radius;
    circle=mix(circle,ends,uD.w);
    vec3 p=vec3(x,circle.x,circle.y);
    p.xy=mat2(cos(uD.x),sin(uD.x),-sin(uD.x),cos(uD.x))*p.xy;
    p=screenWorld(vec3(p.x+uA.x,.5+p.y*.48,p.z));
    if(uF.x>0.0){
      vec3 path=tubePath(t);
      vec3 tangent=normalize(tubePath(min(.9999,t+.002))-tubePath(max(0.0,t-.002)));
      vec3 side=normalize(cross(tangent,vec3(0,0,1)));
      vec3 normal=normalize(cross(side,tangent));
      vec3 tp=screenWorld(path)+(side*cos(phi)+normal*sin(phi))*.048;
      tp*=uF.y;
      float tilt=uF.w;
      tp.yz=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*tp.yz;
      tp.x-=uF.z;
      tp.z+=uPush;
      p=mix(p,tp,uF.x);
    }
    if(uAspect<1.0){p.xy*=.7;p.y+=.6;}
    return p;
  }
  float theta=s.x*2.0*PI;
  float radius=mix(uA.z,uA.w,t)*mix(.86,1.1,q.x);
  theta+=sin(t*5.0+s.w*8.0-uTime*.35)*.015;
  vec3 p=vec3(cos(theta)*radius,sin(theta)*radius, radius*.15);
  float tilt=uD.x;
  p.yz=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p.yz;
  float sc=uAspect<1.0?.72:1.0;
  p*=sc;
  p+=screenWorld(vec3(.5,uAspect<1.0?.3:.4,0));
  return p;
}
vec4 project(vec3 p){
  p.xz=mat2(cos(uYaw),sin(uYaw),-sin(uYaw),cos(uYaw))*p.xz;
  float w=max(.16,6.0-uDolly-p.z);
  float f=1.0/tan(PI/12.0);
  return vec4(p.x*f/uAspect,p.y*f,w-.02,w);
}
`;
const RIBBON_VS = `#version 300 es
${COMMON}
in vec2 aStrip;
in vec4 aSeed,aSeed2;
out vec4 vData;
out float vWall,vTube;
void main(){
  float t=aStrip.x;
  float alive=1.0-smoothstep(uB.x-.06,uB.x,t);
  if(aSeed2.y>uF.w && uMode<.5) alive=0.0;
  vec3 p=curve(t,aSeed,aSeed2);
  vec4 pos=project(p);
  vec4 before=project(curve(max(0.0,t-.0104),aSeed,aSeed2));
  vec4 after=project(curve(min(1.0,t+.0104),aSeed,aSeed2));
  vec2 tangent=(after.xy/after.w-before.xy/before.w)*uResolution;
  vec2 normal=normalize(vec2(-tangent.y,tangent.x)+vec2(.000001));
  float base=uC.z*uDpr*(6.0/pos.w)*(.55+.9*aSeed.y);
  float blur=abs(pos.w-uC.w)*.5*uDpr;
  float width=base+blur;
  pos.xy+=normal*aStrip.y*width/uResolution*2.0*pos.w;
  float wallX=uC.x+(aSeed.z-.5)*.035;
  float sx=pos.x/pos.w*.5+.5;
  float wall=mix(1.0,.3+.7*smoothstep(wallX-.025,wallX+.025,sx),uC.y);
  if(uMode>.5 && uMode<1.5) wall=mix(1.0,smoothstep(wallX-.02,wallX+.015,sx),uC.y);
  vWall=wall;
  vTube=mix(1.0,mix(.12,1.5,1.0-pow(abs(cos(aSeed.x*6.283)),2.0)),uF.x);
  vData=vec4(aStrip.y,t,alive*uB.w*base/max(width,.001),.55+aSeed2.z*.8);
  gl_Position=pos;
}`;
const RIBBON_FS = `#version 300 es
precision highp float;
in vec4 vData;
in float vWall,vTube;
out vec4 frag;
void main(){
  float x=vData.x;
  float body=exp(-x*x*2.4),core=exp(-x*x*14.0);
  vec3 deep=pow(vec3(.188,.196,.212),vec3(2.0));
  vec3 silver=pow(vec3(.588,.604,.631),vec3(2.0));
  vec3 white=pow(vec3(.902,.910,.925),vec3(2.0));
  vec3 col=mix(silver,deep,smoothstep(.18,1.0,vData.y));
  col=col*body+white*core*.9;
  float tip=1.0+.5*exp(-pow((vData.y-.95)*30.0,2.0));
  frag=vec4(col*vData.z*vData.w*vWall*vTube*tip*.22,1.0);
}`;
const BEAD_VS = `#version 300 es
${COMMON}
in vec4 aSeed,aSeed2;
out float vAlpha;
void main(){
  float t=.3+aSeed.y*.55;
  if(aSeed.x<.62){
    float wall=uC.x+(aSeed.z-.5)*.035-.008;
    float lo=0.0,hi=1.0;
    for(int i=0;i<28;i++){
      float mid=(lo+hi)*.5;
      vec4 p=project(curve(mid,aSeed,aSeed2));
      if(p.x/p.w*.5+.5>wall)lo=mid;else hi=mid;
    }
    t=(lo+hi)*.5;
  }
  vec4 p=project(curve(t,aSeed,aSeed2));
  float size=min(13.0,(3.0+aSeed2.x*aSeed2.x*10.0)*6.0/p.w);
  bool soft=aSeed2.w<.07;
  if(soft)size=min(110.0,size*7.0);
  if(uAspect<1.0)size*=.62;
  gl_Position=p;
  gl_PointSize=size*uDpr;
  vAlpha=uB.w*uF.z*(.7+aSeed2.z*1.2)*(soft?.16:1.0)*step(t,uB.x);
}`;
const BEAD_FS = `#version 300 es
precision highp float;
in float vAlpha;
out vec4 frag;
void main(){float r=length(gl_PointCoord-.5)*2.0;frag=vec4(vec3(.82,.84,.87)*exp(-r*r*5.0)*vAlpha,1);}`;
const FULL_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.0-1.0,0,1);}`;
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSharp;
uniform vec2 uDirection;
in vec2 vUv;
out vec4 frag;
void main(){
  vec3 c=texture(uSharp,vUv).rgb*.227027;
  for(int i=1;i<=4;i++){
    float w=i==1?.1945946:i==2?.1216216:i==3?.054054:.016216;
    c+=(texture(uSharp,vUv+uDirection*float(i)).rgb+texture(uSharp,vUv-uDirection*float(i)).rgb)*w;
  }
  frag=vec4(c,1);
}`;
const COMPOSITE_FS = `#version 300 es
precision highp float;
uniform sampler2D uSharp,uQuarter,uEighth;
in vec2 vUv;
out vec4 frag;
void main(){
  vec3 c=texture(uSharp,vUv).rgb+texture(uQuarter,vUv).rgb*.26+texture(uEighth,vUv).rgb*.34;
  c=1.0-exp(-c*.95);
  vec3 stage=vec3(14.0,9.0,4.0)/255.0;
  frag=vec4(stage+(1.0-stage)*c,1);
}`;
const BOKEH_VS = `#version 300 es
precision highp float;
in vec4 aSeed,aSeed2;
uniform float uTime,uDpr,uOpacity,uAspect;
out float vAlpha;
void main(){
  float x=fract(aSeed.x-uTime*.012);
  float y=aSeed.y+sin(uTime*.25+aSeed.z*12.0)*.04;
  gl_Position=vec4(x*2.0-1.0,y*2.0-1.0,0,1);
  gl_PointSize=(10.0+aSeed2.x*aSeed2.x*150.0)*uDpr*(uAspect<1.0?.55:1.0);
  vAlpha=uOpacity*.42;
}`;

type Target = { texture: WebGLTexture; frame: WebGLFramebuffer; width: number; height: number };
type Program = { handle: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> };
export function createFibreRenderer(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false });
  if (!gl) return null;
  const programs: WebGLProgram[] = [], shaders: WebGLShader[] = [], buffers: WebGLBuffer[] = [], vaos: WebGLVertexArrayObject[] = [];
  let targets: Target[] = [];
  let disposed = false;
  const clean = () => {
    if (disposed) return;
    disposed = true;
    targets.forEach(t => { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.frame); });
    programs.forEach(p => gl.deleteProgram(p)); shaders.forEach(s => gl.deleteShader(s));
    buffers.forEach(b => gl.deleteBuffer(b)); vaos.forEach(v => gl.deleteVertexArray(v));
  };
  const compile = (type: number, src: string) => {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Unable to allocate shader');
    shaders.push(shader); gl.shaderSource(shader, src); gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Shader compilation failed');
    return shader;
  };
  const program = (vs: string, fs: string): Program => {
    const p = gl.createProgram();
    if (!p) throw new Error('Unable to allocate program');
    programs.push(p); gl.attachShader(p, compile(gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Shader link failed');
    return { handle: p, loc: {} };
  };
  const loc = (p: Program, key: string) => key in p.loc ? p.loc[key] : (p.loc[key] = gl.getUniformLocation(p.handle, key));
  const f = (p: Program, key: string, value: number) => gl.uniform1f(loc(p, key), value);
  const vec = (p: Program, key: string, values: number[]) => gl.uniform4f(loc(p, key), values[0], values[1], values[2], values[3]);
  const vao = () => { const v = gl.createVertexArray(); if (!v) throw new Error('Unable to allocate vertex array'); vaos.push(v); return v; };
  const attribute = (p: Program, key: string, data: Float32Array, size: number, stride: number, offset: number, divisor: number) => {
    const index = gl.getAttribLocation(p.handle, key); if (index < 0) return;
    const b = gl.createBuffer(); if (!b) throw new Error('Unable to allocate buffer'); buffers.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset); gl.vertexAttribDivisor(index, divisor);
  };
  try {
    const ribbon = program(RIBBON_VS, RIBBON_FS), bead = program(BEAD_VS, BEAD_FS), bokeh = program(BOKEH_VS, BEAD_FS);
    const blur = program(FULL_VS, BLUR_FS), composite = program(FULL_VS, COMPOSITE_FS);
    let seed = 19431;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const seeds = new Float32Array(720 * 8);
    for (let i = 0; i < seeds.length; i++) seeds[i] = random();
    // A low-discrepancy permutation covers the full fan at any instance count.
    for (let i = 0; i < 720; i++) seeds[i * 8] = (i * .61803398875) % 1;
    const strip = new Float32Array(97 * 4);
    for (let i = 0; i <= 96; i++) strip.set([i / 96, -1, i / 96, 1], i * 4);
    const setup = (p: Program, ribbons = false) => {
      const v = vao(); gl.bindVertexArray(v);
      attribute(p, 'aSeed', seeds, 4, 32, 0, ribbons ? 1 : 0);
      attribute(p, 'aSeed2', seeds, 4, 32, 16, ribbons ? 1 : 0);
      if (ribbons) attribute(p, 'aStrip', strip, 2, 0, 0, 0);
      return v;
    };
    const ribbonVao = setup(ribbon, true), beadVao = setup(bead), bokehVao = setup(bokeh), fullVao = vao();
    let width = 0, height = 0, dpr = 1, aspect = 1;
    const floatAvailable = Boolean(gl.getExtension('EXT_color_buffer_float'));
    const target = (w: number, h: number, useFloat: boolean): Target => {
      const texture = gl.createTexture(), frame = gl.createFramebuffer();
      if (!texture || !frame) throw new Error('Unable to allocate bloom target');
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, useFloat ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); throw new Error('Unsupported framebuffer'); }
      return { texture, frame, width: w, height: h };
    };
    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      width = Math.max(1, Math.round(canvas.clientWidth * dpr)); height = Math.max(1, Math.round(canvas.clientHeight * dpr)); aspect = width / height;
      canvas.width = width; canvas.height = height;
      targets.forEach(t => { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.frame); }); targets = [];
      for (const scale of [1, 4, 4, 8, 8]) {
        const w = Math.max(1, Math.floor(width / scale)), h = Math.max(1, Math.floor(height / scale));
        try { targets.push(target(w, h, floatAvailable)); } catch { targets.push(target(w, h, false)); }
      }
    };
    const uniforms = (p: Program, mode: number, time: number, a: number[], b: number[], c: number[], d: number[], extra: number[], dolly = 0) => {
      gl.useProgram(p.handle); gl.uniform2f(loc(p, 'uResolution'), width, height);
      f(p, 'uTime', time); f(p, 'uAspect', aspect); f(p, 'uDpr', dpr); f(p, 'uMode', mode); f(p, 'uDolly', dolly); f(p, 'uYaw', mode < .5 ? dolly / 3.5 * .18 : 0);
      vec(p, 'uA', a); vec(p, 'uB', b); vec(p, 'uC', c); vec(p, 'uD', d); vec(p, 'uF', extra);
    };
    const draw = (tau: number, seconds: number, reduced: boolean) => {
      if (disposed || gl.isContextLost() || !targets.length) return;
      const s = sampleStory(tau, seconds, reduced);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].frame); gl.viewport(0, 0, width, height);
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      const drawObject = (mode: number, count: number, a: number[], b: number[], c: number[], d: number[], extra: number[], dolly = 0, beads = false) => {
        if (b[0] <= 0 || b[3] < .001) return;
        uniforms(ribbon, mode, reduced ? 0 : seconds, a, b, c, d, extra, dolly);
        f(ribbon, 'uPush', s.tubePush);
        gl.bindVertexArray(ribbonVao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 194, count);
        if (beads && extra[2] > 0) {
          uniforms(bead, mode, reduced ? 0 : seconds, a, b, c, d, extra, dolly);
          gl.bindVertexArray(beadVao); gl.drawArrays(gl.POINTS, 0, Math.min(count, 300));
        }
      };
      const portrait = aspect < 1 || canvas.clientWidth <= 820;
      const flowTime = reduced ? 0 : seconds;
      const heroA = [1 + s.heroX, (portrait ? .36 : .55) + s.heroY, 2.1 * (portrait ? 1.5 : 1), s.heroSpread * (portrait ? .85 : 1)];
      drawObject(0, 300, heroA, [s.intro, .03, s.heroCurl, s.heroOpacity], [s.wall, s.settle, 1.6, 6 - s.dolly * .9], [0, 0, 0, 0], [0, 0, s.wallGlow, s.density], s.dolly, true);
      // Shared stem then trumpet brush, followed by its second particle wall.
      drawObject(1, 460, [s.brushX, s.brushY, 1.3 * (portrait ? 1.5 : 1), s.brushSpread * (portrait ? .85 : 1)], [s.brush, s.droop, .12, s.brushOpacity], [s.wall2, s.wall2Mix, s.brushWidth, s.brushFocus], [0, 0, 0, 0], [0, 0, s.wall2Glow, 1], 0, true);
      if (s.line > 0 && tau < 7) drawObject(1, 1, [1, .5, .4, .01], [s.line, 0, 0, (1 - s.brush * .5)], [.605, 0, 2, 6], [0, 0, 0, 0], [0, 0, s.line, 1], 0, true);
      drawObject(2, 250, [s.beamX, .5, 1, 1], [s.beam, 0, 0, s.beamOpacity], [0, 0, s.hourglass > .5 ? 2.88 : 1.9, s.soft], [s.roll, s.ring, s.twist, s.hourglass], [s.tube, s.tubeScale, s.tubeDrift, s.tubeTilt]);
      drawObject(3, 720, [.5, .4, s.irisInner, s.irisOuter], [1, 0, 0, s.iris], [0, 0, 1.65, 6], [.8 - s.dashboard * .3, 0, 0, 0], [0, 0, 0, 1]);
      gl.useProgram(bokeh.handle); f(bokeh, 'uTime', flowTime); f(bokeh, 'uDpr', dpr); f(bokeh, 'uAspect', aspect); f(bokeh, 'uOpacity', s.bokehIn * s.bokehOut);
      gl.bindVertexArray(bokehVao); gl.drawArrays(gl.POINTS, 0, 30);
      gl.disable(gl.BLEND); gl.bindVertexArray(fullVao);
      const blurPass = (source: Target, output: Target, horizontal: boolean) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, output.frame); gl.viewport(0, 0, output.width, output.height); gl.useProgram(blur.handle);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, source.texture); gl.uniform1i(loc(blur, 'uSharp'), 0);
        gl.uniform2f(loc(blur, 'uDirection'), horizontal ? 1 / output.width : 0, horizontal ? 0 : 1 / output.height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      blurPass(targets[0], targets[1], true); blurPass(targets[1], targets[2], false);
      blurPass(targets[0], targets[3], true); blurPass(targets[3], targets[4], false);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.useProgram(composite.handle);
      for (const [i, name, texture] of [[0, 'uSharp', targets[0].texture], [1, 'uQuarter', targets[2].texture], [2, 'uEighth', targets[4].texture]] as const) {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, texture); gl.uniform1i(loc(composite, name), i);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    resize();
    return { draw, resize, dispose: clean };
  } catch (error) {
    clean();
    console.warn('Energy fibres unavailable; using accessible text fallback.', error instanceof Error ? error.message : 'WebGL initialization failed');
    return null;
  }
}
