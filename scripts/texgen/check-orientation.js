'use strict';
// Checks that every redrawn hat / accessory / animal / weapon faces the same way
// as the game's own picture: compares the two at 48 x 48 (shape and brightness),
// as-is and turned half a turn, and lists any that match better turned.
//   npx electron scripts/texgen/check-orientation.js <game img folder> <new img folder>
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.disableHardwareAcceleration();
const [refDir, newDir] = process.argv.slice(2).filter((a) => !/check-orientation\.js$/.test(a) && a !== '.').map((a) => path.resolve(a));
const cat = require('../../src/launcher/texcatalog');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('about:blank');
  const keys = cat.ALL.filter((k) => /^(hats|accessories|animals|weapons)\//.test(k) && fs.existsSync(path.join(refDir, k)) && fs.existsSync(path.join(newDir, k)));
  const pairs = keys.map((k) => [k, fs.readFileSync(path.join(refDir, k)).toString('base64'), fs.readFileSync(path.join(newDir, k)).toString('base64')]);
  const res = await win.webContents.executeJavaScript(`(async()=>{const N=48;const load=(b)=>new Promise(r=>{const i=new Image();i.onload=()=>r(i);i.src='data:image/png;base64,'+b});
  const vec=(img,turn)=>{const c=document.createElement('canvas');c.width=c.height=N;const g=c.getContext('2d');g.translate(N/2,N/2);if(turn)g.rotate(Math.PI);g.drawImage(img,-N/2,-N/2,N,N);const d=g.getImageData(0,0,N,N).data;const v=[];for(let i=0;i<d.length;i+=4){const a=d[i+3]/255;v.push(a,a*(d[i]+d[i+1]+d[i+2])/765)}return v};
  const corr=(a,b)=>{let ma=0,mb=0;for(let i=0;i<a.length;i++){ma+=a[i];mb+=b[i]}ma/=a.length;mb/=b.length;let s=0,sa=0,sb=0;for(let i=0;i<a.length;i++){const x=a[i]-ma,y=b[i]-mb;s+=x*y;sa+=x*x;sb+=y*y}return s/Math.sqrt(sa*sb+1e-9)};
  const out=[];for(const [k,r,n] of ${JSON.stringify(pairs)}){const R=await load(r),M=await load(n);const v=vec(R,false);out.push([k,corr(v,vec(M,false)),corr(v,vec(M,true))])}return out})()`);
  let bad = 0;
  for (const [k, same, turned] of res) if (turned > same + 0.05) { bad++; console.log('TURNED? ' + k + '  as-is ' + same.toFixed(2) + '  turned ' + turned.toFixed(2)); }
  console.log(res.length + ' checked, ' + bad + ' look turned');
  app.exit(bad ? 1 : 0);
}).catch((e) => { console.error(e); app.exit(2); });
