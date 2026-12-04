/* Instagram slides in the app's style: a map cover with small activity cards on the real cities (no prices), a big hero photo, and a closing slide. */
(function(){
const W=1080,H=1350;
const rr=(c,x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r)};
function draw(c,im,crop,x,y,w,h){const sx=crop?crop.sx:0,sy=crop?crop.sy:0,sw=crop?crop.sw:im.width,sh=crop?crop.sh:im.height;const r=Math.max(w/sw,h/sh),a=w/r,b=h/r;c.imageSmoothingEnabled=true;c.imageSmoothingQuality="high";c.drawImage(im,sx+(sw-a)/2,sy+(sh-b)/2,a,b,x,y,w,h)}
const mer=la=>Math.log(Math.tan(Math.PI/4+la*Math.PI/360));
let GEO=null; async function geo(){ if(!GEO){ const [l,b]=await Promise.all([fetch("/map-land.json").then(r=>r.json()),fetch("/map-borders.json").then(r=>r.json())]); GEO={l,b} } return GEO }
function brand(c,col){c.font="800 40px Inter";c.fillStyle=col;c.fillText("Friday",80,110);const w=c.measureText("Friday").width;c.fillStyle="#2FD3C6";c.fillText("away",80+w,110)}
function wrap(c,t,x,y,w,lh){const ws=t.split(" ");let l="";for(const wd of ws){const tt=l?l+" "+wd:wd;if(c.measureText(tt).width>w&&l){c.fillText(l,x,y);y+=lh;l=wd}else l=tt}c.fillText(l,x,y)}
/* items: [{city, lat, lon, im: Image, crop?: {sx,sy,sw,sh}}]; the first one is the hero photo */
async function cover(items,head,sub,cta){
  await document.fonts.load("800 40px Inter"); const {l:land,b:bord}=await geo();
  const cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d");
  const los=items.map(i=>i.lon),las=items.map(i=>i.lat),loMin=Math.min(...los),loMax=Math.max(...los),laMin=Math.min(...las),laMax=Math.max(...las);
  const K=Math.max(9,Math.min(24,(W-420)/Math.max(6,loMax-loMin))), lo0=(loMin+loMax)/2, m0=(mer(laMin)+mer(laMax))/2;
  let Y; const X=lo=>W/2+(lo-lo0)*K; const Yb=la=>430-(mer(la)-m0)*K*180/Math.PI, dy=Math.min(0,520-Math.max(...las.map(Yb))); Y=la=>Yb(la)+dy;
  c.fillStyle="#EEF0FB";c.fillRect(0,0,W,H);
  c.fillStyle="#D8DEF3";land.forEach(p=>{c.beginPath();for(let i=0;i<p.length;i+=2){const x=X(p[i]),y=Y(p[i+1]);i?c.lineTo(x,y):c.moveTo(x,y)}c.closePath();c.fill()});
  c.strokeStyle="rgba(109,93,230,.28)";c.lineWidth=1.6;bord.forEach(p=>{c.beginPath();for(let i=0;i<p.length;i+=2){const x=X(p[i]),y=Y(p[i+1]);i?c.lineTo(x,y):c.moveTo(x,y)}c.stroke()});
  const g=c.createLinearGradient(0,540,0,H);g.addColorStop(0,"rgba(30,24,100,0)");g.addColorStop(.3,"rgba(30,24,100,.93)");g.addColorStop(1,"#1A1550");c.fillStyle=g;c.fillRect(0,540,W,H-540);
  brand(c,"#26233A");
  const S=150, pts=items.map(it=>({it,x:X(it.lon),y:Y(it.lat)})); pts.forEach(p=>{p.cx=p.x;p.cy=Math.max(205,p.y-S/2-50)});
  for(let k=0;k<40;k++) for(let i=0;i<pts.length;i++) for(let j=i+1;j<pts.length;j++){const a=pts[i],b=pts[j],dx=b.cx-a.cx,dy=b.cy-a.cy; if(Math.abs(dx)<S+18&&Math.abs(dy)<S+18){const push=(S+18-Math.abs(dx))/2+1,s=dx>=0?1:-1;a.cx-=s*push;b.cx+=s*push}}
  pts.forEach(p=>{p.cx=Math.max(110,Math.min(W-110,p.cx))});
  pts.forEach(p=>{c.strokeStyle="#6D5DE6";c.lineWidth=4;c.beginPath();c.moveTo(p.cx,p.cy+S/2);c.lineTo(p.x,p.y);c.stroke();p.lab=1;c.fillStyle="#6D5DE6";c.beginPath();c.arc(p.x,p.y,9,0,7);c.fill();c.strokeStyle="#fff";c.lineWidth=4;c.stroke()});
  pts.forEach(p=>{const x=p.cx-S/2,y=p.cy-S/2;c.save();c.shadowColor="rgba(38,35,58,.35)";c.shadowBlur=22;c.shadowOffsetY=8;c.fillStyle="#fff";rr(c,x-6,y-6,S+12,S+12,26);c.fill();c.restore();
    c.save();rr(c,x,y,S,S,20);c.clip();draw(c,p.it.im,p.it.crop,x,y,S,S);c.restore();
    c.font="700 24px Inter";const nw=c.measureText(p.it.city).width;c.fillStyle="rgba(255,255,255,.95)";rr(c,p.cx-nw/2-14,p.cy+S/2-19,nw+28,38,19);c.fill();c.fillStyle="#26233A";c.fillText(p.it.city,p.cx-nw/2,p.cy+S/2+8)});
  const hx=60,hy=590,hw=960,hh=515;c.save();c.shadowColor="rgba(0,0,0,.45)";c.shadowBlur=40;c.shadowOffsetY=16;c.fillStyle="#fff";rr(c,hx,hy,hw,hh,36);c.fill();c.restore();
  c.save();rr(c,hx,hy,hw,hh,36);c.clip();draw(c,items[0].im,items[0].crop,hx,hy,hw,hh);c.restore();
  c.font="800 30px Inter";const tg="DA PROVARE NEL WEEKEND",tgw=c.measureText(tg).width+48;c.fillStyle="#FF4F8B";rr(c,hx+28,hy+28,tgw,62,18);c.fill();c.fillStyle="#fff";c.fillText(tg,hx+52,hy+70);
  c.fillStyle="#fff";let fs=118;do{c.font=`800 ${fs}px Inter`;fs-=6}while(c.measureText(head).width>940&&fs>56);c.fillText(head,80,1228);
  c.font="500 36px Inter";c.fillStyle="#EDEBFF";c.fillText(sub,80,1295);if(cta!==""){c.font="600 28px Inter";c.fillStyle="#D9D5FF";c.fillText(cta||"Scorri →",900,1295)}
  return cv }
async function last(){
  await document.fonts.load("800 40px Inter"); const {l:land}=await geo();
  const cv=document.createElement("canvas");cv.width=W;cv.height=H;const d=cv.getContext("2d");
  const g=d.createLinearGradient(0,0,W,H);g.addColorStop(0,"#2E2680");g.addColorStop(1,"#6D5DE6");d.fillStyle=g;d.fillRect(0,0,W,H);
  const K=17,lo0=1.7,m0=mer(36),X=lo=>W/2+(lo-lo0)*K,Y=la=>800-(mer(la)-m0)*K*180/Math.PI;
  d.save();d.globalAlpha=.16;d.fillStyle="#fff";land.forEach(p=>{d.beginPath();for(let i=0;i<p.length;i+=2){const x=X(p[i]),y=Y(p[i+1]);i?d.lineTo(x,y):d.moveTo(x,y)}d.closePath();d.fill()});d.restore();
  brand(d,"#fff");d.fillStyle="#fff";d.font="800 118px Inter";d.fillText("Weekend,",80,560);d.fillText("senza pensieri.",80,690);
  d.font="500 42px Inter";d.fillStyle="#EDEBFF";d.fillText("Volo + hotel + attività, con prezzi reali.",80,800);
  d.fillStyle="#FFE27A";rr(d,80,930,700,130,65);d.fill();d.fillStyle="#26233A";d.font="800 58px Inter";d.fillText("Link in bio 👆",130,1015);
  return cv }
window.FASocial={cover,last};
})();
