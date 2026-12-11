// Estimasi beban cetak dari bitmap 1-bit. Heuristik: persentase hitam saja bukan indikator keamanan thermal head,
// jadi dilaporkan juga blok hitam pekat, garis hitam terpanjang, dan baris tersibuk.
export function estimateDensity(bits, w, h, density = 8, dpi = 203) {
  let black = 0, maxRow = 0, longest = 0, solid = 0, blocks = 0;
  for (let y = 0; y < h; y++) {
    let n = 0, run = 0;
    for (let x = 0; x < w; x++) {
      if (bits[y * w + x]) { n++; run++; if (run > longest) longest = run; } else run = 0;
    }
    black += n; if (n / w > maxRow) maxRow = n / w;
  }
  for (let by = 0; by + 8 <= h; by += 8) for (let bx = 0; bx + 8 <= w; bx += 8) {
    let all = true;
    for (let y = by; y < by + 8 && all; y++) for (let x = bx; x < bx + 8; x++) if (!bits[y * w + x]) { all = false; break; }
    blocks++; if (all) solid++;
  }
  const coverage = black / (w * h), solidShare = blocks ? solid / blocks : 0, load = coverage * (density / 15);
  const level = load < 0.12 && solidShare < 0.08 ? 'ringan' : load < 0.25 && solidShare < 0.2 ? 'sedang' : 'tinggi';
  return {
    coverage, solidShare, maxRowCoverage: maxRow, longestRunMm: (longest / dpi) * 25.4, load, level,
    advice: level === 'tinggi' ? 'Turunkan density atau kurangi area hitam pekat sebelum mencetak.' : '',
  };
}
