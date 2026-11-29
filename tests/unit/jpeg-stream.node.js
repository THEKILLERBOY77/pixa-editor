const J = require(process.cwd()+'/vendor/jpeg-stream/jpeg-stream.js'), jpeg = require(process.cwd()+'/node_modules/jpeg-js');
for (const [W,H,q] of [[37,21,100],[640,483,100],[300,200,85]]) {
  const d = new Uint8ClampedArray(W*H*4);
  for (let y=0;y<H;y++) for (let x=0;x<W;x++){const i=(y*W+x)*4; d[i]=(x*255/W)|0; d[i+1]=(y*255/H)|0; d[i+2]=((x^y)&255); d[i+3]=255;}
  const e = new J({width:W,height:H,quality:q}); const parts=[e.header()];
  let y=0; const steps=[5,13,8,1,100]; let k=0;
  while(y<H){ const n=Math.min(steps[k++%steps.length],H-y); parts.push(e.rows(d.subarray(y*W*4,(y+n)*W*4),n)); y+=n; }
  parts.push(e.finish());
  const buf = Buffer.concat(parts.map(p=>Buffer.from(p)));
  const dec = jpeg.decode(buf,{useTArray:true});
  let se=0; for(let i=0;i<d.length;i++){ if(i%4===3) continue; const df=d[i]-dec.data[i]; se+=df*df; }
  const mse=se/(W*H*3); console.log(W,H,q,'bytes',buf.length,'dims',dec.width,dec.height,'PSNR',(10*Math.log10(255*255/mse)).toFixed(1));
}
