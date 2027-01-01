/* Generates the Expo icon set from the repo-root brand art.
   Run from mobile/:  npm run icons
   Source: ../assets/reconnect-ai.png (rounded art on white/transparent).
   Outputs (1024px unless noted):
     icon.png                        opaque, corners flattened to edge tone
     splash-icon.png                 transparent rounded corners
     android-icon-foreground.png     same art (adaptive fg, bg color in app.json)
     favicon.png                     48px, for web */

const path = require('path');
const Jimp = require('jimp-compact');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, '..', 'assets', 'reconnect-ai.png');
const OUT = path.join(ROOT, 'assets');
const SIZE = 1024;

const isBg = (r, g, b, a) => a < 8 || Math.min(r, g, b) > 240;

async function main() {
  const src = await Jimp.read(SRC);
  const W = src.bitmap.width;
  const H = src.bitmap.height;

  // Tight bbox of non-background pixels, forced square.
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  src.scan(0, 0, W, H, (x, y, idx) => {
    const d = src.bitmap.data;
    if (!isBg(d[idx], d[idx + 1], d[idx + 2], d[idx + 3])) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  });
  const side = Math.max(x1 - x0 + 1, y1 - y0 + 1);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const sx = Math.round(cx - side / 2), sy = Math.round(cy - side / 2);
  console.log('bbox', { x0, y0, x1, y1, side, W, H });

  const art = src.clone().crop(sx, sy, side, side).resize(SIZE, SIZE, Jimp.RESIZE_BICUBIC);

  // Edge tone sampled just inside the art's left edge (middle height).
  const edgeIdx = (Math.floor(SIZE / 2) * SIZE + 6) * 4;
  const ed = art.bitmap.data;
  const edge = { r: ed[edgeIdx], g: ed[edgeIdx + 1], b: ed[edgeIdx + 2] };
  console.log('edge', edge);

  // 1) icon.png — fully opaque; composite over the edge tone so the
  // transparent corner triangles outside the baked rounding read as
  // dark art, never white/transparent.
  const icon = art.clone();
  icon.scan(0, 0, SIZE, SIZE, (x, y, idx) => {
    const d = icon.bitmap.data;
    const a = d[idx + 3] / 255;
    d[idx] = Math.round(d[idx] * a + edge.r * (1 - a));
    d[idx + 1] = Math.round(d[idx + 1] * a + edge.g * (1 - a));
    d[idx + 2] = Math.round(d[idx + 2] * a + edge.b * (1 - a));
    d[idx + 3] = 255;
  });
  await icon.writeAsync(path.join(OUT, 'icon.png'));

  // 2) Rounded-alpha art for splash + android foreground. Radius (23%)
  // exceeds the baked rounding (~18%) so no margin survives, with a
  // 2px feathered edge.
  const R = Math.round(SIZE * 0.23);
  const half = SIZE / 2, c = SIZE / 2 - 0.5;
  const rounded = art.clone();
  rounded.scan(0, 0, SIZE, SIZE, (x, y, idx) => {
    const qx = Math.max(Math.abs(x - c) - (half - R), 0);
    const qy = Math.max(Math.abs(y - c) - (half - R), 0);
    const dist = Math.sqrt(qx * qx + qy * qy);
    const d = rounded.bitmap.data;
    d[idx + 3] = Math.round(255 * Math.min(1, Math.max(0, (R - dist) / 2)));
  });
  await rounded.writeAsync(path.join(OUT, 'splash-icon.png'));
  await rounded.writeAsync(path.join(OUT, 'android-icon-foreground.png'));

  // 3) favicon from the opaque icon.
  await icon.clone().resize(48, 48, Jimp.RESIZE_BICUBIC).writeAsync(path.join(OUT, 'favicon.png'));

  // 4) Adaptive background tone: average the art colors where the
  // rounded mask meets the image edges, so the seam is invisible.
  // Copy the printed value into android.adaptiveIcon.backgroundColor.
  const pts = [
    [R, 2], [SIZE - R, 2], [R, SIZE - 3], [SIZE - R, SIZE - 3],
    [2, R], [SIZE - 3, R], [2, SIZE - R], [SIZE - 3, SIZE - R],
  ];
  let br = 0, bg = 0, bb = 0;
  for (const [px, py] of pts) {
    const i = (py * SIZE + px) * 4;
    br += art.bitmap.data[i]; bg += art.bitmap.data[i + 1]; bb += art.bitmap.data[i + 2];
  }
  const n = pts.length;
  const hex = '#' + [br / n, bg / n, bb / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  console.log('adaptiveBg', hex);
  console.log('done');
}

main().catch((e) => { console.error('FAIL', e); process.exit(1); });
