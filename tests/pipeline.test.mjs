import assert from 'node:assert/strict';
// stub DOM minimal untuk renderToCanvas
const W=156,H=200;
function mkCanvas(){ const c={width:0,height:0,_d:null,getContext(){ const self=c; return {
  fillStyle:'',fillRect(){},save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},rotate(){},scale(){},
  drawImage(){ },
  getImageData(x,y,w,h){ return {data:self._d||new Uint8ClampedArray(w*h*4).fill(255)} } }}}; return c; }
globalThis.document={createElement:()=>mkCanvas()};
const {Pipeline}=await import('../js/Pipeline.js');
const {DEFAULTS}=await import('../js/PrintSettings.js');
const P=new Pipeline(); P.setImage({naturalWidth:100,naturalHeight:100});
const s={...DEFAULTS,dpi:203,marginMm:2};
const m=P.manual(s,W,H); assert.equal(m.gray.length,W*H);
P.runAI(s,W,H); assert(P.cleaned && !P.stale);
P.applied=true; let t=P.thermal(s,W,H); assert.equal(t.source,'hasil AI'); assert(t.ok);
// ubah edit manual: hasil AI harus kedaluwarsa dan tidak dipakai
const s2={...s,brightness:20}; t=P.thermal(s2,W,H); assert.equal(t.source,'hasil manual'); assert(P.stale && !P.applied);
// atkinson dan paint
P.paint(10,10,8,1); assert(P.edit && P.edit[10*W+10]>0);
for(const mode of ['floyd','atkinson','normal','high','ordered','halftone']) assert(P.thermal({...s2,mode},W,H).ok);
console.log('Uji Pipeline lulus.');

// Mask neural dari server menggantikan heuristik, dan hasil server bisa dipakai di tahap thermal
{
  const P2 = new Pipeline(); P2.setImage({ naturalWidth: 100, naturalHeight: 100 });
  P2.manual(s, W, H);
  const alpha = new Float32Array(W * H).fill(0); for (let y = 50; y < 150; y++) for (let x = 40; x < 110; x++) alpha[y * W + x] = 1;
  P2.setNeural(alpha);
  const m = P2.mask(s, W, H);
  assert.equal(m[100 * W + 70], 1); assert.equal(m[5 * W + 5], 0);
  P2.setCleaned(new Float32Array(W * H).fill(200), { label: 'x', subject: 0, background: 0, device: 'GPU (CUDA)' });
  P2.applied = true; assert.equal(P2.thermal(s, W, H).source, 'hasil AI');
  P2.setImage({ naturalWidth: 100, naturalHeight: 100 }); assert.equal(P2.neural, null);
  console.log('Uji mask neural lulus.');
}
