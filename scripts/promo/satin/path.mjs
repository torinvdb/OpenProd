// World-space rail. The camera trails the leading edge around each bend.
// All stations face down +z. Only the signal and surrounding channel move.
export function route(c,samples,frame,dock){
  const clamp=x=>Math.max(0,Math.min(1,x)), ease=x=>(x=clamp(x),x*x*(3-2*x));
  const pi=Math.PI;
  const add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>a.map((x,i)=>x-b[i]),scale=(a,v)=>a.map(x=>x*v);
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),unit=a=>scale(a,1/Math.sqrt(dot(a,a)));
  const cross=([x,y,z],[a,b,h])=>[y*h-z*b,z*a-x*h,x*b-y*a];
  const stops=[[326,378],[669,752],[1078,1162],[1498,1582],[1918,2002],[2338,2448]];
  const advance=stops.map(([s,e])=>ease((frame-s)/(e-s)));
  const station=advance.reduce((a,b)=>a+b,0);
  const motion=advance.reduce((a,t)=>a+4*t*(1-t),0);
  const z=station*25;
  function axis(q){
    const a=q/25, u=a-Math.floor(a);
    const k=Math.floor(a);
    return [Math.sin(pi*u)**2*(k%2?-2.9:2.9),1.2*Math.sin(pi*a*.78)*Math.sin(pi*u)**2,q];
  }
  const C=add(axis(z-6),[.58*motion*Math.cos(pi*station),1.54-.25*motion,0]);
  const target=add(axis(z+2.1),[0,1.42-.75*motion,0]);
  const forward=unit(sub(target,C)),right=unit(cross([0,1,.14*Math.sin(pi*station)],forward)),up=cross(forward,right);
  const project=p=>{
    const delta=sub(p,C),depth=dot(delta,forward);
    return [640+785*dot(delta,right)/depth,360-785*dot(delta,up)/depth,depth];
  };
  const span=frame-240;
  const gain=ease((frame-302)/41)*(1-ease((frame-2420)/70));
  const unitPath=(pts,col,width)=>{
    c.beginPath();let first=true;
    for(const [x,y,h] of pts){
      if(h<.3){first=true;continue;}
      if(first)c.moveTo(x,y);else c.lineTo(x,y);first=false;
    }
    c.lineWidth=width;c.strokeStyle=col;c.stroke();
  };
  c.save();c.globalAlpha=gain;
  const bg=c.createRadialGradient(650,317,10,650,317,810);
  bg.addColorStop(0,"#153443");bg.addColorStop(.48,"#081727");bg.addColorStop(1,"#010409");
  c.drawImage(window.skin,0,0);c.save();c.globalAlpha*=.44;c.fillStyle=bg;c.fillRect(0,0,1280,720);c.restore();
  // Swept guide rails and illuminated cross sections give scale to the moving viewpoint.
  c.save();c.globalAlpha*=.14+.50*motion;
  for(let j=-16;j<=16;j++){
    const line=[];
    for(let i=-25;i<89;i++){
      const q=z+i*.26;
      line.push(project(add(axis(q),[j*.34,-.54+.058*j*j,0])));
    }
    unitPath(line,j%4?"#2d657571":"#5296a676",j%4?.85:1.65);
  }
  for(let j=Math.floor(z+22);j>z-6;j--){
    const base=axis(j);
    const radius=4.35+.28*Math.cos(j*1.6);
    if(j%6===0){
      const arc=Array.from({length:81},(_,i)=>project(add(base,[radius*Math.cos(i*pi/40),radius*Math.sin(i*pi/40)+.87,0])));
      unitPath(arc,j%6?"#5ae8cd38":"#6393c848",1.4);
    }
    // Falloff across the walls of the channel.
    for(const side of [-1,1]){
      const [x,y,k]=project(add(base,[side*radius,.9,0]));
      if(k<2||k>16||j%5!==0)continue;
      const r=1600/k,g=c.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,"#59a9b71c");g.addColorStop(1,"#59a9b700");
      c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
    }
  }
  c.restore();
  // A bank of perspective tubes. Radius is in scene units, never screen pixels.
  const current=Math.round(span*735);
  let latest=current;
  for(let i=current;i>current-390;i--)if(samples[i-1]<0&&samples[i]>=0){latest=i;break;}
  const spine=[];
  for(let i=0;i<=380;i++){
    const u=i/380, q=z-u*6.4;
    const n=latest-i*3;
    const amp=(samples[n]+samples[n-2]+samples[n+2])/3||0;
    const point=add(axis(q),[amp*.49*Math.sin(4*u+station)*ease(u*9),amp*.91*ease(u*10),0]);
    spine.push(project(point));
  }
  if(frame<360){
    const [x,y]=spine[0],lock=1-ease((frame-330)/30);
    for(let i=0;i<spine.length;i++){
      const p=spine[i],t=lock*(1-i/380)**2;
      p[0]+=(640-x)*t;p[1]+=(360-y)*t;
    }
  }
  if(dock){
    const [x,y]=spine[0];
    spine.forEach((p,i)=>{
      const t=(1-i/380)**2*dock.weight;
      p[0]+=(dock.x-x)*t;
      p[1]+=(dock.y-y)*t;
    });
    c.globalAlpha*=1-dock.rest;
  }
  c.lineJoin="round";c.lineCap="round";
  for(const [color,r] of [["#43fadc15",.19],["#20e4ff36",.085],["#66ffdf",.033],["#e7ffff",.017]]){
    for(let j=0;j<380;j+=10)unitPath(spine.slice(j,j+11),color,Math.min(145,785*r/Math.max(.35,spine[j][2])));
  }
  const [x,y]=spine[0];
  const light=c.createRadialGradient(x,y,1,x,y,55);
  light.addColorStop(0,"#fff");light.addColorStop(.11,"#9efff9");light.addColorStop(.21,"#43ffc797");light.addColorStop(1,"#2ae0bc00");
  c.fillStyle=light;c.fillRect(x-55,y-55,110,110);
  c.restore();
  return [x,y];
}
