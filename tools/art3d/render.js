#!/usr/bin/env node
/*
 * 數學樂園的 3D 圖案：用 SDF 建模、WebGL 算光影，輸出透明 WebP（遊戲執行時不需要 3D，只用算好的圖）
 *   PLAYWRIGHT_PATH=<playwright 模組路徑> node tools/art3d/render.js tools/art3d/out [名稱開頭…]
 *   python tools/art3d/embed.py        （把 out/*.webp 嵌進 montessori_math_game.html）
 * 小熊各部位是正交投影、座標跟網頁裡 SVG 的 viewBox（140×160）一樣，衣服才對得上；改位置時兩邊要一起改。
 */
const {chromium}=require(process.env.PLAYWRIGHT_PATH || 'playwright'),fs=require('fs'),path=require('path');
const LIB=`
precision highp float; uniform vec2 R; uniform vec2 J;
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p){return ns(p)*.5+ns(p*2.1)*.27+ns(p*4.3)*.15;}
float sm(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float el(vec3 p,vec3 r){float a=length(p/r),b=length(p/(r*r));return a*(a-1.)/b;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
float cyl(vec3 p,float r,float h,float e){vec2 d=vec2(length(p.xz)-r+e,abs(p.y)-h+e);return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float box(vec3 p,vec3 b,float e){vec3 d=abs(p)-b+e;return min(max(d.x,max(d.y,d.z)),0.)+length(max(d,0.))-e;}
mat2 rt(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec2 U(vec2 a,vec2 b){return a.x<b.x?a:b;}
`;
const TAIL=(o)=>`
vec3 nrm(vec3 p){vec2 e=vec2(${o.eps||'.0015'},0);return normalize(vec3(map(p+e.xyy).x-map(p-e.xyy).x,map(p+e.yxy).x-map(p-e.yxy).x,map(p+e.yyx).x-map(p-e.yyx).x));}
float shd(vec3 p,vec3 l){float r=1.,t=.03;for(int i=0;i<44;i++){float d=occ(p+l*t);r=min(r,9.*d/t);t+=clamp(d,.015,.14);if(r<.01||t>3.5)break;}return smoothstep(0.,1.,clamp(r,0.,1.));}
float ao(vec3 p,vec3 n){float s=0.,k=1.;for(int i=1;i<6;i++){float d=.045*float(i);s+=(d-occ(p+n*d))*k;k*=.72;}return clamp(1.-2.3*s,0.,1.);}
void main(){
 vec2 uv=(gl_FragCoord.xy+J-.5*R)/R.y*2.; vec3 ro,rd; ${o.cam}
 float t=0.,hit=0.;vec2 m;for(int i=0;i<170;i++){m=map(ro+rd*t);if(m.x<.0008*(1.+t*.2)){hit=1.;break;}t+=m.x*${o.step||'.8'};if(t>${o.far||'14.'})break;}
 if(hit<.5){${o.miss||'gl_FragColor=vec4(0.);return;'}}
 vec3 p=ro+rd*t,n=nrm(p),L=normalize(vec3(-.55,.85,.62)),H=normalize(L-rd);
 vec3 c=vec3(.8);float g=.3,s=30.,ss=.15; mat(p,n,m.y,c,g,s,ss); c=pow(c,vec3(2.2));
 float nl=dot(n,L),sh=shd(p+n*.012,L),a=ao(p,n),fr=pow(1.-max(dot(n,-rd),0.),3.5);
 float df=mix(max(nl,0.),clamp((nl+.5)/1.5,0.,1.),ss*1.4);
 vec3 col=c*(vec3(1.35,1.25,1.08)*2.05*df*mix(.18,1.,sh)+vec3(.55,.72,1.)*.62*a*(.55+.45*n.y)+vec3(.95,.62,.38)*.32*a*clamp(.4-n.y*.6,0.,1.));
 col+=c*ss*vec3(1.,.55,.35)*.35*fr; 
 vec3 rf=reflect(rd,n); float win=smoothstep(.88,.97,dot(rf,normalize(vec3(-.5,.75,.75))));
 col+=g*(pow(max(dot(n,H),0.),s)*1.6*sh+win*.55*a+fr*.5*a*vec3(.8,.92,1.));
 ${o.fog||''}
 col=col*(1.+col/6.)/(1.+col*.62); col=pow(clamp(col,0.,1.),vec3(1./2.2)); gl_FragColor=vec4(col,1.);
}`;
const CAM=(el,dist,h,fov)=>`float E=${el};vec3 fw=normalize(vec3(0.,-sin(E),-cos(E)));ro=vec3(0.,${h},0.)-fw*${dist};vec3 u=normalize(vec3(0.,cos(E),-sin(E)));rd=normalize(fw*${fov}+vec3(1,0,0)*uv.x+u*uv.y);`;
const FOOD=CAM('.5','5.2','0.','4.4');
const OCC='float occ(vec3 p){return map(p).x;}';
const O={};
O.strawberry={w:176,h:176,cam:FOOD,src:`
vec3 q0(vec3 p){p.xy*=rt(.22);p.yz*=rt(-.12);return p;}
vec2 sd(vec3 q){float a=atan(q.z,q.x),v=q.y*5.2;float r=floor(v);float N=11.;float x=a/6.2831*N+mod(r,2.)*.5;return vec2(fract(x)-.5,fract(v)-.5);}
vec2 map(vec3 p){vec3 q=q0(p);float b=sm(el(q-vec3(0,.22,0),vec3(.74,.62,.72)),length(q-vec3(0,-.6,0))-.24,.62);
 vec2 s=sd(q);float w=smoothstep(.74,.35,q.y)*smoothstep(-.8,-.5,q.y);float d=length(s*vec2(.8,1.15));b+=.034*smoothstep(.42,.12,d)*w;b-=.026*smoothstep(.2,.05,d)*w;
 vec2 r=vec2(b*.8,1.);vec3 l=q-vec3(0,.76,0);for(int i=0;i<7;i++){vec3 k=l;k.xz*=rt(float(i)*.8976);k-=vec3(.36,-.02,0);k.xy*=rt(.42);k.y+=k.x*k.x*.7;r=U(r,vec2(el(k,vec3(.4,.05,.16))*.7,2.));}
 return U(r,vec2(cap(l,vec3(0),vec3(.08,.3,.02),.05),3.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){vec3 q=q0(p);if(m<1.5){vec2 k=sd(q);float w=smoothstep(.74,.35,q.y);c=mix(vec3(.93,.07,.09),vec3(1.,.42,.26),smoothstep(.45,.85,q.y));c=mix(c,vec3(1.,.82,.36),smoothstep(.19,.13,length(k*vec2(.8,1.15)))*w);g=.62;s=70.;ss=.5;}else{c=mix(vec3(.22,.58,.15),vec3(.5,.8,.25),clamp(n.y,0.,1.));g=.22;s=26.;ss=.4;}}`};
O.cookie={w:176,h:176,cam:CAM('.86','5.2','0.','4.6'),src:`
float ch(vec3 p){float d=9.;d=min(d,length(p-vec3(-.38,.16,.2))-.15);d=min(d,length(p-vec3(.3,.17,.36))-.14);d=min(d,length(p-vec3(.05,.19,-.1))-.15);d=min(d,length(p-vec3(.5,.15,-.18))-.13);d=min(d,length(p-vec3(-.3,.16,-.42))-.14);d=min(d,length(p-vec3(.16,.15,-.56))-.12);d=min(d,length(p-vec3(-.1,.16,.58))-.12);d=min(d,length(p-vec3(-.64,.12,-.1))-.11);return d;}
vec2 map(vec3 p){float b=cyl(p*vec3(1,1.,1),.88+.03*sin(atan(p.z,p.x)*5.),.19,.17);b-=.05*(1.-dot(p.xz,p.xz));b+=.05*(fb(p*4.5)-.45)+.018*(ns(p*19.)-.5);return U(vec2(b*.7,1.),vec2(ch(p)*.9,2.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){if(m<1.5){float k=fb(p*6.);c=mix(vec3(.72,.42,.17),vec3(.96,.72,.38),smoothstep(.25,.62,k));c=mix(c,vec3(.58,.31,.11),smoothstep(.72,.93,length(p.xz))*.7);g=.05;s=12.;ss=.3;}else{c=vec3(.27,.13,.07);g=.5;s=42.;ss=.05;}}`};
O.apple={w:176,h:176,cam:FOOD,src:`
vec2 map(vec3 p){vec3 q=p+vec3(0,.12,0);float a=atan(q.z,q.x);float b=length(vec2(length(q.xz)-.24,q.y*(.96-.1*q.y)))-.55-.018*cos(a*5.)*smoothstep(.3,-.6,q.y);
 vec2 r=vec2(b*.85,1.);vec3 l=p-vec3(0,.3,0);r=U(r,vec2(cap(l,vec3(0),vec3(.09,.56,0),.045),3.));vec3 k=p-vec3(.36,.78,.05);k.xy*=rt(-.45);k.xz*=rt(.25);k.y+=k.x*k.x*.5-abs(k.z)*.35;return U(r,vec2(el(k,vec3(.34,.05,.17))*.7,2.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){if(m<1.5){float a=atan(p.z,p.x),k=ns(vec3(a*9.,p.y*1.4,2.));c=mix(vec3(.86,.06,.07),vec3(.98,.36,.12),smoothstep(.55,.95,k)*.65);c=mix(c,vec3(.98,.82,.32),smoothstep(.42,.12,length(p.xz))*step(0.,p.y)*.85);c=mix(c,vec3(1.,.8,.5),smoothstep(.8,.92,ns(p*30.))*.35);g=.75;s=110.;ss=.35;}else if(m<2.5){c=vec3(.33,.68,.18)*(.85+.3*smoothstep(.02,.0,abs(p.z-.05)));g=.3;s=30.;ss=.4;}else{c=vec3(.42,.25,.12);g=.1;}}`};
O.sandwich={w:176,h:176,cam:CAM('.52','5.4','0.','4.35'),src:`
float tri(vec2 p,float r){p.y+=.28;const float k=1.7320508;p.x=abs(p.x)-r;p.y=p.y+r/k;if(p.x+k*p.y>0.)p=vec2(p.x-k*p.y,-k*p.x-p.y)/2.;p.x-=clamp(p.x,-2.*r,0.);return -length(p)*sign(p.y);}
float lay(vec3 p,float y,float h,float r,float e){vec2 q=p.xz;q.y=-q.y;vec2 d=vec2(tri(q*vec2(.86,1.),r)+e,abs(p.y-y)-h+e);return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
vec3 q0(vec3 p){p.x-=-.12;p.xz*=rt(.5);p.x+=.0;p.z+=.12;return p*1.16;}
vec2 map(vec3 p){p=q0(p);float b=min(lay(p,.42,.17,.9,.07),lay(p,-.42,.17,.9,.07))+.016*(ns(p*16.)-.5);vec2 r=vec2(b*.8,1.);
 float w=.05*sin(p.x*13.+p.z*5.)+.04*sin(p.z*17.);r=U(r,vec2((lay(p+vec3(0,w,0),.2,.05,1.02,.04))*.6,2.));r=U(r,vec2(lay(p,.075,.05,.95,.03),4.));r=U(r,vec2(lay(p,-.04,.065,.93,.05),5.));return U(r,vec2(lay(p+vec3(0,-w*.6,0),-.18,.05,.98,.04)*.6,3.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){vec3 q=q0(p);if(m<1.5){vec2 k=q.xz;k.y=-k.y;float e=tri(k*vec2(.86,1.),.9);c=mix(vec3(1.,.93,.77),vec3(.75,.45,.18),smoothstep(-.1,-.03,e));c*=.94+.12*ns(q*20.);g=.04;ss=.35;}else if(m<2.5){c=mix(vec3(.3,.66,.16),vec3(.66,.88,.32),ns(q*9.));g=.35;s=40.;ss=.5;}else if(m<3.5){c=vec3(.98,.66,.6);g=.25;ss=.5;}else if(m<4.5){c=vec3(1.,.76,.14);g=.4;s=40.;ss=.4;}else{c=vec3(.9,.16,.1);g=.6;s=60.;ss=.4;}}`};
O.cupcake={w:176,h:176,cam:CAM('.38','5.4','0.','4.35'),src:`
vec2 map(vec3 p){float a=atan(p.z,p.x);vec3 q=p+vec3(0,.52,0);float r0=.5+.2*(q.y+.36)+.022*cos(a*22.);vec2 d=vec2(length(q.xz)-r0,abs(q.y)-.38);vec2 r=vec2((min(max(d.x,d.y),0.)+length(max(d,0.))-.02)*.75,1.);
 float f=9.;for(int i=0;i<3;i++){float y=float(i);float R=.47-.155*y;vec3 k=p-vec3(0,-.06+.26*y,0);float tw=.035*sin(a*7.+y*2.+k.y*7.);f=sm(f,length(vec2(length(k.xz)-R*.62,k.y-.03*sin(a+y)))-(.27-.045*y)+tw,.06);}
 r=U(r,vec2(f*.7,2.));r=U(r,vec2(length(p-vec3(0,.78,0))-.2,3.));r=U(r,vec2(cap(p,vec3(0,.93,0),vec3(.1,1.12,0),.022),5.));
 float sp=9.;for(int i=0;i<13;i++){float k=float(i);float an=k*2.4;float y=.0+mod(k*.37,1.)*.44;float rr=.60-.62*y;vec3 c=vec3(cos(an)*rr,y,sin(an)*rr);vec3 t=vec3(sin(k*3.),cos(k*5.)*.5,cos(k*2.))*.05;sp=min(sp,cap(p,c-t,c+t,.026));}return U(r,vec2(sp,4.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){if(m<1.5){float a=atan(p.z,p.x);c=mix(vec3(.2,.55,.9),vec3(.72,.9,1.),smoothstep(-.3,.6,cos(a*22.)));g=.14;ss=.2;}else if(m<2.5){c=vec3(1.,.66,.78);g=.32;s=36.;ss=.6;}else if(m<3.5){c=vec3(.86,.04,.08);g=.85;s=120.;ss=.4;}else if(m<4.5){float k=floor(mod(atan(p.z,p.x)*3.,4.));c=k<1.?vec3(1.,.85,.15):k<2.?vec3(.25,.7,1.):k<3.?vec3(.5,.9,.3):vec3(1.,.45,.2);g=.5;}else{c=vec3(.3,.5,.15);}}`};
// 小熊／小兔：正交投影，座標跟原本 SVG viewBox 一樣（x 右、y 下），衣服才對得上
const ORTHO=(W,H)=>`vec2 q=vec2((gl_FragCoord.x+J.x)/R.x*${W}.,${H}.-(gl_FragCoord.y+J.y)/R.y*${H}.);ro=vec3((q.x-70.)/20.,-(q.y-80.)/20.,6.);rd=vec3(0,0,-1);`;
const E3=(x,y,rx,ry,rz,z)=>`el(p-vec3(${((x-70)/20).toFixed(3)},${(-(y-80)/20).toFixed(3)},${z.toFixed(3)}),vec3(${(rx/20).toFixed(3)},${(ry/20).toFixed(3)},${(rz/20).toFixed(3)}))`;
const FUR='.022*(ns(p*vec3(17.,8.,17.))-.5)+.014*(ns(p*36.)-.5)';
const bear={feet:`float f=min(${E3(48,144,16,11,17,.35)},${E3(92,144,16,11,17,.35)});vec2 r=vec2(f+${FUR},1.);float k=min(${E3(48,145,8.5,6,5,1.05)},${E3(92,145,8.5,6,5,1.05)});${[41,48,55,85,92,99].map(x=>`k=min(k,${E3(x,x%44==4||x==92?135.5:137.5,2.6,2.6,2.6,1.0)});`).join('')}return U(r,vec2(k,3.));`,
 torso:`float f=sm(${E3(70,116,34,28,28,0)},${E3(70,90,25,20,21,0)},.5);vec2 r=vec2(f+${FUR},1.);return U(r,vec2(${E3(70,115,23,21,10,1.03)}+.012*(ns(p*24.)-.5),2.));`,
 head:`float f=${E3(70,53,35,30,29,.35)};f=sm(f,min(${E3(42,28,15,15,8,.1)},${E3(98,28,15,15,8,.1)}),.22);f=max(f,-min(${E3(42,28,8.5,8.5,6,.52)},${E3(98,28,8.5,8.5,6,.52)}));vec2 r=vec2(f*.85+${FUR},1.);r=U(r,vec2(min(${E3(42,28,9,9,3,.3)},${E3(98,28,9,9,3,.3)}),3.));r=U(r,vec2(${E3(70,63,16,12,12,1.55)}+.01*(ns(p*24.)-.5),2.));return U(r,vec2(${E3(70,57,6.2,4.4,4.5,2.12)},4.));`};
const arm=(a,b,r,pads)=>`float f=min(cap(p,${a},${b},${r}),cap(p,${a.replace('vec3(-','vec3(')},${b.replace('vec3(-','vec3(')},${r}));vec2 q=vec2(f+${FUR},1.);return U(q,vec2(min(${pads}),3.));`;
bear.armsIdle=arm('vec3(-1.35,-.45,.75)','vec3(-.98,-1.38,1.35)','.44',`${E3(51,109,5.5,4.5,3.2,1.72)},${E3(89,109,5.5,4.5,3.2,1.72)}`);
bear.armsHappy=arm('vec3(-1.35,-.05,.5)','vec3(-1.98,1.82,.8)','.44',`${E3(29.5,42,6.2,5.6,3.2,1.17)},${E3(110.5,42,6.2,5.6,3.2,1.17)}`);
bear.armsSad=arm('vec3(-1.4,-.2,1.1)','vec3(-.95,1.02,2.0)','.4',`${E3(51,58.5,5,5,3.2,2.33)},${E3(89,58.5,5,5,3.2,2.33)}`);
const FURMAT=`void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){float k=ns(p*vec3(26.,13.,20.));if(m<1.5){c=mix(vec3(.72,.42,.19),vec3(.95,.64,.35),k*.75+.15)*mix(.62,1.06,smoothstep(.1,.95,n.z));g=.03;s=9.;ss=.22;}else if(m<2.5){c=mix(vec3(.95,.83,.66),vec3(1.,.95,.84),k)*mix(.75,1.,smoothstep(.1,.9,n.z));g=.03;s=9.;ss=.25;}else if(m<3.5){c=vec3(.98,.68,.58);g=.12;s=20.;ss=.55;}else{c=vec3(.22,.1,.06);g=.75;s=70.;ss=.05;}}`;
for(const k in bear)O['bear_'+k]={w:350,h:400,cam:ORTHO(140,160),step:'.7',eps:'.004',src:`vec2 map(vec3 p){${bear[k]}}\n${k==='torso'||k==='feet'?`float hd(vec3 p){return ${E3(70,53,35,30,29,.35)};} float bd(vec3 p){return ${E3(70,116,34,28,28,0)};} float occ(vec3 p){return min(map(p).x,${k==='torso'?'hd(p)+.12':'bd(p)+.1'});}`:OCC}\n${FURMAT}`};
const RX=(x,y,a,b,c,z)=>E3(x+20,y+8,a,b,c,z);
O.rabbit={w:280,h:400,cam:`vec2 q=vec2(20.+(gl_FragCoord.x+J.x)/R.x*100.,8.+144.-(gl_FragCoord.y+J.y)/R.y*144.);ro=vec3((q.x-70.)/20.,-(q.y-80.)/20.,6.);rd=vec3(0,0,-1);`,step:'.65',eps:'.004',src:`
vec3 ear(vec3 p){p.x=abs(p.x);p-=vec3(.7,2.12,.1);p.xy*=rt(.16);return p;}
vec2 map(vec3 p){float b=sm(${RX(50,105,27,29,25,0)},${RX(50,63,31,27,27,.35)},.18);vec3 e=ear(p);float er=max(el(e,vec3(.42,1.2,.26)),-el(e-vec3(0,-.05,.26),vec3(.24,.94,.16)));b=sm(b,er,.12);
 vec3 a=p;a.x=abs(a.x);b=min(b,cap(a,vec3(1.12,-.75,.45),vec3(.98,-1.55,1.05),.33));b=min(b,min(${RX(33,130,15,8.5,17,.5)},${RX(67,130,15,8.5,17,.5)}));b=sm(b,min(${RX(44,71,8,6.5,6,1.5)},${RX(56,71,8,6.5,6,1.5)}),.1);
 vec2 r=vec2(b*.85+(${FUR})*.45,1.);r=U(r,vec2(el(e-vec3(0,-.05,.1),vec3(.24,.94,.1)),3.));
 float v=max(${RX(50,105,28.6,30.4,26.6,0)},max(p.y+.92,-(p.y+2.12)));r=U(r,vec2(v,5.));for(int i=0;i<2;i++)r=U(r,vec2(length(p-vec3(0,-1.2-.5*float(i),1.36))-.085,6.));
 vec3 y=p;y.x=abs(y.x);r=U(r,vec2(el(y-vec3(.6,.72,1.5),vec3(.21,.25,.16)),4.));return U(r,vec2(${RX(50,67,3.8,2.8,3,1.86)},7.));}
${OCC}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){float k=ns(p*vec3(26.,13.,20.));if(m<1.5){c=mix(vec3(.88,.85,.9),vec3(1.,.99,.98),k)*mix(.68,1.,smoothstep(.05,.9,n.z));float ck=min(length(vec2(abs(p.x)-.98,p.y-.2)),9.);c=mix(vec3(1.,.62,.68),c,smoothstep(.12,.42,ck)*.55+.45);float mx=abs(p.x),my=p.y-.02+.13*sin(min(mx/.36,1.)*3.1416);if(p.z>1.&&mx<.36)c=mix(vec3(.4,.2,.25),c,smoothstep(.02,.05,abs(my)));g=.03;s=9.;ss=.25;}else if(m<3.5){c=vec3(1.,.66,.72);g=.08;ss=.6;}else if(m<4.5){c=vec3(.09,.05,.07);g=1.;s=160.;ss=0.;}else if(m<5.5){c=mix(vec3(.2,.52,.86),vec3(.3,.64,.95),step(.5,fract(p.x*3.)));g=.08;ss=.2;}else if(m<6.5){c=vec3(1.,.82,.25);g=.7;s=60.;}else{c=vec3(.95,.42,.5);g=.6;s=60.;ss=.4;}}`};
// 盤子、籃子：九宮格貼圖（border-image），從正上方看
const TOP=`ro=vec3(uv*1.0,6.);rd=vec3(0,0,-1);`;
const RB=`float rb(vec2 p,float b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}`;
O.plate={w:240,h:240,cam:TOP,src:`${RB}
float occ(vec3 p){return 1.;}   // 九宮格會重複拼貼，不能有投影
vec2 map(vec3 p){float d=rb(p.xy,.93,.5);float h=.10+.16*smoothstep(-.36,-.12,d)-.10*smoothstep(-.10,.0,d);float z=p.z-h;return vec2(max(z*.6,d),1.);}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){float d=rb(p.xy,.93,.5);c=mix(vec3(.97,.98,1.),vec3(.35,.62,.9),smoothstep(.022,.01,abs(d+.075)));g=.4;s=60.;ss=.3;}`};
O.basket={w:240,h:240,cam:TOP,eps:'.003',src:`${RB}
float occ(vec3 p){return 1.;}   // 九宮格會重複拼貼，不能有投影
float wv(vec2 q){vec2 c=floor(q),f=fract(q)-.5;float o=mod(c.x+c.y,2.);float a=o<.5?f.y:f.x,b=o<.5?f.x:f.y;return sqrt(max(.25-a*a,0.))*(.75+.25*cos(b*3.1416));}
vec2 map(vec3 p){float d=rb(p.xy,.93,.42);float h=.05*wv(p.xy*10.);float rim=.085*sqrt(max(1.-pow((d+.12)/.115,2.),0.));float tw=.03*sin((p.x+p.y)*34.+0.)*smoothstep(.0,.05,rim);h=max(h,step(abs(d+.12),.115)*(.26+rim*1.6+tw));return vec2(max((p.z-h)*.45,d+.002),abs(d+.12)<.115?2.:1.);}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){float k=ns(p*vec3(40.,40.,3.));c=m<1.5?mix(vec3(.72,.46,.2),vec3(.93,.68,.36),k):mix(vec3(.6,.33,.12),vec3(.84,.54,.24),k);g=.12;s=20.;ss=.15;}`};
O.tree={w:260,h:320,cam:CAM('.12','7.5','0.','4.6'),step:'.75',eps:'.004',src:`
float cr(vec3 p){p.y-=.42;float d=length(p-vec3(0,.45,0))-.62;d=sm(d,length(p-vec3(.56,.02,.1))-.5,.1);d=sm(d,length(p-vec3(-.56,0,.12))-.52,.1);d=sm(d,length(p-vec3(.05,-.05,.42))-.5,.1);return d+.11*(ns(p*5.)-.5)+.07*(ns(p*13.)-.5);}
vec2 map(vec3 p){vec2 r=vec2(cr(p),1.);float a=atan(p.z,p.x);float k=max(length(p.xz)-.15-.1*exp(-(p.y+1.45)*4.)-.012*sin(a*9.),abs(p.y+.75)-.72);return U(r,vec2(k,2.));}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){if(m<1.5){c=mix(vec3(.2,.52,.15),vec3(.6,.86,.3),ns(p*9.)*.8+.12);g=.03;ss=.35;}else{c=mix(vec3(.36,.21,.11),vec3(.66,.43,.25),ns(p*vec3(16.,2.,16.)));g=.03;}}`};
O.cloud={w:320,h:170,cam:CAM('.05','7.5','0.','4.4'),step:'.75',eps:'.004',src:`
vec2 map(vec3 p){float d=length(p-vec3(-.1,.18,0))-.62;d=sm(d,length(p-vec3(.72,-.08,.1))-.48,.25);d=sm(d,length(p-vec3(-.85,-.1,.05))-.46,.25);d=sm(d,length(p-vec3(1.2,-.25,0))-.3,.25);d=sm(d,length(p-vec3(-1.3,-.26,0))-.28,.25);d=max(d,-(p.y+.5));return vec2(d+.07*(ns(p*4.)-.5),1.);}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){c=vec3(1.);g=0.;ss=.7;}`};
O.meadow={w:1000,h:300,ss:1.5,tile:100,fmt:.75,cam:`ro=vec3(0.,1.7,7.);rd=normalize(vec3(uv.x,uv.y-.52,-3.));`,far:'19.',step:'.7',eps:'.01',src:`
vec2 map(vec3 p){float y=p.y+.2-1.5*exp(-pow((p.x+5.)*.2,2.)-pow((p.z+7.)*.2,2.))-1.9*exp(-pow((p.x-6.)*.17,2.)-pow((p.z+10.)*.17,2.))-.07*ns(vec3(p.x*2.2,0.,p.z*2.2))-.035*ns(vec3(p.x*13.,1.,p.z*13.));return vec2(y*.8,1.);}
void mat(vec3 p,vec3 n,float m,inout vec3 c,inout float g,inout float s,inout float ss){float k=ns(vec3(p.x*22.,1.,p.z*14.))*.6+ns(p*3.)*.4;c=mix(vec3(.33,.64,.17),vec3(.66,.88,.34),k);g=0.;ss=.35;}`,
 fog:'col=mix(col,vec3(.62,.86,.72),1.-exp(-max(t-8.,0.)*.04));'};
(async()=>{const out=process.argv[2],want=process.argv.slice(3);const b=await chromium.launch({channel:'msedge',args:['--use-angle=d3d11','--ignore-gpu-blocklist','--enable-gpu']});const pg=await b.newPage();
for(const [n,o] of Object.entries(O)){if(want.length&&!want.some(w=>n.startsWith(w)))continue;const src=LIB+o.src+(o.src.includes('float occ')?'':OCC)+TAIL(o);const t=Date.now();
 const r=await pg.evaluate(async({src,w,h,q,SS,T})=>{const one=new Uint8Array(4),c=document.createElement('canvas');c.width=w*SS;c.height=h*SS;const g=c.getContext('webgl',{preserveDrawingBuffer:true,premultipliedAlpha:true,antialias:false});if(!g)return{err:'no webgl'};
  const mk=(t,s)=>{const x=g.createShader(t);g.shaderSource(x,s);g.compileShader(x);if(!g.getShaderParameter(x,g.COMPILE_STATUS))throw new Error(g.getShaderInfoLog(x));return x};
  const p=g.createProgram();try{g.attachShader(p,mk(g.VERTEX_SHADER,'attribute vec2 a;void main(){gl_Position=vec4(a,0,1);}'));g.attachShader(p,mk(g.FRAGMENT_SHADER,src))}catch(e){return{err:e.message}}g.linkProgram(p);if(!g.getProgramParameter(p,g.LINK_STATUS))return{err:g.getProgramInfoLog(p)};g.useProgram(p);
  g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);g.enableVertexAttribArray(0);g.bindAttribLocation(p,0,'a');const l=g.getAttribLocation(p,'a');g.enableVertexAttribArray(l);g.vertexAttribPointer(l,2,g.FLOAT,false,0,0);
  g.viewport(0,0,c.width,c.height);g.uniform2f(g.getUniformLocation(p,'R'),c.width,c.height);g.enable(g.SCISSOR_TEST);for(let y=0;y<c.height;y+=T)for(let x=0;x<c.width;x+=T){g.scissor(x,y,T,T);g.drawArrays(g.TRIANGLES,0,3);if(T<128){g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,one)}}g.finish();
  const d=document.createElement('canvas');d.width=w;d.height=h;const k=d.getContext('2d');k.imageSmoothingQuality='high';k.drawImage(c,0,0,w,h);const u=d.toDataURL('image/webp',q);const dbg=g.getExtension('WEBGL_debug_renderer_info');g.getExtension('WEBGL_lose_context').loseContext();return{u,gpu:dbg&&g.getParameter(dbg.UNMASKED_RENDERER_WEBGL)}},{src,w:o.w,h:o.h,q:o.fmt||.88,SS:o.ss||2,T:o.tile||128});
 if(r.err){console.log(n,'ERR',r.err.slice(0,400));continue}const buf=Buffer.from(r.u.split(',')[1],'base64');fs.writeFileSync(path.join(out,n+'.webp'),buf);console.log(n,buf.length,Date.now()-t+'ms')}
await b.close()})().catch(e=>{console.error(e);process.exit(1)});
