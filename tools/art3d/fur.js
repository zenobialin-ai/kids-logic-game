#!/usr/bin/env node
/*
 * 毛茸茸的小熊和小兔：在 SDF 外面包一層「一根根的毛」做體積算圖，輸出透明 WebP。
 *   PLAYWRIGHT_PATH=<playwright 模組路徑> node tools/art3d/fur.js tools/art3d/out [名稱開頭…]
 *   python tools/art3d/embed.py
 * 正交投影；X=(x-70)/20、Y=(80-y)/20，x、y 是網頁 SVG viewBox（140×160）的座標，衣服才對得上。
 */
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright'), fs = require('fs'), path = require('path');
const LIB = `
precision highp float; uniform vec2 R;
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float el(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/max(b,1e-4);}
float cone(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 q=p-a,d=b-a;float t=clamp(dot(q,d)/dot(d,d),0.,1.);return length(q-d*t)-mix(r1,r2,t);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.));}
// 弧線：中心 c、半寬 w、彎曲 k（正的往下彎）
float arc(vec2 p,vec2 c,float w,float k){p-=c;float x=clamp(p.x,-w,w);float y=k*(x*x/(w*w)-1.);return length(vec2(p.x-x,(p.y-y)*.9));}
vec3 mx(vec3 p){return vec3(abs(p.x),p.yz);}
#ifndef EXPO
#define EXPO .60
#endif
#define NOSOLID vec2 solid(vec3 p){return vec2(9.,0.);} void smat(vec3 p,vec3 n,float m,inout vec3 c,inout float g){}
`;
const MAIN = `
vec3 grad(vec3 p){vec2 e=vec2(.004,-.004);return normalize(e.xyy*skin(p+e.xyy)+e.yyx*skin(p+e.yyx)+e.yxy*skin(p+e.yxy)+e.xxx*skin(p+e.xxx));}
vec3 sgrad(vec3 p){vec2 e=vec2(.002,-.002);return normalize(e.xyy*solid(p+e.xyy).x+e.yyx*solid(p+e.yyx).x+e.yxy*solid(p+e.yxy).x+e.xxx*solid(p+e.xxx).x);}
float shd(vec3 p,vec3 l){float r=1.,t=.12;for(int i=0;i<36;i++){float d=occ(p+l*t);r=min(r,.5+3.5*d/t);t+=clamp(d,.03,.2);if(r<0.||t>4.)break;}r=clamp(r,0.,1.);return r*r*(3.-2.*r);}
float ao(vec3 p,vec3 n){float s=0.,k=1.;for(int i=1;i<6;i++){float d=.11*float(i);s+=max(d-occ(p+n*d),0.)*k;k*=.7;}return clamp(1.-1.0*s,0.,1.);}
void main(){
 vec2 uv=gl_FragCoord.xy/R; vec2 q2=VIEW; vec3 ro=vec3((q2.x-70.)/20.,(80.-q2.y)/20.,6.),rd=vec3(0,0,-1);
 vec3 L=normalize(vec3(-.5,.75,.72)),H=normalize(L-rd),B=normalize(vec3(.8,.35,-.45));
 vec3 acc=vec3(0.);float al=0.,t=0.,sh=1.,a0=1.;bool lit=false;
 t+=.0; float jit=h1(vec3(gl_FragCoord.xy,3.))*.008;
 for(int i=0;i<230;i++){
  vec3 p=ro+rd*t;float d=skin(p);vec2 s=solid(p);
  if(s.x<.002){vec3 n=sgrad(p),c=vec3(.5);float g=.3;smat(p,n,s.y,c,g);c=pow(c,vec3(2.2));float nl=dot(n,L);float S=shd(p+n*.05,L),A=ao(p,n);
   vec3 col=c*(vec3(1.3,1.2,1.05)*1.9*max(nl*.8+.2,0.)*mix(.35,1.,S)+vec3(.62,.72,.95)*.55*A+vec3(.95,.65,.4)*.25);
   col+=g*(pow(max(dot(n,H),0.),70.)*1.4+.25*pow(1.-max(n.z,0.),3.));acc+=(1.-al)*col;al=1.;break;}
  float ln=FL(p);
  if(d>ln){t+=min(max((d-ln)*.75,.006),max(s.x*.8,.002));if(t>11.)break;continue;}
  vec3 n=grad(p);
  if(!lit){lit=true;sh=shd(p+n*.1,L);a0=ao(p,n);t+=jit;}
  float h=clamp(d/ln,0.,1.);vec3 cb=comb(p);cb=normalize(cb-n*dot(cb,n)+1e-4);
  vec3 q=p-n*d-cb*ln*1.15*h*h;
  float tuft=ns(q*5.5+3.),n1=ns(q*27.),n2=ns(q*51.+7.);
  float top=(.42+.62*tuft)*(.35+.9*mix(n1,n2,.35));
  float den=smoothstep(-.02,.13,top-h);if(d<.0)den=1.;
  float dt=max(ln/15.,.0035);
  if(den>.01){
   float k=clamp(h/max(top,.12),0.,1.);
   vec3 root,tip;fcol(p,n,root,tip);root=pow(root,vec3(2.2));tip=pow(tip,vec3(2.2));
   vec3 c=mix(root,tip,smoothstep(.05,.95,k*.6+h*.5))*(.62+.76*mix(n1,n2,.4))*(.86+.28*tuft);
   vec3 T=normalize(n+cb*1.5*(.35+h));float TL=dot(T,L),TH=dot(T,H);
   float nl=clamp((dot(n,L)+.35)/1.35,0.,1.);float df=nl*(.55+.45*sqrt(max(1.-TL*TL,0.)))+.12*nl;
   float oc=mix(.30,1.12,smoothstep(0.,.85,k*.55+h*.6));
   float rim=pow(1.-max(n.z,0.),2.5);
   vec3 col=c*oc*(vec3(1.35,1.22,1.02)*2.15*df*mix(.4,1.,sh)+vec3(.70,.74,.92)*.62*a0*(.65+.35*n.y)+vec3(1.,.66,.42)*.34*a0+vec3(1.,.8,.55)*rim*(.35+.75*max(dot(n,B),0.))*h);
   col+=pow(max(1.-TH*TH,0.),24.)*.10*nl*sh*h*(tip+.15);
   float al1=1.-exp(-den*dt*115.);if(d<.0)al1=1.;
   acc+=(1.-al)*al1*col;al+=(1.-al)*al1;if(al>.985){acc/=al;al=1.;break;}
  }
  t+=min(dt,max(s.x*.8,.002));
 }
 if(al<.004){gl_FragColor=vec4(0.);return;}
 vec3 c=acc/al*EXPO;c=c*(1.+c/9.)/(1.+c*.42);c=pow(clamp(c,0.,1.),vec3(1./2.2));gl_FragColor=vec4(c*al,al);
}`;
// ---------- 小熊 ----------
const BEAR = `
#define VIEW vec2(uv.x*140.,160.-uv.y*160.)
float hd(vec3 p){vec3 m=mx(p);float d=el(p-vec3(0,1.45,.3),vec3(1.66,1.38,1.38));d=sm(d,el(m-vec3(.82,.98,.72),vec3(.86,.66,.74)),.55);d=sm(d,el(p-vec3(0,.90,1.62),vec3(.60,.43,.46)),.22);return d;}
float ears(vec3 p){vec3 m=mx(p)-vec3(1.36,2.52,.05);float d=el(m,vec3(.60,.60,.32));return max(d,-el(m-vec3(-.03,-.04,.42),vec3(.42,.42,.24)));}
float bd(vec3 p){return sm(el(p-vec3(0,-1.8,0),vec3(1.5,1.38,1.35)),el(p-vec3(0,-.6,0),vec3(1.14,1.,1.)),.6);}
const vec3 CR=vec3(.55,.29,.11),CT=vec3(.97,.69,.40),MR=vec3(.80,.62,.43),MT=vec3(1.,.93,.80),PR=vec3(.86,.45,.40),PT=vec3(1.,.66,.60);
`;
const FEET = `
vec3 fo(vec3 p){return mx(p)-vec3(1.12,-3.17,.55);}
float skin(vec3 p){return el(fo(p),vec3(.67,.55,.72));}
float pad(vec3 p){vec2 q=fo(p).xy;float d=length((q-vec2(0,-.10))/vec2(.33,.25))*.25-.25;d=min(d,length(q-vec2(-.33,.21))-.095);d=min(d,length(q-vec2(0,.31))-.105);return min(d,length(q-vec2(.33,.21))-.095);}
float occ(vec3 p){return min(skin(p),bd(p)+.05);}
float FL(vec3 p){return mix(.02,.17,smoothstep(.02,.22,p.z>.8?pad(p):1.));}
vec3 comb(vec3 p){return vec3(fo(p).xy,-.4);}
void fcol(vec3 p,vec3 n,out vec3 a,out vec3 b){float k=p.z>.8?smoothstep(.025,.0,pad(p)):0.;a=mix(CR,PR,k);b=mix(CT,PT,k);}
NOSOLID`;
const TORSO = `
float skin(vec3 p){return bd(p);}
float occ(vec3 p){return min(bd(p),hd(p)+.16);}
float FL(vec3 p){return .19;}
vec3 comb(vec3 p){return vec3(p.x*.35,-1.,.1);}
void fcol(vec3 p,vec3 n,out vec3 a,out vec3 b){float k=smoothstep(1.12,.86,length((p.xy-vec2(0,-1.85))/vec2(1.02,1.02))+.12*(ns(p*7.)-.5))*step(0.,p.z);a=mix(CR,MR,k);b=mix(CT,MT,k);}
NOSOLID`;
const armSrc = (a, b, pads) => `
float skin(vec3 p){return cone(mx(p),${a},${b},.36,.45);}
float pad(vec3 p){${pads ? `vec2 q=mx(p).xy-${pads};float d=length((q-vec2(0,-.09))/vec2(.22,.17))*.17-.17;d=min(d,length(q-vec2(-.21,.12))-.072);d=min(d,length(q-vec2(0,.21))-.078);return min(d,length(q-vec2(.21,.12))-.072);` : 'return 1.;'}}
float occ(vec3 p){return skin(p);}
float FL(vec3 p){return mix(.02,.155,smoothstep(.02,.2,p.z>${b}.z?pad(p):1.));}
vec3 comb(vec3 p){vec3 d=${b}-${a};d.x*=sign(p.x);return normalize(d)+vec3(0,-.3,0);}
void fcol(vec3 p,vec3 n,out vec3 a,out vec3 b){float k=p.z>${b}.z?smoothstep(.025,.0,pad(p)):0.;a=mix(CR,PR,k);b=mix(CT,PT,k);}
NOSOLID`;
const HEAD = face => `
#define FACE ${face}
float mline(vec2 q){
#if FACE==1
 return 9.;
#elif FACE==2
 return min(seg(q,vec2(0,.92),vec2(0,.80)),arc(q,vec2(0,.70),.19,-.10));
#else
 return min(seg(q,vec2(0,.92),vec2(0,.76)),min(arc(q,vec2(-.155,.76),.155,.10),arc(q,vec2(.155,.76),.155,.10)));
#endif
}
float eline(vec2 q){q.x=abs(q.x);
#if FACE==1
 return arc(q,vec2(.76,1.50),.25,-.21);
#elif FACE==3
 return arc(q,vec2(.76,1.28),.25,.13);
#elif FACE==2
 return seg(q,vec2(.55,1.90),vec2(.93,1.76))+.012;
#else
 return 9.;
#endif
}
float mouth(vec3 p){vec3 q=p-vec3(0,.80,2.05);return max(el(q,vec3(.25,.30,.26)),q.y);}
float skin(vec3 p){float d=min(hd(p),1e3);d=sm(d,ears(p),.12);
#if FACE==1
 d=max(d,-mouth(p));
#endif
 return d;}
float occ(vec3 p){return min(hd(p),ears(p));}
float eyeD(vec3 p){return length((mx(p).xy-vec2(.76,1.36))/vec2(1.,1.08));}
float FL(vec3 p){float l=.165;l=mix(.075,l,smoothstep(.5,1.05,length((p.xy-vec2(0,.95))/vec2(1.15,.95))));
 if(p.z>.8){
#if FACE==0||FACE==2
 l=min(l,mix(.03,.17,smoothstep(.30,.66,eyeD(p))));
#endif
 l=min(l,mix(.012,.17,smoothstep(.02,.16,min(mline(p.xy),eline(p.xy)))));
#if FACE==1
 l=min(l,mix(.01,.17,smoothstep(.0,.2,mouth(p))));
#endif
 }return l;}
vec3 comb(vec3 p){if(p.y>2.35&&abs(p.x)>.9)return vec3(sign(p.x)*.6,1.,-.2);vec2 q=p.xy-vec2(0,1.15);return vec3(q*vec2(1.,.8)+vec2(0,-.25),-.15);}
void fcol(vec3 p,vec3 n,out vec3 a,out vec3 b){a=CR;b=CT;vec3 m=mx(p);
 float e=smoothstep(.44,.30,length(m.xy-vec2(1.34,2.49)))*step(.02,p.z);a=mix(a,vec3(.72,.38,.28),e);b=mix(b,vec3(.99,.68,.53),e);
 float z=step(.8,p.z);float k=smoothstep(1.12,.9,length((p.xy-vec2(0,.88))/vec2(.66,.50))+.1*(ns(p*9.)-.5))*z;a=mix(a,MR,k);b=mix(b,MT,k);
 float c=smoothstep(.42,.08,length((m.xy-vec2(1.13,.95))/vec2(1.15,.9)))*z*.62;a=mix(a,vec3(.95,.42,.36),c);b=mix(b,vec3(1.,.55,.48),c);
#if FACE==0||FACE==2
 float o=smoothstep(.43,.32,eyeD(p))*z*.6;a=mix(a,vec3(.30,.15,.06),o);b=mix(b,vec3(.42,.22,.10),o);
#endif
 float w=smoothstep(.055,.03,min(mline(p.xy),eline(p.xy)))*z;a=mix(a,vec3(.16,.07,.04),w);b=mix(b,vec3(.20,.09,.05),w);
#if FACE==1
 float g=smoothstep(.03,.0,mouth(p))*z;float tg=smoothstep(.02,-.02,length((p.xy-vec2(0,.55))/vec2(1.1,.8))-.15);a=mix(a,mix(vec3(.50,.08,.08),vec3(1.,.48,.48),tg),g);b=mix(b,mix(vec3(.55,.10,.10),vec3(1.,.55,.55),tg),g);
#endif
}
vec2 solid(vec3 p){vec2 r=vec2(9.,0.);vec3 q=p-vec3(0,1.09,2.06);q.x/=1.+.9*clamp(q.y,-.16,.16)*2.;r=vec2(sm(el(q,vec3(.235,.155,.15)),el(q-vec3(0,-.08,.0),vec3(.12,.11,.12)),.08)*.8,1.);
#if FACE==0||FACE==2
 float e=el(mx(p)-vec3(.76,1.36,1.53),vec3(.325,.355,.25));if(e<r.x)r=vec2(e,2.);
#endif
 return r;}
void smat(vec3 p,vec3 n,float m,inout vec3 c,inout float g){
 if(m<1.5){c=vec3(.20,.10,.075)*(.85+.3*ns(p*60.));g=.28;vec2 h=(p.xy-vec2(-.06,1.17))/vec2(.11,.035);c=mix(c,vec3(.86,.76,.72),smoothstep(1.,.2,length(h))*.75);}
 else{vec2 q=p.xy-vec2(p.x<0.?-.76:.76,1.36);float r=length(q/vec2(.325,.355));
  c=mix(vec3(.05,.02,.012),mix(vec3(.22,.09,.03),vec3(.62,.32,.12),smoothstep(.15,-.24,q.y)),smoothstep(.40,.56,r)*smoothstep(.96,.72,r));g=.35;
  c=mix(c,vec3(1.45),smoothstep(.105,.085,length((q-vec2(-.085,.115))/vec2(1.,1.12))));
  c=mix(c,vec3(1.35),smoothstep(.05,.035,length(q-vec2(.095,-.105))));
#if FACE==2
  c=mix(c,vec3(.80,.93,1.1),smoothstep(.05,.0,abs(q.y+.235-.35*q.x*q.x))*.8);
#endif
 }}
`;
const O = {
  bear_feet: BEAR + FEET, bear_torso: BEAR + TORSO,
  bear_armsIdle: BEAR + armSrc('vec3(1.22,-.42,.75)', 'vec3(.92,-1.28,1.35)'),
  bear_armsHappy: BEAR + armSrc('vec3(1.25,-.25,.5)', 'vec3(1.98,1.72,.8)', 'vec2(1.99,1.80)'),
  bear_armsSad: BEAR + armSrc('vec3(1.30,-.55,1.0)', 'vec3(1.02,.34,2.0)'),
  bear_head: BEAR + HEAD(0), bear_headHappy: BEAR + HEAD(1), bear_headSad: BEAR + HEAD(2), bear_headBlink: BEAR + HEAD(3)
};
// ---------- 小兔（畫面範圍 x 20~120、y 8~152） ----------
const RABBIT = `
#define VIEW vec2(20.+uv.x*100.,152.-uv.y*144.)
mat2 rt(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec3 er(vec3 p){p=mx(p)-vec3(.68,2.08,.1);p.xy*=rt(.17);return p;}
float bod(vec3 p){return el(p-vec3(0,-1.62,0),vec3(1.24,1.3,1.18));}
float hed(vec3 p){vec3 m=mx(p);float d=el(p-vec3(0,.52,.3),vec3(1.42,1.22,1.25));d=sm(d,el(m-vec3(.70,.12,.72),vec3(.74,.56,.62)),.5);return sm(d,el(m-vec3(.16,.02,1.48),vec3(.27,.22,.24)),.12);}
float ear(vec3 p){vec3 e=er(p);return max(el(e,vec3(.36,1.08,.24)),-el(e-vec3(0,-.02,.27),vec3(.21,.86,.17)));}
float skin(vec3 p){vec3 m=mx(p);float d=min(bod(p),sm(hed(p),ear(p),.15));d=min(d,cone(m,vec3(1.05,-.72,.55),vec3(.80,-1.5,1.12),.27,.33));return min(d,el(m-vec3(.80,-2.62,.55),vec3(.64,.42,.74)));}
float occ(vec3 p){return skin(p);}
float ml(vec2 q){return min(seg(q,vec2(0,.12),vec2(0,-.02)),min(arc(q,vec2(-.12,-.02),.12,.08),arc(q,vec2(.12,-.02),.12,.08)));}
float ey(vec3 p){return length(mx(p).xy-vec2(.62,.52));}
float FL(vec3 p){float l=.145;if(p.z>.7&&p.y<1.4&&p.y>-.7){l=mix(.06,l,smoothstep(.3,1.1,length(p.xy-vec2(0,.1))));l=min(l,mix(.025,.15,smoothstep(.27,.54,ey(p))));l=min(l,mix(.012,.15,smoothstep(.02,.13,ml(p.xy))));}if(p.y>1.6)l=.10;return l;}
vec3 comb(vec3 p){if(p.y>1.7)return vec3(sign(p.x)*.2,1.,-.1);if(p.y>-.6)return vec3(p.xy-vec2(0,.35)+vec2(0,-.2),-.15);return vec3(p.x*.3,-1.,.1);}
void fcol(vec3 p,vec3 n,out vec3 a,out vec3 b){a=vec3(.80,.74,.76);b=vec3(1.,.99,.97);vec3 e=er(p),m=mx(p);
 float k=smoothstep(1.05,.85,length((e.xy-vec2(0,-.02))/vec2(.21,.86)))*step(1.35,p.y)*step(0.,e.z);a=mix(a,vec3(.93,.52,.55),k);b=mix(b,vec3(1.,.72,.74),k);
 float z=step(.7,p.z)*step(-.7,p.y);float c=smoothstep(.40,.05,length((m.xy-vec2(.98,.16))/vec2(1.1,.85)))*z*.6;a=mix(a,vec3(1.,.55,.58),c);b=mix(b,vec3(1.,.66,.68),c);
 float o=smoothstep(.39,.29,ey(p))*z*.45;a=mix(a,vec3(.35,.22,.2),o);b=mix(b,vec3(.5,.36,.33),o);
 float w=smoothstep(.045,.025,ml(p.xy))*z;a=mix(a,vec3(.30,.13,.14),w);b=mix(b,vec3(.38,.17,.18),w);}
vec2 solid(vec3 p){vec2 r=vec2(el(p-vec3(0,.20,1.72),vec3(.13,.09,.09)),1.);float e=el(mx(p)-vec3(.62,.52,1.36),vec3(.285,.32,.22));if(e<r.x)r=vec2(e,2.);
 float v=max(bod(p)-.13,max(p.y+.80,-(p.y+2.12)))-.03;if(v<r.x)r=vec2(v*.9,3.);for(int i=0;i<2;i++){float b=length(p-vec3(0,-1.25-.5*float(i),1.33))-.09;if(b<r.x)r=vec2(b,4.);}return r;}
void smat(vec3 p,vec3 n,float m,inout vec3 c,inout float g){
 if(m<1.5){c=vec3(1.,.50,.56);g=.3;}
 else if(m<2.5){vec2 q=p.xy-vec2(p.x<0.?-.62:.62,.52);float r=length(q/vec2(.285,.32));c=mix(vec3(.05,.02,.02),mix(vec3(.18,.07,.05),vec3(.55,.26,.18),smoothstep(.12,-.2,q.y)),smoothstep(.40,.56,r)*smoothstep(.96,.72,r));g=.35;c=mix(c,vec3(1.45),smoothstep(.092,.074,length(q-vec2(-.075,.10))));c=mix(c,vec3(1.35),smoothstep(.045,.03,length(q-vec2(.08,-.09))));}
 else if(m<3.5){float a=atan(p.x,p.z);vec2 k=vec2(a*22.,p.y*17.);float w=abs(sin(k.x+.9*abs(fract(k.y)-.5)));c=mix(vec3(.20,.46,.78),vec3(.42,.70,.96),w)*(.86+.2*abs(sin(k.y*3.14)));c=mix(c,vec3(.95,.97,1.),step(.45,fract(p.y*1.5+.1))*step(fract(p.y*1.5+.1),.62));g=.03;}
 else{c=vec3(1.,.80,.25);g=.5;}}
`;
O.rabbit = RABBIT;
(async () => {
  const out = process.argv[2], want = process.argv.slice(3);
  const b = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
  for (const [n, src] of Object.entries(O)) {
    if (want.length && !want.some(w => n.startsWith(w))) continue;
    const pg = await b.newPage(), t0 = Date.now();
    const [w, h] = n === 'rabbit' ? [320, 461] : [420, 480];
    const r = await pg.evaluate(async ({ src, w, h }) => {
      const SS = 3, T = 60, c = document.createElement('canvas'); c.width = w * SS; c.height = h * SS;
      const g = c.getContext('webgl', { preserveDrawingBuffer: true, premultipliedAlpha: true, antialias: false }); if (!g) return { err: 'no webgl' };
      const p = g.createProgram();
      for (const [t, s] of [[g.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'], [g.FRAGMENT_SHADER, src]]) {
        const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x);
        if (!g.getShaderParameter(x, g.COMPILE_STATUS)) return { err: g.getShaderInfoLog(x) }; g.attachShader(p, x);
      }
      g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) return { err: g.getProgramInfoLog(p) }; g.useProgram(p);
      g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const l = g.getAttribLocation(p, 'a'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
      g.viewport(0, 0, c.width, c.height); g.uniform2f(g.getUniformLocation(p, 'R'), c.width, c.height); g.enable(g.SCISSOR_TEST);
      const one = new Uint8Array(4);   // 小塊小塊算並等它算完，GPU 才不會逾時
      for (let y = 0; y < c.height; y += T) for (let x = 0; x < c.width; x += T) { g.scissor(x, y, T, T); g.drawArrays(g.TRIANGLES, 0, 3); g.readPixels(x, y, 1, 1, g.RGBA, g.UNSIGNED_BYTE, one); }
      const d = document.createElement('canvas'); d.width = w; d.height = h; const k = d.getContext('2d'); k.imageSmoothingQuality = 'high'; k.drawImage(c, 0, 0, w, h);
      return { u: d.toDataURL('image/webp', 0.86) };
    }, { src: LIB + src + MAIN, w, h });
    await pg.close();
    if (r.err) { console.log(n, 'ERR', r.err.slice(0, 500)); continue; }
    const buf = Buffer.from(r.u.split(',')[1], 'base64'); fs.writeFileSync(path.join(out, n + '.webp'), buf); console.log(n, buf.length, Date.now() - t0 + 'ms');
  }
  await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
