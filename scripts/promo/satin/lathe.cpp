// Millimetres, Z up. Small public Embree 4 C API subset for the installed shared library.
#include <bits/stdc++.h>
using namespace std;
using H=void*;
struct alignas(16) Ray{float x,y,z,near,dx,dy,dz,time,far;unsigned mask,id,flags;};
struct alignas(16) Hit{Ray ray;float nx,ny,nz,u,v;unsigned prim,geom,inst[12];};
extern "C"{
H rtcNewDevice(const char*);H rtcNewScene(H);H rtcNewGeometry(H,int);
void* rtcSetNewGeometryBuffer(H,int,unsigned,int,size_t,size_t);
void rtcCommitGeometry(H);unsigned rtcAttachGeometry(H,H);void rtcReleaseGeometry(H);
void rtcCommitScene(H);void rtcReleaseScene(H);
void rtcIntersect1(H,Hit*,void*);void rtcOccluded1(H,Ray*,void*);
}
struct V{
 float x=0,y=0,z=0;
 V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};}
 V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};}
 V operator*(float k)const{return{x*k,y*k,z*k};}
 V operator*(V k)const{return{x*k.x,y*k.y,z*k.z};}
 float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
 V cross(V b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
 V unit()const{return *this*(1/sqrtf(dot(*this)+1e-25f));}
 V rz(float a)const{return{x*cosf(a)-y*sinf(a),y*cosf(a)+x*sinf(a),z};}
 V rx(float a)const{return{x,y*cosf(a)-z*sinf(a),z*cosf(a)+y*sinf(a)};}
};
const V Z{0,0,1},X{1,0,0},Y{0,1,0},O{-143,0,0},P{62,193,20};
const float T=2*M_PI;
float sat(float x){return max(0.f,min(1.f,x));}
float ease(float x){x=sat(x);return x*x*(3-2*x);}
float step(float a,float b,float t){return ease((t-a)/(b-a));}
V lerp(V a,V b,float v){return a+(b-a)*v;}
H dev,scene;
vector<V> points,normals;vector<array<unsigned,3>> tris;vector<int> mat;
enum{BASE,ALLOY,INK,JADE,GOLD,GLASS,GROOVE,LABEL,BEAM,SILK,IVORY,COPPER,RED,BLUE};
float tilt,swivel,phase,F;
bool moving;
V arm(V v){return moving?P+(v-P).rx(-tilt).rz(swivel):v;}
void tri(int m,V a,V b,V c,V A={},V B={},V C={}){
 unsigned i=points.size();
 for(V v:{a,b,c})points.push_back(arm(v));
 for(V n:{A,B,C})normals.push_back(moving?n.rx(-tilt).rz(swivel):n);
 tris.push_back({i,i+1,i+2});mat.push_back(m);
}
void quad(int m,V a,V b,V c,V d){tri(m,a,b,c);tri(m,a,c,d);}
void shaft(int m,V a,V b,float r,float r2=-1,int n=48,bool flat=false){
 if(r2<0)r2=r;
 V z=(b-a).unit(),x=z.cross(fabs(z.z)<.9?Z:X).unit(),y=z.cross(x);
 V dir=z*((r-r2)/sqrtf((b-a).dot(b-a)));
 for(int i=0;i<n;i++){
  float f=T*i/n,g=T*(i+1)/n;
  V v=x*cosf(f)+y*sinf(f),w=x*cosf(g)+y*sinf(g);
  V l=a+v*r,h=a+w*r,j=b+v*r2,k=b+w*r2;
  V A=flat?V{}:(v+dir).unit(),B=flat?V{}:(w+dir).unit();
  tri(m,l,h,j,A,B,A);tri(m,j,h,k,A,B,B);
  tri(m,a,h,l);tri(m,b,j,k);
 }
}
// Stepped bevel rings with rounded corners and unequal front and rear widths.
void body(int m,V p,float w,float l,float h,float bevel,float taper=1,float yaw=0){
 vector<V> last;
 for(int i=0;i<4;i++){
  vector<V> v;
  float d=(i==0||i==3)?bevel*.72:0;
  float z=i==0?0:i==1?bevel:i==2?h-bevel:h;
  for(int k=0;k<4;k++)for(int j=0;j<=5;j++){
   float a=T*(k+j/5.f)/4;
   float x=(k==1||k==2?-1:1)*(w*.5-bevel)+(bevel-d)*cosf(a);
   float y=(k>=2?-1:1)*(l*.5-bevel)+(bevel-d)*sinf(a);
   v.push_back(p+V{x*(1+(taper-1)*(.5f-y/l)),y,z}.rz(yaw));
  }
  for(int j=0;j<24;j++){
   int k=(j+1)%24;
   if(i)quad(m,last[j],last[k],v[k],v[j]);
   if(!i||i==3)tri(m,p+Z*z,v[j],v[k]);
  }
  last=v;
 }
}
void screw(V p,float r){
 shaft(INK,p,p+Z*.21,r*1.24);shaft(ALLOY,p+Z*.21,p+Z*.49,r,r*.86);
 shaft(BASE,p+Z*.49,p+Z*.5,r*.54,-1,6,true);
}
void player(){
 moving=false;
 body(BASE,{-55,40,-32},810,730,22,5);
 shaft(ALLOY,O-Z*10,O-Z*3,155,-1,220);shaft(INK,O-Z*3,O-Z*1.8,152,-1,220);
 shaft(GROOVE,O-Z*1.8,O-Z*.058,150,-1,320);
 shaft(LABEL,O,O+Z*.1,48,-1,130);shaft(INK,O,O+Z*.13,34);
 shaft(ALLOY,O,O+Z*7,3.6);shaft(ALLOY,O+Z*7,O+Z*7.6,3.6,3);
 for(int i=0;i<38;i++){
   V v=X.rz(i*T/38-phase);
   shaft(INK,O+v*43+Z*.14,O+v*(i%4?45:47)+Z*.14,.24,-1,6);
 }
 // Recessed V-cut spiral. Flatten the pitch for the fraction of a turn under the diamond.
 for(int i=0;i<64;i++){
   float r=143+(i-31)*.208;
   int n=310;
   auto position=[&](int j,float dr,float h){
     float a=-.34f+.68f*j/n;
     float lead=.208f*(a+phase-3.5f*(1.6f-.5f))/T;
     if(i==31)lead=.208f*(min(0.f,a+phase-3.85f)+max(0.f,a+phase-3.85f-2.9f))/T;
     float edge=step(46,69,F)*step(0,6,i)*(1-step(56,63,i))*step(0,.065,.34f-abs(a));
     h=-.058+(h+.058)*edge;

     float R=r+dr+lead*(i==31?1.f:min(1.f,abs(i-31)*.24f));
     return V{R*cosf(a)-143,R*sinf(a),h};
   };
   float rr[]={-.072,-.056,0,.056,.072,.158},hh[]={0,-.003,-.045,-.003,0,0};
   for(int j=0;j<n;j++)for(int k=0;k<5;k++)
    quad(GROOVE,position(j,rr[k],hh[k]),position(j+1,rr[k],hh[k]),position(j+1,rr[k+1],hh[k+1]),position(j,rr[k+1],hh[k+1]));
 }
 if(F==210){points.clear();tris.clear();normals.clear();mat.clear();}
 // Turned bearing housing and gimbal.
 shaft(INK,P-Z*30,P-Z*22,28);shaft(ALLOY,P-Z*22,P-Z*20,26,25);
 shaft(BASE,P-Z*20,P-Z*8,23);shaft(JADE,P-Z*8,P-Z*7,22);
 shaft(ALLOY,P-Z*7,P+Z*4,20);shaft(INK,P+Z*4,P+Z*6,19);
 for(int j=0;j<6;j++)screw(P+X.rz(T*j/6)*16+Z*6,1.45);
 moving=true;
 shaft(ALLOY,P-X*21,P+X*21,9);shaft(INK,P+X*21,P+X*22,7);
 shaft(ALLOY,P-Z*3,P+Z*11,11);shaft(INK,P+Z*11,P+Z*12,8);
 V u{.38,.925,0};shaft(ALLOY,P,P+u*75,5);shaft(BASE,P+u*26,P+u*62,17);
 for(int i=0;i<14;i++)shaft(ALLOY,P+u*(27+2.4*i),P+u*(27.7+2.4*i),17.1);
 V prev=P;
 for(int i=1;i<=60;i++){
   float t=i/60.f;
   V q=lerp(P,{0,27,16},t)+X*(9*sinf(T*t)*t);
   shaft(ALLOY,prev,q,4.3,-1,24);prev=q;
 }
 shaft(INK,{0,23,16},{1,34,16},5.2);shaft(ALLOY,{0,25,16},{.3,28,16},5.7);
 body(INK,{0,12,14},17,29,4,1.1,.8);
 body(ALLOY,{0,10,17.9},14,23,.8,.27,.77);
 for(float x:{-4.7f,4.7f}){
   body(BASE,{x,10,18.65},2.8,13,.28,.11);
   screw({x,8,18.9},1.6);
 }
 shaft(ALLOY,{6,11,17},{23,13,23},1.05);
 shaft(INK,{22,13,22.6},{29,14,26},1.6,2);
 // Metal mounting flange, suspended body and a U-shaped removable stylus grip.
 body(ALLOY,{0,10,13},13.6,17,1,.37,.92);
 body(INK,{0,9.8,7},12.5,16.5,6,.65,.85);
 body(BASE,{0,8.95,4.58},11.8,14.8,2.5,.62,.76);
 body(JADE,{0,8.3,4.12},11.6,14,.52,.18,.8);
 body(SILK,{0,9,3.55},9.7,12,.6,.2,.75);
 body(INK,{0,11.7,1.64},8.7,6.8,2.1,.45,.73);
 for(float sign:{-1,1}){
   body(BASE,{sign*3.13f,6,1.68},2.32,8.7,2,.5,.55);
   body(JADE,{sign*3.35f,5.4,2.85},1.96,8,.33,.13,.68);
   for(int i=0;i<4;i++)body(INK,{sign*5.94f,10+i*1.25f,8.3},.48,.49,3,.2);
   for(int j=0;j<2;j++){
     V post{sign*3,17.7f,8.55f+2.65f*j};
     shaft(GOLD,post,post+Y*3.2,.53);
     shaft(ALLOY,post+Y*2,post+Y*4,.68);
     V last=post+Y*4;
     for(int i=1;i<=24;i++){
       float t=i/24.f;
       V q=lerp(post+Y*4,{sign*1.2f,30,14},t)+V{sign*(3+j)*sinf(3.14159f*t),0,-(2.2f-j)*sinf(3.14159f*t)};
       shaft(j?(sign>0?IVORY:JADE):(sign>0?RED:BLUE),last,q,.36,-1,14);last=q;
     }
   }
 }
 // The bore and cantilever share an axis. Only the elastomer at the back grips it.
 V base{0,0,.384},axis=V{0,1,.354}.unit(),side=axis.cross(X);
 auto collar=[&](float start,float end,float inner,float outer,int metal){
    for(int i=0;i<56;i++){
      float a=T*i/56,b=T*(i+1)/56;
      V r=X*cosf(a)+side*sinf(a),s=X*cosf(b)+side*sinf(b);
      V lo=base+axis*start,hi=base+axis*end;
      quad(metal,lo+r*outer,lo+s*outer,hi+s*outer,hi+r*outer);
      quad(INK,lo+r*inner,lo+s*inner,hi+s*inner,hi+r*inner);
      for(V o:{lo,hi})quad(metal,o+r*inner,o+s*inner,o+s*outer,o+r*outer);
    }
 };
 collar(4.88,7.85,.705,1.32,INK);
 collar(4.82,4.96,.69,1.14,ALLOY);
 collar(5.1,5.32,.705,1.34,GOLD);
 collar(6.35,7.72,.237,.706,SILK);
 collar(7.72,8.7,0,1.28,BASE);
 // The tail terminates at the suspension. The underside of the flattened nose carries the shank.
 shaft(ALLOY,base+axis*.23,base+axis*6.48,.126,.238,48);
 body(ALLOY,{0,.13,.271},.31,.55,.226,.054,.86);
 shaft(GOLD,{0,0,.271},{0,0,.181},.098,.081,20);
 shaft(GLASS,{0,0,.181},{0,0,.048},.081,.056,12,true);
 shaft(GLASS,{0,0,.048},{0,0,-.045},.056,0,12,true);
 moving=false;
}
Ray ray(V a,V b){return {a.x,a.y,a.z,.0002,b.x,b.y,b.z,0,2000,~0u,0,0};}
V lamp=V{-.48,-.6,1}.unit(),rim=V{-.35,.85,.55}.unit();
V sky(V r){
 float h=r.z;
 float k=expf(-12*(h-.16f)*(h-.16f));
 return V{.004,.009,.02}+V{.013,.027,.047}*k+V{.08,.09,.13}*sat(h);
}
V shade(V o,V d,int rec=0){
 Hit hit;hit.ray=ray(o,d);hit.geom=~0u;
 rtcIntersect1(scene,&hit,nullptr);if(hit.geom==~0u)return sky(d);
 V p=o+d*hit.ray.far;int i=hit.prim,m=mat[i];
 V n=normals[3*i];
 if(n.dot(n)>.1)n=(n*(1-hit.u-hit.v)+normals[3*i+1]*hit.u+normals[3*i+2]*hit.v).unit();
 else n=V{hit.nx,hit.ny,hit.nz}.unit();
 if(n.dot(d)>0)n=n*-1;
 if(m==BEAM)return lerp({1.3,6,4},{.017,.03,.045},step(120,127,F));
 float incidence=sat(-n.dot(d));
 V reflection=d+n*(2*incidence);
 V palette[]={{.009,.015,.028},{.67,.73,.78},{.009,.014,.025},{.034,.85,.62},{.83,.54,.23},{.64,.95,1},{.014,.022,.036},{.056,.55,.4},{0,1,1},{.17,.22,.27},{1,1,1},{.7,.22,.1},{.91,.032,.023},{.028,.24,.99}};
 V color=palette[m];
 bool metal=m==ALLOY||m==GOLD||m==COPPER||m==GLASS;
 float a=sat(n.dot(lamp)),b=sat(n.dot(rim));
 if(!rec){
  if(a>0){Ray l=ray(p+n*.0005,lamp);rtcOccluded1(scene,&l,nullptr);if(l.far<0)a*=.13;}
  if(b>0){Ray l=ray(p+n*.0005,rim);rtcOccluded1(scene,&l,nullptr);if(l.far<0)b*=.08;}
 }
 float gloss=metal?.87:m==GROOVE?.26:.028;
 float fres=1-incidence;gloss+=(1-gloss)*fres*fres*fres*.7;
 V light=V{1,.84,.8}*a+V{.14,1.12,1.45}*b+V{.17,.22,.28};
 V env=sky(reflection);
 float spec=powf(sat(reflection.dot(lamp)),metal?74:42)*a*6;
 V bands=V{1,.96,.84}*(spec+3*powf(sat(reflection.dot(rim)),60)*b);
 float w=reflection.x*.65+reflection.y*.54;
 float line=expf(-330*(w+.28)*(w+.28));
 bands=bands+V{.7,1,1.1}*(line*1.4)+V{1,.8,.67}*powf(sat(1-abs(reflection.z-.46f)*4),4);
 if(m==GROOVE){
  V v=p-O;float r=sqrtf(v.x*v.x+v.y*v.y),alpha=atan2f(v.y,v.x);
  float s=cosf(alpha*2+1.15);
  float marks=.76+step(69,94,F)*(.115*sinf(60*r)+.062*sinf(107*r));
  float wear=powf(.5+.5*sinf(r*437+alpha*8+phase*8),7);
  light=light*(.35+.4*a+.25*b);
  bands=bands*.14+V{.14,.37,.49}*((.18+.95*powf(abs(s),8))*(.4+b)*marks);
  color=color*(.4+marks+wear*.12*step(89,104,F));
  float lines=step(50,55,r)*(1-step(145,148,r))*(1-step(75,90,F));
  bands=bands*(1-lines*(.29+.19*cosf(r*4.6+phase*.05f)));
  if(F>60){
   float land=step(60,82,F);
   float scratch=step(.8,1.0,sinf(r*147+1.55*sinf((alpha+phase)*5)))*(.5+.5*cosf((alpha+phase)*27));
   color=color*(1+land*scratch*.21);
   bands=bands*(1-.63*land);
  }
  if(!rec&&F>57&&r>130&&n.z>.62){
    V reflected=shade(p+n*.0006,reflection,1);
    env=lerp(env,reflected*.32+env*.4,step(57,75,F));
  }
 }
 if(m==GLASS)bands=bands+V{.22,.56,.68}*(.32+.5*fres);
 if(m==JADE)light=light+V{.24,.28,.24};
 V out=color*light*(metal?.32:.77)+(env+bands)*(metal?color:V{1,1,1})*gloss;
 // Object-space grain fades below the projected pixel footprint.
 float mm=hit.ray.far/1420.f;
 if(m==BASE && p.z<-9){
  float grain=(.46*sinf(6*p.y+.21*p.x)+.31*sinf(14*p.y+.04*p.x)+.23*sinf(8.4*p.y+.06*p.x));
  float pool=expf(-powf((p.x*.44+p.y-35)*.007f,2));
  out=out*(.105+.15*pool+.025*grain)+V{.006,.008,.009}*(pool*(1+.23*grain));
 }
 if(m==ALLOY||m==GOLD||m==INK){
  V local=(p-P).rz(-swivel).rx(tilt);
  float u=(p.z<-1?p.z:local.z+.11*local.x);
  float grain=.042*sinf(26*u)+.024*sinf(56*u+.65*sinf(local.y))+.017*cosf(113*u);
  out=out*(1+grain*(1-step(.012,.071,mm)));
  if(m==INK)out=out*.76+V{.017,.022,.024}*(fres*fres);
  else out=out+V{.095,.086,.073}*(powf(sat(1-abs(reflection.x-.15f)),5)*(.3+fres));
 }
 if(m==GROOVE){
  float shading=1-.45*expf(-(p.x*p.x+p.y*p.y)*4);
  float r=hypotf(p.x+143,p.y);float a=atan2f(p.y,p.x+143);
  float edge=step(136,138,r)*(1-step(148,150,r))*step(0,.09,.34-abs(a));
  float spot=powf(sat(cosf(2*a+1.3f)),18);
  out=out*(1+.11*cosf(1.74*r)*(1-step(82,95,F))+.08*cosf(35*r)*step(72,94,F));
  out=out*shading*(1-.24*edge)+V{.11,.18,.21}*(spot*(1-step(47,75,F)));
  out=out+V{.07,.17,.19}*(step(79,103,F)*powf(sat(n.z),8)*(.2+.8*powf(sat(-d.y),8)));
 }
 float dist=p.dot(p);
 if(F>=96&&F<114)out=out+V{.09,1,.74}*(expf(-dist*38)*2*expf(-(F-96)*.22));
 return out;
}
void build(){
 scene=rtcNewScene(dev);H g=rtcNewGeometry(dev,0);
 auto verts=rtcSetNewGeometryBuffer(g,1,0,0x9003,12,points.size());
 auto idx=rtcSetNewGeometryBuffer(g,0,0,0x5003,12,tris.size());
 memcpy(verts,points.data(),12*points.size());memcpy(idx,tris.data(),12*tris.size());
 rtcCommitGeometry(g);rtcAttachGeometry(scene,g);rtcReleaseGeometry(g);rtcCommitScene(scene);
}
V eye,focus,lookdir,rightv,up;
void camera(float f){
 float move=step(17,106,f),chase=step(85,132,f);
 float dist=expf(logf(510)*(1-move)+logf(1.75)*move);
 float az=-1.14f+1.24f*move+1.47f*chase;
 float el=.67f-.47f*move+.09f*chase;
 V tip=P+(V{0,0,-.045}-P).rx(-tilt).rz(swivel);
 focus=lerp({-55,61,2},tip,step(15,58,f));
 focus=focus+V{0,0,6*(1-step(49,85,f))+.36f*(1-step(90,110,f))};
 float run=powf(step(105,146,f),2);
 focus.y-=run*12;focus.x-=run*run*.5035f;focus.z+=run*.19f;
 // Match forward speed and camera target to the outgoing point on the spiral.
 if(f>110&&f<180){
  float l=.011+(f-96)*.02+19*powf(step(98,150,f),3);
  focus=lerp(focus,{-l*l/286,-l,.116f},step(110,127,f));
  az+=l/143.f;
 }
 eye=focus+V{cosf(az)*cosf(el),sinf(az)*cosf(el),sinf(el)}*dist;
 if(f==201){eye={-31,-42,18};focus={0,6,9};}
 if(f==202){eye={37,-24,36};focus={2,7,11};}
 if(f==203){eye={-2,-3,.88};focus={0,0,.32};}
 if(f>=204&&f<=206){focus=tip+V{0,3,1.21};eye=focus+V{15,-1,1};}
 if(f>=207&&f<=209){focus=tip+V{0,3,1.45};eye=focus+V{-7,-13,1.2};}
 if(f==210){focus=tip+V{0,4,1.55};eye=focus+V{2,-10,-12};}
 if(f==211){focus={0,14,10};eye={28,45,19};}
 if(f==212){focus=tip+Z*.15;eye=focus+V{.85,-.99,.11};}
 lookdir=(focus-eye).unit();rightv=lookdir.cross(Z).unit();up=rightv.cross(lookdir);
}
float pcm[114660];
void threadMesh(){
 if(F<96||F>150)return;
 float q=(F-96)/40;
 float s=.011+q*.8+19*powf(step(98,150,F),3);
 V prev{0,0,-.045};
 for(int i=1;i<=500;i++){
   float u=i/500.f,l=u*s;
   int idx=clamp(int(q*73500-l*420),0,114659);
   float k=step(0,1.4,l);
   float wave=pcm[idx]*(1-step(.84,1,u));
   V p{-l*l/286.f+k*wave*.11f,-l,-.045f+.067f*step(0,.45,l)+k*(.095f+wave*.32f)};
   shaft(BEAM,prev,p,.0045+.006*k,-1,6);
   prev=p;
 }
 shaft(BEAM,prev,prev+Z*.014,.015,.009,8);
}
int main(int argc,char**argv){
 fread(pcm,4,114660,stdin);dev=rtcNewDevice("threads=4");int width=atoi(argv[1]),height=width*9/16,ss=atoi(argv[2]);
 vector<unsigned char> data(width*height*3);
 for(int frame=atoi(argv[3]);frame<=atoi(argv[4]);frame+=atoi(argv[5])){
  double start=clock();F=frame>=500?frame-300:frame/2.5f;
  float pose=F>=204&&F<=209?(int(F)-204)%3==0?73:((int(F)-204)%3==1?96:110):F;
  float t=min(pose,150.f)/60.f;
  swivel=.35+.04*step(0,18,pose)-.39*step(14,68,pose);
  tilt=(.011+.021*step(1,18,pose))*(1-step(65,96,pose));
  phase=3.5*(t<1?t*t*.5:t-.5);
  points.clear();normals.clear();mat.clear();tris.clear();player();threadMesh();camera(F);build();
  float l=.011+(F-96)*.02+19*powf(step(98,150,F),3);
  V tip=(F>110?V{-l*l/286,-l,.116f}:V{0,0,-.045})-eye;float z=tip.dot(lookdir);
  fprintf(stderr,"%d %.2f %.2f ",frame,640+1420*tip.dot(rightv)/z,360-1420*tip.dot(up)/z);
  #pragma omp parallel for schedule(dynamic,8) num_threads(4)
  for(int j=0;j<height;j++)for(int i=0;i<width;i++){
    V c{};
    for(int k=0;k<ss;k++){
      float x=(i+fmodf(.5f/ss+k*.618034f,1.f))/width-.5f;
      float y=.28125f-(j+(k+.5f)/ss)/width;
      V dir=(lookdir*1.109375f+rightv*x+up*y).unit();
      c=c+shade(eye,dir)*(1-.75f*(x*x+y*y));
    }
    int ix=(j*width+i)*3;
    for(float v:{c.x,c.y,c.z}){v=v/ss*1.08f;data[ix++]=255*sqrtf(v/(1+v));}
  }
  fwrite(data.data(),1,data.size(),stdout);rtcReleaseScene(scene);fprintf(stderr,"%.3f\n",(clock()-start)/CLOCKS_PER_SEC);
 }
}
