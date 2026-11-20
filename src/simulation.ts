import { compileMathFunction, escapeHTML } from './mathEngine';

export type SimMode = 'translasi' | 'refleksi' | 'dilatasi' | 'rotasi' | 'kombinasi';
export type SimObjType = 'function' | 'points';
export type RefType = 'x-axis' | 'y-axis' | 'origin' | 'y-x' | 'y-neg-x' | 'x-h' | 'y-k';
export type DilMode = 'vertikal' | 'horizontal' | 'seragam';

interface Point2D {
  label: string;
  x: number;
  y: number;
}

interface ComboStep {
  type: 'translasi' | 'refleksi' | 'dilatasi' | 'rotasi';
  a: number;
  b: number;
  refType: RefType;
  refVal: number;
  dilMode: DilMode;
  k: number;
  angle: number;
}

export const SimState = {
  mode: 'translasi' as SimMode,
  objType: 'function' as SimObjType,
  funcExpr: 'x^2',
  compiledFn: compileMathFunction('x^2') as (x: number) => number,
  points: [
    { label: 'A', x: 1, y: 1 },
    { label: 'B', x: 4, y: 1 },
    { label: 'C', x: 2, y: 4 }
  ] as Point2D[],

  // Viewport (world units)
  scale: 36, // pixels per unit
  offsetX: 0, // pan offset in pixels
  offsetY: 0,

  // Translasi
  tx: 2,
  ty: 1,

  // Refleksi
  refType: 'x-axis' as RefType,
  refH: 2,
  refK: 1,

  // Dilatasi
  dilMode: 'vertikal' as DilMode,
  dilK: 2,
  dilCx: 0,
  dilCy: 0,

  // Rotasi
  rotAngle: 90,
  rotCx: 0,
  rotCy: 0,

  // Kombinasi
  combo1: { type: 'refleksi', a: 2, b: 1, refType: 'x-axis', refVal: 0, dilMode: 'vertikal', k: 2, angle: 90 } as ComboStep,
  combo2: { type: 'translasi', a: 2, b: 3, refType: 'y-axis', refVal: 0, dilMode: 'vertikal', k: 2, angle: 90 } as ComboStep,
  comboUse3: false,
  combo3: { type: 'dilatasi', a: 1, b: 1, refType: 'x-axis', refVal: 0, dilMode: 'vertikal', k: 2, angle: 90 } as ComboStep
};

let isDragging = false;
let dragStartX = 0;
let dragStartY = 0;
let dragOriginOffsetX = 0;
let dragOriginOffsetY = 0;
let canvasListenersAttached = false;

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const rounded = Math.abs(n) < 1e-9 ? 0 : Number(n.toFixed(2));
  return String(rounded);
}

function fmtSigned(n: number): string {
  const val = Number(fmtNum(n));
  if (val > 0) return `+ ${val}`;
  if (val < 0) return `- ${Math.abs(val)}`;
  return '';
}

function applySinglePointTransform(
  pt: { x: number; y: number },
  step: {
    mode: 'translasi' | 'refleksi' | 'dilatasi' | 'rotasi';
    tx?: number;
    ty?: number;
    refType?: RefType;
    refH?: number;
    refK?: number;
    dilMode?: DilMode;
    dilK?: number;
    dilCx?: number;
    dilCy?: number;
    rotAngle?: number;
    rotCx?: number;
    rotCy?: number;
  }
): { x: number; y: number } {
  const { x, y } = pt;
  if (step.mode === 'translasi') {
    return { x: x + (step.tx ?? 0), y: y + (step.ty ?? 0) };
  }
  if (step.mode === 'refleksi') {
    const rt = step.refType || 'x-axis';
    const h = step.refH ?? 0;
    const k = step.refK ?? 0;
    switch (rt) {
      case 'x-axis': return { x, y: -y };
      case 'y-axis': return { x: -x, y };
      case 'origin': return { x: -x, y: -y };
      case 'y-x': return { x: y, y: x };
      case 'y-neg-x': return { x: -y, y: -x };
      case 'x-h': return { x: 2 * h - x, y };
      case 'y-k': return { x, y: 2 * k - y };
    }
  }
  if (step.mode === 'dilatasi') {
    const k = step.dilK ?? 1;
    const cx = step.dilCx ?? 0;
    const cy = step.dilCy ?? 0;
    const dm = step.dilMode || 'vertikal';
    if (dm === 'vertikal') {
      return { x, y: cy + k * (y - cy) };
    }
    if (dm === 'horizontal') {
      return { x: cx + k * (x - cx), y };
    }
    return { x: cx + k * (x - cx), y: cy + k * (y - cy) };
  }
  if (step.mode === 'rotasi') {
    const rad = ((step.rotAngle ?? 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const cx = step.rotCx ?? 0;
    const cy = step.rotCy ?? 0;
    const dx = x - cx;
    const dy = y - cy;
    return {
      x: cx + dx * cos - dy * sin,
      y: cy + dx * sin + dy * cos
    };
  }
  return { x, y };
}

function comboStepToSpec(c: ComboStep) {
  return {
    mode: c.type,
    tx: c.a,
    ty: c.b,
    refType: c.refType,
    refH: c.refVal,
    refK: c.refVal,
    dilMode: c.dilMode,
    dilK: c.k,
    dilCx: 0,
    dilCy: 0,
    rotAngle: c.angle,
    rotCx: 0,
    rotCy: 0
  };
}

function transformPointActive(pt: { x: number; y: number }): { x: number; y: number } {
  if (SimState.mode === 'translasi') {
    return applySinglePointTransform(pt, { mode: 'translasi', tx: SimState.tx, ty: SimState.ty });
  }
  if (SimState.mode === 'refleksi') {
    return applySinglePointTransform(pt, {
      mode: 'refleksi',
      refType: SimState.refType,
      refH: SimState.refH,
      refK: SimState.refK
    });
  }
  if (SimState.mode === 'dilatasi') {
    return applySinglePointTransform(pt, {
      mode: 'dilatasi',
      dilMode: SimState.dilMode,
      dilK: SimState.dilK,
      dilCx: SimState.dilCx,
      dilCy: SimState.dilCy
    });
  }
  if (SimState.mode === 'rotasi') {
    return applySinglePointTransform(pt, {
      mode: 'rotasi',
      rotAngle: SimState.rotAngle,
      rotCx: SimState.rotCx,
      rotCy: SimState.rotCy
    });
  }
  // Kombinasi
  let cur = applySinglePointTransform(pt, comboStepToSpec(SimState.combo1));
  cur = applySinglePointTransform(cur, comboStepToSpec(SimState.combo2));
  if (SimState.comboUse3) {
    cur = applySinglePointTransform(cur, comboStepToSpec(SimState.combo3));
  }
  return cur;
}

function describeComboStep(c: ComboStep): string {
  if (c.type === 'translasi') return `Translasi T(${fmtNum(c.a)}, ${fmtNum(c.b)})`;
  if (c.type === 'refleksi') {
    const names: Record<RefType, string> = {
      'x-axis': 'Refleksi Sumbu-X',
      'y-axis': 'Refleksi Sumbu-Y',
      'origin': 'Refleksi O(0,0)',
      'y-x': 'Refleksi y = x',
      'y-neg-x': 'Refleksi y = -x',
      'x-h': `Refleksi x = ${fmtNum(c.refVal)}`,
      'y-k': `Refleksi y = ${fmtNum(c.refVal)}`
    };
    return names[c.refType] || 'Refleksi';
  }
  if (c.type === 'dilatasi') {
    return `Dilatasi ${c.dilMode} (k = ${fmtNum(c.k)})`;
  }
  return `Rotasi ${fmtNum(c.angle)}° pusat O(0,0)`;
}

function updateLiveMathBar(): void {
  const eqOrig = document.getElementById('sim-eq-orig');
  const eqRes = document.getElementById('sim-eq-result');
  const stepsBox = document.getElementById('sim-steps-box');
  const legExtra = document.getElementById('sim-legend-extra');
  const legText = document.getElementById('sim-legend-extra-text');
  if (!eqOrig || !eqRes || !stepsBox) return;

  const fStr = SimState.funcExpr.trim() || 'x^2';

  // Legend extra indicator
  if (legExtra && legText) {
    if (SimState.mode === 'refleksi') {
      legExtra.classList.remove('hidden');
      legText.textContent = 'Garis/Pusat Cermin';
    } else if (SimState.mode === 'translasi') {
      legExtra.classList.remove('hidden');
      legText.textContent = 'Vektor Translasi';
    } else if (SimState.mode === 'kombinasi') {
      legExtra.classList.remove('hidden');
      legText.textContent = 'Bayangan Tahap 1';
    } else if (SimState.mode === 'rotasi' || (SimState.mode === 'dilatasi' && SimState.dilMode === 'seragam')) {
      legExtra.classList.remove('hidden');
      legText.textContent = 'Titik Pusat';
    } else {
      legExtra.classList.add('hidden');
    }
  }

  if (SimState.objType === 'points') {
    eqOrig.textContent = SimState.points.map((p) => `${p.label}(${fmtNum(p.x)}, ${fmtNum(p.y)})`).join(', ');
    const mapped = SimState.points.map((p) => {
      const m = transformPointActive(p);
      return `${p.label}'(${fmtNum(m.x)}, ${fmtNum(m.y)})`;
    });
    eqRes.textContent = mapped.join(', ');

    const lines: string[] = [];
    if (SimState.mode === 'translasi') {
      lines.push(`Rumus Translasi T(${fmtNum(SimState.tx)}, ${fmtNum(SimState.ty)}): (x', y') = (x + ${fmtNum(SimState.tx)}, y + ${fmtNum(SimState.ty)})`);
    } else if (SimState.mode === 'refleksi') {
      const ruleMap: Record<RefType, string> = {
        'x-axis': `(x', y') = (x, -y)`,
        'y-axis': `(x', y') = (-x, y)`,
        'origin': `(x', y') = (-x, -y)`,
        'y-x': `(x', y') = (y, x)`,
        'y-neg-x': `(x', y') = (-y, -x)`,
        'x-h': `(x', y') = (2(${fmtNum(SimState.refH)}) - x, y)`,
        'y-k': `(x', y') = (x, 2(${fmtNum(SimState.refK)}) - y)`
      };
      lines.push(`Rumus Refleksi: ${ruleMap[SimState.refType]}`);
    } else if (SimState.mode === 'dilatasi') {
      lines.push(`Rumus Dilatasi (${SimState.dilMode}, k=${fmtNum(SimState.dilK)}, pusat (${fmtNum(SimState.dilCx)},${fmtNum(SimState.dilCy)}))`);
    } else if (SimState.mode === 'rotasi') {
      lines.push(`Rumus Rotasi θ=${fmtNum(SimState.rotAngle)}° pusat (${fmtNum(SimState.rotCx)}, ${fmtNum(SimState.rotCy)})`);
    } else {
      lines.push(`Tahap 1: ${describeComboStep(SimState.combo1)}`);
      lines.push(`Tahap 2: ${describeComboStep(SimState.combo2)}`);
      if (SimState.comboUse3) lines.push(`Tahap 3: ${describeComboStep(SimState.combo3)}`);
    }
    SimState.points.forEach((p) => {
      const m = transformPointActive(p);
      lines.push(`• ${p.label}(${fmtNum(p.x)}, ${fmtNum(p.y)}) → ${p.label}'(${fmtNum(m.x)}, ${fmtNum(m.y)})`);
    });
    stepsBox.textContent = lines.join('\n');
    renderPointsMappingBox();
    return;
  }

  // Function mode
  eqOrig.textContent = `f(x) = ${fStr}`;
  if (SimState.mode === 'translasi') {
    const a = SimState.tx;
    const b = SimState.ty;
    const inner = a === 0 ? 'x' : (a > 0 ? `x - ${fmtNum(a)}` : `x + ${fmtNum(Math.abs(a))}`);
    const outer = b === 0 ? '' : ` ${fmtSigned(b)}`;
    eqRes.textContent = `g(x) = f(${inner})${outer}   [T(${fmtNum(a)}, ${fmtNum(b)})]`;
    stepsBox.textContent = [
      `1) Vektor translasi T(a, b) = T(${fmtNum(a)}, ${fmtNum(b)})`,
      `2) x' = x ${fmtSigned(a) || '+ 0'} ⇒ x = ${inner}`,
      `3) y' = y ${fmtSigned(b) || '+ 0'} ⇒ y = y' ${b === 0 ? '' : fmtSigned(-b)}`,
      `4) Substitusi ke y = f(x) menghasilkan g(x) = f(${inner})${outer}`
    ].join('\n');
  } else if (SimState.mode === 'refleksi') {
    const rt = SimState.refType;
    const h = SimState.refH;
    const k = SimState.refK;
    if (rt === 'x-axis') {
      eqRes.textContent = `g(x) = -f(x) = -(${fStr})`;
      stepsBox.textContent = `1) Refleksi Sumbu-X: (x', y') = (x, -y)\n2) Substitusi y = -y' ke y = f(x) ⇒ -y' = f(x') ⇒ g(x) = -f(x)`;
    } else if (rt === 'y-axis') {
      eqRes.textContent = `g(x) = f(-x)`;
      stepsBox.textContent = `1) Refleksi Sumbu-Y: (x', y') = (-x, y)\n2) Substitusi x = -x' ke y = f(x) ⇒ g(x) = f(-x)`;
    } else if (rt === 'origin') {
      eqRes.textContent = `g(x) = -f(-x)`;
      stepsBox.textContent = `1) Refleksi O(0,0): (x', y') = (-x, -y)\n2) Substitusi x = -x', y = -y' ⇒ g(x) = -f(-x)`;
    } else if (rt === 'y-x') {
      eqRes.textContent = `Kurva Implisit: x = f(y)   [Refleksi garis y = x]`;
      stepsBox.textContent = `1) Refleksi y = x: (x', y') = (y, x)\n2) Tukar x dan y pada y = f(x) ⇒ x = f(y)\n3) Catatan: Kurva hasil refleksi y = x belum tentu memenuhi uji garis vertikal (bisa berupa relasi implisit).`;
    } else if (rt === 'y-neg-x') {
      eqRes.textContent = `Kurva Implisit: -x = f(-y)   [Refleksi garis y = -x]`;
      stepsBox.textContent = `1) Refleksi y = -x: (x', y') = (-y, -x)\n2) Substitusi x = -y' dan y = -x' ⇒ -x' = f(-y')`;
    } else if (rt === 'x-h') {
      eqRes.textContent = `g(x) = f(${fmtNum(2 * h)} - x)   [Cermin x = ${fmtNum(h)}]`;
      stepsBox.textContent = `1) Refleksi garis x = ${fmtNum(h)}: x' = 2(${fmtNum(h)}) - x = ${fmtNum(2 * h)} - x\n2) Substitusi x = ${fmtNum(2 * h)} - x' ⇒ g(x) = f(${fmtNum(2 * h)} - x)`;
    } else {
      eqRes.textContent = `g(x) = ${fmtNum(2 * k)} - f(x)   [Cermin y = ${fmtNum(k)}]`;
      stepsBox.textContent = `1) Refleksi garis y = ${fmtNum(k)}: y' = 2(${fmtNum(k)}) - y = ${fmtNum(2 * k)} - y\n2) Substitusi y = ${fmtNum(2 * k)} - y' ⇒ g(x) = ${fmtNum(2 * k)} - f(x)`;
    }
  } else if (SimState.mode === 'dilatasi') {
    const k = SimState.dilK;
    if (SimState.dilMode === 'vertikal') {
      eqRes.textContent = `g(x) = ${fmtNum(k)} · f(x)`;
      stepsBox.textContent = `1) Dilatasi vertikal faktor skala k = ${fmtNum(k)}\n2) Koordinat y dikali ${fmtNum(k)}: y' = ${fmtNum(k)}·y ⇒ g(x) = ${fmtNum(k)}·f(x)`;
    } else if (SimState.dilMode === 'horizontal') {
      eqRes.textContent = `g(x) = f(x / ${fmtNum(k)})`;
      stepsBox.textContent = `1) Dilatasi horizontal faktor skala k = ${fmtNum(k)}\n2) x' = ${fmtNum(k)}·x ⇒ x = x' / ${fmtNum(k)}\n3) Substitusi ke y = f(x) ⇒ g(x) = f(x / ${fmtNum(k)})`;
    } else {
      const a = SimState.dilCx;
      const b = SimState.dilCy;
      eqRes.textContent = a === 0 && b === 0
        ? `g(x) = ${fmtNum(k)} · f(x / ${fmtNum(k)})`
        : `g(x) = ${fmtNum(b)} + ${fmtNum(k)}·(f(${fmtNum(a)} + (x - ${fmtNum(a)})/${fmtNum(k)}) - ${fmtNum(b)})`;
      stepsBox.textContent = `1) Dilatasi seragam pusat (${fmtNum(a)}, ${fmtNum(b)}), skala k = ${fmtNum(k)}\n2) x' = a + k(x - a) dan y' = b + k(y - b)`;
    }
  } else if (SimState.mode === 'rotasi') {
    const th = SimState.rotAngle;
    const norm = ((th % 360) + 360) % 360;
    const isOrigin = SimState.rotCx === 0 && SimState.rotCy === 0;
    if (isOrigin && norm === 90) {
      eqRes.textContent = `Kurva Implisit: -x = f(y)   [Rotasi +90° pusat O(0,0)]`;
    } else if (isOrigin && norm === 180) {
      eqRes.textContent = `g(x) = -f(-x)   [Rotasi 180° pusat O(0,0)]`;
    } else if (isOrigin && norm === 270) {
      eqRes.textContent = `Kurva Implisit: x = f(-y)   [Rotasi 270° / -90° pusat O(0,0)]`;
    } else if (isOrigin && norm === 0) {
      eqRes.textContent = `g(x) = f(x)   [Rotasi ${fmtNum(th)}°]`;
    } else {
      eqRes.textContent = `Kurva Parametrik Rotasi θ = ${fmtNum(th)}° pusat (${fmtNum(SimState.rotCx)}, ${fmtNum(SimState.rotCy)})`;
    }
    stepsBox.textContent = [
      `1) Rotasi sudut θ = ${fmtNum(th)}° terhadap pusat P(${fmtNum(SimState.rotCx)}, ${fmtNum(SimState.rotCy)})`,
      `2) Setiap titik (t, f(t)) pada grafik asal dipetakan dengan matriks rotasi:`,
      `   x'(t) = a + (t - a)cos(${fmtNum(th)}°) - (f(t) - b)sin(${fmtNum(th)}°)`,
      `   y'(t) = b + (t - a)sin(${fmtNum(th)}°) + (f(t) - b)cos(${fmtNum(th)}°)`,
      `3) Catatan: Kurva hasil rotasi (seperti parabola diputar 90°) dapat berupa kurva implisit bukan fungsi y = g(x).`
    ].join('\n');
  } else {
    const s1 = describeComboStep(SimState.combo1);
    const s2 = describeComboStep(SimState.combo2);
    const s3 = SimState.comboUse3 ? ` → ${describeComboStep(SimState.combo3)}` : '';
    eqRes.textContent = `Komposisi: ${s1} → ${s2}${s3}`;
    stepsBox.textContent = [
      `1) Objek Awal: f(x) = ${fStr}`,
      `2) Tahap 1 (kurva hijau putus-putus): ${s1}`,
      `3) Tahap 2: ${s2}`,
      SimState.comboUse3 ? `4) Tahap 3 (Hasil Akhir merah): ${describeComboStep(SimState.combo3)}` : `4) Klik tombol "Tukar Urutan T₁ ↔ T₂" untuk mengamati apakah urutan memengaruhi hasil akhir!`
    ].join('\n');
  }
}

function renderPointsListUI(): void {
  const wrap = document.getElementById('sim-points-list');
  if (!wrap) return;
  wrap.innerHTML = SimState.points
    .map(
      (p, idx) => `
      <div class="flex items-center gap-1.5">
        <span class="w-6 h-6 rounded-lg bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center shrink-0">${escapeHTML(p.label)}</span>
        <span class="text-[11px] text-slate-400">x:</span>
        <input type="number" step="0.5" value="${p.x}" oninput="updateSimPoint(${idx}, 'x', this.value)" class="w-16 px-2 py-1 rounded-lg border border-slate-300 font-mono text-xs">
        <span class="text-[11px] text-slate-400">y:</span>
        <input type="number" step="0.5" value="${p.y}" oninput="updateSimPoint(${idx}, 'y', this.value)" class="w-16 px-2 py-1 rounded-lg border border-slate-300 font-mono text-xs">
        ${
          SimState.points.length > 1
            ? `<button type="button" onclick="removeSimPoint(${idx})" class="ml-auto px-2 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 text-[11px] font-bold">✕</button>`
            : ''
        }
      </div>
    `
    )
    .join('');
  renderPointsMappingBox();
}

function renderPointsMappingBox(): void {
  const box = document.getElementById('sim-points-mapping');
  if (!box) return;
  box.innerHTML = SimState.points
    .map((p) => {
      const m = transformPointActive(p);
      return `<div class="flex items-center justify-between"><span class="text-blue-700 font-bold">${escapeHTML(p.label)}(${fmtNum(p.x)}, ${fmtNum(p.y)})</span><span class="text-slate-400">→</span><span class="text-rose-600 font-bold">${escapeHTML(p.label)}'(${fmtNum(m.x)}, ${fmtNum(m.y)})</span></div>`;
    })
    .join('');
}

function buildComboControlsHTML(slot: 1 | 2 | 3, c: ComboStep): string {
  const label = slot === 1 ? 'Tahap 1 (T₁)' : slot === 2 ? 'Tahap 2 (T₂)' : 'Tahap 3 (T₃)';
  const badgeColor = slot === 1 ? 'bg-emerald-100 text-emerald-800' : slot === 2 ? 'bg-purple-100 text-purple-800' : 'bg-amber-100 text-amber-800';
  let extraInputs = '';
  if (c.type === 'translasi') {
    extraInputs = `
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label class="block text-[10px] font-bold text-slate-500">Geser X (a): <span class="text-primary-700">${fmtNum(c.a)}</span></label>
          <input type="range" min="-8" max="8" step="0.5" value="${c.a}" oninput="updateComboParam(${slot}, 'a', this.value)" class="w-full accent-primary-600">
        </div>
        <div>
          <label class="block text-[10px] font-bold text-slate-500">Geser Y (b): <span class="text-primary-700">${fmtNum(c.b)}</span></label>
          <input type="range" min="-8" max="8" step="0.5" value="${c.b}" oninput="updateComboParam(${slot}, 'b', this.value)" class="w-full accent-primary-600">
        </div>
      </div>
    `;
  } else if (c.type === 'refleksi') {
    extraInputs = `
      <select onchange="updateComboParam(${slot}, 'refType', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white">
        <option value="x-axis" ${c.refType === 'x-axis' ? 'selected' : ''}>Sumbu-X</option>
        <option value="y-axis" ${c.refType === 'y-axis' ? 'selected' : ''}>Sumbu-Y</option>
        <option value="origin" ${c.refType === 'origin' ? 'selected' : ''}>Titik Asal O(0,0)</option>
        <option value="y-x" ${c.refType === 'y-x' ? 'selected' : ''}>Garis y = x</option>
        <option value="y-neg-x" ${c.refType === 'y-neg-x' ? 'selected' : ''}>Garis y = -x</option>
        <option value="x-h" ${c.refType === 'x-h' ? 'selected' : ''}>Garis x = h</option>
        <option value="y-k" ${c.refType === 'y-k' ? 'selected' : ''}>Garis y = k</option>
      </select>
      ${
        c.refType === 'x-h' || c.refType === 'y-k'
          ? `<div>
              <label class="block text-[10px] font-bold text-slate-500">Nilai ${c.refType === 'x-h' ? 'h' : 'k'}: <span class="text-primary-700">${fmtNum(c.refVal)}</span></label>
              <input type="range" min="-6" max="6" step="0.5" value="${c.refVal}" oninput="updateComboParam(${slot}, 'refVal', this.value)" class="w-full accent-primary-600">
            </div>`
          : ''
      }
    `;
  } else if (c.type === 'dilatasi') {
    extraInputs = `
      <div class="grid grid-cols-2 gap-2 items-center">
        <select onchange="updateComboParam(${slot}, 'dilMode', this.value)" class="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white">
          <option value="vertikal" ${c.dilMode === 'vertikal' ? 'selected' : ''}>Vertikal</option>
          <option value="horizontal" ${c.dilMode === 'horizontal' ? 'selected' : ''}>Horizontal</option>
          <option value="seragam" ${c.dilMode === 'seragam' ? 'selected' : ''}>Seragam</option>
        </select>
        <div>
          <label class="block text-[10px] font-bold text-slate-500">Skala k: <span class="text-primary-700">${fmtNum(c.k)}</span></label>
          <input type="range" min="-4" max="4" step="0.25" value="${c.k}" oninput="updateComboParam(${slot}, 'k', this.value)" class="w-full accent-primary-600">
        </div>
      </div>
    `;
  } else {
    extraInputs = `
      <div>
        <label class="block text-[10px] font-bold text-slate-500">Sudut θ: <span class="text-primary-700">${fmtNum(c.angle)}°</span></label>
        <input type="range" min="-360" max="360" step="15" value="${c.angle}" oninput="updateComboParam(${slot}, 'angle', this.value)" class="w-full accent-primary-600">
      </div>
    `;
  }

  return `
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold ${badgeColor}">${label}</span>
        <select onchange="updateComboParam(${slot}, 'type', this.value)" class="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold bg-white">
          <option value="translasi" ${c.type === 'translasi' ? 'selected' : ''}>Translasi</option>
          <option value="refleksi" ${c.type === 'refleksi' ? 'selected' : ''}>Refleksi</option>
          <option value="dilatasi" ${c.type === 'dilatasi' ? 'selected' : ''}>Dilatasi</option>
          <option value="rotasi" ${c.type === 'rotasi' ? 'selected' : ''}>Rotasi</option>
        </select>
      </div>
      ${extraInputs}
    </div>
  `;
}

export function renderSimParamPanel(): void {
  const panel = document.getElementById('sim-param-panel');
  if (!panel) return;

  if (SimState.mode === 'translasi') {
    panel.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-extrabold uppercase tracking-wide text-slate-600">2. Parameter Translasi T(a, b)</span>
        <button type="button" onclick="resetCurrentSimParams()" class="text-[11px] font-bold text-primary-600 hover:underline">↺ Reset</button>
      </div>
      <div class="space-y-3">
        <div>
          <div class="flex justify-between text-xs font-bold mb-1">
            <span class="text-slate-600">Pergeseran Horizontal (a)</span>
            <span id="sim-lbl-tx" class="font-mono text-primary-700">${fmtNum(SimState.tx)}</span>
          </div>
          <input type="range" min="-10" max="10" step="0.5" value="${SimState.tx}" oninput="setSimParam('tx', this.value)" class="w-full accent-primary-600">
          <div class="flex justify-between text-[10px] text-slate-400"><span>Kiri (−)</span><span>0</span><span>Kanan (+)</span></div>
        </div>
        <div>
          <div class="flex justify-between text-xs font-bold mb-1">
            <span class="text-slate-600">Pergeseran Vertikal (b)</span>
            <span id="sim-lbl-ty" class="font-mono text-primary-700">${fmtNum(SimState.ty)}</span>
          </div>
          <input type="range" min="-10" max="10" step="0.5" value="${SimState.ty}" oninput="setSimParam('ty', this.value)" class="w-full accent-primary-600">
          <div class="flex justify-between text-[10px] text-slate-400"><span>Bawah (−)</span><span>0</span><span>Atas (+)</span></div>
        </div>
        <div class="grid grid-cols-3 gap-1.5 pt-1 text-[11px] font-bold">
          <button type="button" onclick="setSimParam('tx', 3); setSimParam('ty', 2); renderSimParamPanel();" class="py-1.5 rounded-lg bg-slate-100 hover:bg-primary-50 text-slate-700">T(3, 2)</button>
          <button type="button" onclick="setSimParam('tx', -3); setSimParam('ty', -2); renderSimParamPanel();" class="py-1.5 rounded-lg bg-slate-100 hover:bg-primary-50 text-slate-700">T(-3, -2)</button>
          <button type="button" onclick="setSimParam('tx', 0); setSimParam('ty', 4); renderSimParamPanel();" class="py-1.5 rounded-lg bg-slate-100 hover:bg-primary-50 text-slate-700">T(0, 4)</button>
        </div>
      </div>
    `;
  } else if (SimState.mode === 'refleksi') {
    panel.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-extrabold uppercase tracking-wide text-slate-600">2. Jenis Pencerminan (Refleksi)</span>
        <button type="button" onclick="resetCurrentSimParams()" class="text-[11px] font-bold text-primary-600 hover:underline">↺ Reset</button>
      </div>
      <div class="grid grid-cols-2 gap-1.5 text-xs font-bold">
        ${(
          [
            ['x-axis', 'Sumbu-X (y = 0)'],
            ['y-axis', 'Sumbu-Y (x = 0)'],
            ['origin', 'Titik Asal O(0,0)'],
            ['y-x', 'Garis y = x'],
            ['y-neg-x', 'Garis y = -x'],
            ['x-h', 'Garis x = h'],
            ['y-k', 'Garis y = k']
          ] as [RefType, string][]
        )
          .map(
            ([val, label]) => `
            <button type="button" onclick="setSimParam('refType', '${val}'); renderSimParamPanel();" class="px-2.5 py-2 rounded-xl border text-left transition ${
              SimState.refType === val
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
            }">${label}</button>
          `
          )
          .join('')}
      </div>
      ${
        SimState.refType === 'x-h'
          ? `<div class="pt-2">
              <div class="flex justify-between text-xs font-bold mb-1">
                <span class="text-slate-600">Garis Vertikal x = h</span>
                <span id="sim-lbl-refH" class="font-mono text-emerald-700">x = ${fmtNum(SimState.refH)}</span>
              </div>
              <input type="range" min="-8" max="8" step="0.5" value="${SimState.refH}" oninput="setSimParam('refH', this.value)" class="w-full accent-emerald-600">
            </div>`
          : ''
      }
      ${
        SimState.refType === 'y-k'
          ? `<div class="pt-2">
              <div class="flex justify-between text-xs font-bold mb-1">
                <span class="text-slate-600">Garis Horizontal y = k</span>
                <span id="sim-lbl-refK" class="font-mono text-emerald-700">y = ${fmtNum(SimState.refK)}</span>
              </div>
              <input type="range" min="-8" max="8" step="0.5" value="${SimState.refK}" oninput="setSimParam('refK', this.value)" class="w-full accent-emerald-600">
            </div>`
          : ''
      }
    `;
  } else if (SimState.mode === 'dilatasi') {
    panel.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-extrabold uppercase tracking-wide text-slate-600">2. Parameter Dilatasi (Skala)</span>
        <button type="button" onclick="resetCurrentSimParams()" class="text-[11px] font-bold text-primary-600 hover:underline">↺ Reset</button>
      </div>
      <div class="grid grid-cols-3 gap-1.5 text-xs font-bold">
        ${(
          [
            ['vertikal', 'Vertikal'],
            ['horizontal', 'Horizontal'],
            ['seragam', 'Seragam']
          ] as [DilMode, string][]
        )
          .map(
            ([m, lbl]) => `
            <button type="button" onclick="setSimParam('dilMode', '${m}'); renderSimParamPanel();" class="py-2 rounded-xl border transition ${
              SimState.dilMode === m
                ? 'bg-amber-500 text-slate-950 border-amber-500 shadow-xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
            }">${lbl}</button>
          `
          )
          .join('')}
      </div>
      <div>
        <div class="flex justify-between text-xs font-bold mb-1">
          <span class="text-slate-600">Faktor Skala (k)</span>
          <span id="sim-lbl-dilK" class="font-mono text-amber-700">${fmtNum(SimState.dilK)}</span>
        </div>
        <input type="range" min="-4" max="4" step="0.25" value="${SimState.dilK}" oninput="setSimParam('dilK', this.value)" class="w-full accent-amber-500">
        <div class="grid grid-cols-4 gap-1 mt-1.5 text-[11px] font-bold">
          <button type="button" onclick="setSimParam('dilK', 0.5); renderSimParamPanel();" class="py-1 rounded-lg bg-slate-100 hover:bg-amber-50">k = 0.5</button>
          <button type="button" onclick="setSimParam('dilK', 2); renderSimParamPanel();" class="py-1 rounded-lg bg-slate-100 hover:bg-amber-50">k = 2</button>
          <button type="button" onclick="setSimParam('dilK', 3); renderSimParamPanel();" class="py-1 rounded-lg bg-slate-100 hover:bg-amber-50">k = 3</button>
          <button type="button" onclick="setSimParam('dilK', -2); renderSimParamPanel();" class="py-1 rounded-lg bg-slate-100 hover:bg-amber-50">k = -2</button>
        </div>
      </div>
      ${
        SimState.dilMode === 'seragam' || SimState.objType === 'points'
          ? `<div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">Pusat X (a)</label>
                <input type="number" step="0.5" value="${SimState.dilCx}" oninput="setSimParam('dilCx', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs">
              </div>
              <div>
                <label class="block text-[11px] font-bold text-slate-500 mb-1">Pusat Y (b)</label>
                <input type="number" step="0.5" value="${SimState.dilCy}" oninput="setSimParam('dilCy', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs">
              </div>
            </div>`
          : ''
      }
    `;
  } else if (SimState.mode === 'rotasi') {
    panel.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-extrabold uppercase tracking-wide text-slate-600">2. Parameter Rotasi (Perputaran)</span>
        <button type="button" onclick="resetCurrentSimParams()" class="text-[11px] font-bold text-primary-600 hover:underline">↺ Reset</button>
      </div>
      <div>
        <div class="flex justify-between text-xs font-bold mb-1">
          <span class="text-slate-600">Sudut Rotasi (θ)</span>
          <span id="sim-lbl-rotAngle" class="font-mono text-rose-600">${fmtNum(SimState.rotAngle)}°</span>
        </div>
        <input type="range" min="-360" max="360" step="5" value="${SimState.rotAngle}" oninput="setSimParam('rotAngle', this.value)" class="w-full accent-rose-600">
        <div class="grid grid-cols-5 gap-1 mt-1.5 text-[11px] font-bold">
          ${[-90, 90, 180, 270, 360]
            .map(
              (deg) => `<button type="button" onclick="setSimParam('rotAngle', ${deg}); renderSimParamPanel();" class="py-1 rounded-lg ${
                SimState.rotAngle === deg ? 'bg-rose-600 text-white' : 'bg-slate-100 hover:bg-rose-50 text-slate-700'
              }">${deg > 0 ? '+' + deg : deg}°</button>`
            )
            .join('')}
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
        <div>
          <label class="block text-[11px] font-bold text-slate-500 mb-1">Pusat Rotasi X (a)</label>
          <input type="number" step="0.5" value="${SimState.rotCx}" oninput="setSimParam('rotCx', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs">
        </div>
        <div>
          <label class="block text-[11px] font-bold text-slate-500 mb-1">Pusat Rotasi Y (b)</label>
          <input type="number" step="0.5" value="${SimState.rotCy}" oninput="setSimParam('rotCy', this.value)" class="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-xs">
        </div>
      </div>
    `;
  } else {
    panel.innerHTML = `
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-extrabold uppercase tracking-wide text-slate-600">2. Rantai Kombinasi (T₂ ∘ T₁)</span>
        <button type="button" onclick="swapComboOrder()" class="px-2.5 py-1 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-800 text-[11px] font-extrabold transition">⇄ Tukar T₁ ↔ T₂</button>
      </div>
      ${buildComboControlsHTML(1, SimState.combo1)}
      ${buildComboControlsHTML(2, SimState.combo2)}
      <label class="flex items-center gap-2 text-xs font-bold text-slate-700 pt-1">
        <input type="checkbox" ${SimState.comboUse3 ? 'checked' : ''} onchange="toggleCombo3(this.checked)" class="rounded accent-primary-600">
        <span>Tambahkan Tahap 3 (T₃)</span>
      </label>
      ${SimState.comboUse3 ? buildComboControlsHTML(3, SimState.combo3) : ''}
    `;
  }
}

export function resizeSimCanvas(): void {
  const wrap = document.getElementById('sim-canvas-wrap');
  const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement | null;
  if (!wrap || !canvas) return;
  const rect = wrap.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(rect.width * dpr);
  canvas.height = Math.floor(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

export function drawSimulation(): void {
  const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement | null;
  const wrap = document.getElementById('sim-canvas-wrap');
  if (!canvas || !wrap) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = wrap.clientWidth;
  const h = wrap.clientHeight;
  if (w <= 0 || h <= 0) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cx = w / 2 + SimState.offsetX;
  const cy = h / 2 + SimState.offsetY;
  const sc = SimState.scale;
  const toSX = (wx: number) => cx + wx * sc;
  const toSY = (wy: number) => cy - wy * sc;
  const toWX = (sx: number) => (sx - cx) / sc;
  const toWY = (sy: number) => (cy - sy) / sc;

  // Clear background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Adaptive grid step
  let step = 1;
  if (sc < 20) step = 2;
  if (sc < 11) step = 5;
  if (sc > 90) step = 0.5;

  const minX = Math.floor(toWX(0) / step) * step - step;
  const maxX = Math.ceil(toWX(w) / step) * step + step;
  const minY = Math.floor(toWY(h) / step) * step - step;
  const maxY = Math.ceil(toWY(0) / step) * step + step;

  // Draw grid lines
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#f1f5f9';
  ctx.beginPath();
  for (let gx = minX; gx <= maxX; gx += step) {
    const sx = toSX(gx);
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, h);
  }
  for (let gy = minY; gy <= maxY; gy += step) {
    const sy = toSY(gy);
    ctx.moveTo(0, sy);
    ctx.lineTo(w, sy);
  }
  ctx.stroke();

  // Axes
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, cy);
  ctx.lineTo(w, cy);
  ctx.moveTo(cx, 0);
  ctx.lineTo(cx, h);
  ctx.stroke();

  // Tick labels
  ctx.fillStyle = '#64748b';
  ctx.font = '600 10px Inter, sans-serif';
  ctx.textAlign = 'center';
  for (let gx = minX; gx <= maxX; gx += step) {
    if (Math.abs(gx) < 1e-6) continue;
    const sx = toSX(gx);
    if (sx < 14 || sx > w - 14) continue;
    const labelY = Math.max(14, Math.min(h - 6, cy + 14));
    ctx.fillText(fmtNum(gx), sx, labelY);
  }
  ctx.textAlign = 'right';
  for (let gy = minY; gy <= maxY; gy += step) {
    if (Math.abs(gy) < 1e-6) continue;
    const sy = toSY(gy);
    if (sy < 12 || sy > h - 10) continue;
    const labelX = Math.max(24, Math.min(w - 6, cx - 6));
    ctx.fillText(fmtNum(gy), labelX, sy + 3);
  }

  // Axis letters
  ctx.fillStyle = '#334155';
  ctx.font = '800 11px Inter, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('X', w - 6, Math.max(14, Math.min(h - 8, cy - 6)));
  ctx.textAlign = 'left';
  ctx.fillText('Y', Math.max(6, Math.min(w - 16, cx + 6)), 14);

  // Draw extra geometric guides (mirror lines / centers)
  if (SimState.mode === 'refleksi') {
    ctx.save();
    ctx.strokeStyle = '#059669';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    if (SimState.refType === 'x-axis') {
      ctx.moveTo(0, cy); ctx.lineTo(w, cy);
    } else if (SimState.refType === 'y-axis') {
      ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
    } else if (SimState.refType === 'y-x') {
      const m = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY)) + 5;
      ctx.moveTo(toSX(-m), toSY(-m)); ctx.lineTo(toSX(m), toSY(m));
    } else if (SimState.refType === 'y-neg-x') {
      const m = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY)) + 5;
      ctx.moveTo(toSX(-m), toSY(m)); ctx.lineTo(toSX(m), toSY(-m));
    } else if (SimState.refType === 'x-h') {
      const sx = toSX(SimState.refH);
      ctx.moveTo(sx, 0); ctx.lineTo(sx, h);
    } else if (SimState.refType === 'y-k') {
      const sy = toSY(SimState.refK);
      ctx.moveTo(0, sy); ctx.lineTo(w, sy);
    }
    ctx.stroke();
    if (SimState.refType === 'origin') {
      ctx.setLineDash([]);
      ctx.fillStyle = '#059669';
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else if (SimState.mode === 'rotasi' || (SimState.mode === 'dilatasi' && (SimState.dilMode === 'seragam' || SimState.objType === 'points'))) {
    const px = SimState.mode === 'rotasi' ? SimState.rotCx : SimState.dilCx;
    const py = SimState.mode === 'rotasi' ? SimState.rotCy : SimState.dilCy;
    ctx.save();
    ctx.fillStyle = '#059669';
    ctx.beginPath();
    ctx.arc(toSX(px), toSY(py), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '700 11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`P(${fmtNum(px)}, ${fmtNum(py)})`, toSX(px) + 7, toSY(py) - 6);
    ctx.restore();
  }

  // Plot either Function or Points/Polygon
  if (SimState.objType === 'function') {
    const fn = SimState.compiledFn;
    const span = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY), 12) + 8;
    const samples = 900;
    const dx = (2 * span) / samples;

    const plotCurve = (
      mapper: (pt: { x: number; y: number }) => { x: number; y: number },
      color: string,
      width: number,
      dashed = false
    ) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (dashed) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      let penDown = false;
      let prevSX = 0;
      let prevSY = 0;
      for (let i = 0; i <= samples; i++) {
        const x = -span + i * dx;
        const y = fn(x);
        if (!Number.isFinite(y) || Math.abs(y) > span * 3) {
          penDown = false;
          continue;
        }
        const mapped = mapper({ x, y });
        if (!Number.isFinite(mapped.x) || !Number.isFinite(mapped.y)) {
          penDown = false;
          continue;
        }
        const sx = toSX(mapped.x);
        const sy = toSY(mapped.y);
        if (penDown && Math.hypot(sx - prevSX, sy - prevSY) > Math.max(w, h) * 0.65) {
          penDown = false;
        }
        if (penDown) {
          ctx.lineTo(sx, sy);
        } else {
          ctx.moveTo(sx, sy);
          penDown = true;
        }
        prevSX = sx;
        prevSY = sy;
      }
      ctx.stroke();
      ctx.restore();
    };

    // Original curve (Blue)
    plotCurve((p) => p, '#2563eb', 2.8, false);

    // Intermediate step 1 curve in Kombinasi mode (Dashed Green)
    if (SimState.mode === 'kombinasi') {
      plotCurve((p) => applySinglePointTransform(p, comboStepToSpec(SimState.combo1)), '#059669', 2, true);
    }

    // Final transformed curve (Rose Red)
    plotCurve((p) => transformPointActive(p), '#e11d48', 3, false);

    // Sample reference translation vector arrow from (0, f(0)) if finite
    if (SimState.mode === 'translasi') {
      const y0 = fn(0);
      if (Number.isFinite(y0) && Math.abs(y0) < 12) {
        drawVectorArrow(ctx, toSX(0), toSY(y0), toSX(SimState.tx), toSY(y0 + SimState.ty), '#059669');
      }
    }
  } else {
    const origPts = SimState.points;
    const transPts = origPts.map((p) => ({ label: `${p.label}'`, ...transformPointActive(p) }));

    // Draw polygon fill/outline if >= 2 points
    const drawPoly = (pts: { x: number; y: number }[], stroke: string, fill: string, dashed = false) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.fillStyle = fill;
      ctx.lineWidth = 2.4;
      if (dashed) ctx.setLineDash([5, 4]);
      ctx.beginPath();
      pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toSX(p.x), toSY(p.y));
        else ctx.lineTo(toSX(p.x), toSY(p.y));
      });
      if (pts.length >= 3) {
        ctx.closePath();
        ctx.fill();
      }
      ctx.stroke();
      ctx.restore();
    };

    drawPoly(origPts, '#2563eb', 'rgba(37, 99, 235, 0.12)');
    if (SimState.mode === 'kombinasi') {
      const midPts = origPts.map((p) => applySinglePointTransform(p, comboStepToSpec(SimState.combo1)));
      drawPoly(midPts, '#059669', 'rgba(5, 150, 105, 0.08)', true);
    }
    drawPoly(transPts, '#e11d48', 'rgba(225, 29, 72, 0.14)');

    // Translation vectors for points
    if (SimState.mode === 'translasi') {
      origPts.forEach((p, idx) => {
        const t = transPts[idx];
        drawVectorArrow(ctx, toSX(p.x), toSY(p.y), toSX(t.x), toSY(t.y), '#059669');
      });
    }

    // Draw dots & coordinate labels
    const drawDots = (pts: { label: string; x: number; y: number }[], color: string) => {
      ctx.save();
      ctx.font = '700 11px Inter, sans-serif';
      ctx.textAlign = 'left';
      pts.forEach((p) => {
        const sx = toSX(p.x);
        const sy = toSY(p.y);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fillText(`${p.label}(${fmtNum(p.x)},${fmtNum(p.y)})`, sx + 7, sy - 6);
      });
      ctx.restore();
    };
    drawDots(origPts, '#1d4ed8');
    drawDots(transPts, '#be123c');
  }

  updateLiveMathBar();
}

function drawVectorArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist < 4) return;
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const head = 8;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function initSimCanvasEvents(): void {
  if (canvasListenersAttached) return;
  const canvas = document.getElementById('sim-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  canvasListenersAttached = true;

  const updateCursorReadout = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = (sx - (rect.width / 2 + SimState.offsetX)) / SimState.scale;
    const wy = (rect.height / 2 + SimState.offsetY - sy) / SimState.scale;
    const el = document.getElementById('sim-cursor-coord');
    if (el) el.textContent = `(${wx.toFixed(1)}, ${wy.toFixed(1)})`;
  };

  canvas.addEventListener('mousedown', (e) => {
    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragOriginOffsetX = SimState.offsetX;
    dragOriginOffsetY = SimState.offsetY;
  });

  window.addEventListener('mousemove', (e) => {
    if (isDragging) {
      SimState.offsetX = dragOriginOffsetX + (e.clientX - dragStartX);
      SimState.offsetY = dragOriginOffsetY + (e.clientY - dragStartY);
      drawSimulation();
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    updateCursorReadout(e.clientX, e.clientY);
  });

  window.addEventListener('mouseup', () => {
    isDragging = false;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    zoomSim(factor);
  }, { passive: false });

  // Touch drag support for mobile/tablet
  canvas.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      isDragging = true;
      dragStartX = e.touches[0].clientX;
      dragStartY = e.touches[0].clientY;
      dragOriginOffsetX = SimState.offsetX;
      dragOriginOffsetY = SimState.offsetY;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', (e) => {
    if (isDragging && e.touches.length === 1) {
      e.preventDefault();
      SimState.offsetX = dragOriginOffsetX + (e.touches[0].clientX - dragStartX);
      SimState.offsetY = dragOriginOffsetY + (e.touches[0].clientY - dragStartY);
      updateCursorReadout(e.touches[0].clientX, e.touches[0].clientY);
      drawSimulation();
    }
  }, { passive: false });

  canvas.addEventListener('touchend', () => {
    isDragging = false;
  });
}

// ==================== PUBLIC SIM HANDLERS ====================

export function setSimMode(mode: SimMode): void {
  SimState.mode = mode;
  document.querySelectorAll('.sim-mode-btn').forEach((btn) => {
    const active = btn.id === `sim-tab-${mode}`;
    btn.className = active
      ? 'sim-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition bg-primary-600 text-white shadow-xs'
      : 'sim-mode-btn px-3 py-1.5 rounded-xl text-xs font-bold transition bg-slate-100 text-slate-700 hover:bg-slate-200';
  });
  renderSimParamPanel();
  drawSimulation();
}

export function setSimObjectType(type: SimObjType): void {
  SimState.objType = type;
  const fBtn = document.getElementById('sim-obj-btn-function');
  const pBtn = document.getElementById('sim-obj-btn-points');
  const fWrap = document.getElementById('sim-func-controls');
  const pWrap = document.getElementById('sim-points-controls');
  if (fBtn) {
    fBtn.className = type === 'function'
      ? 'px-3 py-1 rounded-lg transition bg-white text-primary-700 shadow-xs'
      : 'px-3 py-1 rounded-lg transition text-slate-600 hover:text-slate-900';
  }
  if (pBtn) {
    pBtn.className = type === 'points'
      ? 'px-3 py-1 rounded-lg transition bg-white text-primary-700 shadow-xs'
      : 'px-3 py-1 rounded-lg transition text-slate-600 hover:text-slate-900';
  }
  if (fWrap) fWrap.classList.toggle('hidden', type !== 'function');
  if (pWrap) pWrap.classList.toggle('hidden', type !== 'points');
  if (type === 'points') renderPointsListUI();
  renderSimParamPanel();
  drawSimulation();
}

export function applyFuncPreset(val: string): void {
  const inp = document.getElementById('sim-func-input') as HTMLInputElement | null;
  if (inp) inp.value = val;
  onCustomFuncInput();
}

export function onCustomFuncInput(): void {
  const inp = document.getElementById('sim-func-input') as HTMLInputElement | null;
  const errEl = document.getElementById('sim-func-error');
  if (!inp) return;
  const val = inp.value.trim();
  try {
    const fn = compileMathFunction(val);
    SimState.funcExpr = val;
    SimState.compiledFn = fn;
    if (errEl) errEl.classList.add('hidden');
    drawSimulation();
  } catch (err) {
    if (errEl) {
      errEl.textContent = err instanceof Error ? err.message : 'Persamaan tidak valid';
      errEl.classList.remove('hidden');
    }
  }
}

export function setPointPreset(type: 'single' | 'triangle' | 'quad'): void {
  if (type === 'single') {
    SimState.points = [{ label: 'P', x: 2, y: 3 }];
  } else if (type === 'triangle') {
    SimState.points = [
      { label: 'A', x: 1, y: 1 },
      { label: 'B', x: 4, y: 1 },
      { label: 'C', x: 2, y: 4 }
    ];
  } else {
    SimState.points = [
      { label: 'A', x: 1, y: 1 },
      { label: 'B', x: 4, y: 1 },
      { label: 'C', x: 4, y: 3 },
      { label: 'D', x: 1, y: 3 }
    ];
  }
  renderPointsListUI();
  drawSimulation();
}

export function addSimPoint(): void {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const nextLabel = letters[SimState.points.length % letters.length];
  SimState.points.push({ label: nextLabel, x: 0, y: 2 });
  renderPointsListUI();
  drawSimulation();
}

export function removeSimPoint(idx: number): void {
  if (SimState.points.length <= 1) return;
  SimState.points.splice(idx, 1);
  renderPointsListUI();
  drawSimulation();
}

export function updateSimPoint(idx: number, axis: 'x' | 'y', val: string): void {
  const num = parseFloat(val);
  if (!Number.isFinite(num) || !SimState.points[idx]) return;
  SimState.points[idx][axis] = num;
  renderPointsMappingBox();
  drawSimulation();
}

export function setSimParam(key: string, val: string | number): void {
  if (key === 'refType') {
    SimState.refType = val as RefType;
  } else if (key === 'dilMode') {
    SimState.dilMode = val as DilMode;
  } else {
    let num = typeof val === 'number' ? val : parseFloat(val);
    if (!Number.isFinite(num)) return;
    if (key === 'dilK' && Math.abs(num) < 0.05) num = num >= 0 ? 0.25 : -0.25;
    (SimState as Record<string, unknown>)[key] = num;
    const lbl = document.getElementById(`sim-lbl-${key}`);
    if (lbl) {
      if (key === 'rotAngle') lbl.textContent = `${fmtNum(num)}°`;
      else if (key === 'refH') lbl.textContent = `x = ${fmtNum(num)}`;
      else if (key === 'refK') lbl.textContent = `y = ${fmtNum(num)}`;
      else lbl.textContent = fmtNum(num);
    }
  }
  drawSimulation();
}

export function updateComboParam(slot: 1 | 2 | 3, key: string, val: string): void {
  const target = slot === 1 ? SimState.combo1 : slot === 2 ? SimState.combo2 : SimState.combo3;
  if (key === 'type') {
    target.type = val as ComboStep['type'];
    renderSimParamPanel();
  } else if (key === 'refType') {
    target.refType = val as RefType;
    renderSimParamPanel();
  } else if (key === 'dilMode') {
    target.dilMode = val as DilMode;
  } else {
    let num = parseFloat(val);
    if (!Number.isFinite(num)) return;
    if (key === 'k' && Math.abs(num) < 0.05) num = num >= 0 ? 0.25 : -0.25;
    (target as unknown as Record<string, unknown>)[key] = num;
    renderSimParamPanel();
  }
  drawSimulation();
}

export function swapComboOrder(): void {
  const tmp = { ...SimState.combo1 };
  SimState.combo1 = { ...SimState.combo2 };
  SimState.combo2 = tmp;
  renderSimParamPanel();
  drawSimulation();
}

export function toggleCombo3(enabled: boolean): void {
  SimState.comboUse3 = !!enabled;
  renderSimParamPanel();
  drawSimulation();
}

export function resetCurrentSimParams(): void {
  if (SimState.mode === 'translasi') {
    SimState.tx = 2; SimState.ty = 1;
  } else if (SimState.mode === 'refleksi') {
    SimState.refType = 'x-axis'; SimState.refH = 2; SimState.refK = 1;
  } else if (SimState.mode === 'dilatasi') {
    SimState.dilMode = 'vertikal'; SimState.dilK = 2; SimState.dilCx = 0; SimState.dilCy = 0;
  } else if (SimState.mode === 'rotasi') {
    SimState.rotAngle = 90; SimState.rotCx = 0; SimState.rotCy = 0;
  }
  renderSimParamPanel();
  drawSimulation();
}

export function zoomSim(factor: number): void {
  SimState.scale = Math.max(10, Math.min(140, SimState.scale * factor));
  drawSimulation();
}

export function resetSimViewport(): void {
  SimState.scale = 36;
  SimState.offsetX = 0;
  SimState.offsetY = 0;
  drawSimulation();
}

export function toggleSimSteps(): void {
  const el = document.getElementById('sim-steps-box');
  if (el) el.classList.toggle('hidden');
}

export function loadSimPreset(preset: {
  mode: SimMode;
  objType: SimObjType;
  expr?: string;
  params?: Record<string, unknown>;
}): void {
  setSimObjectType(preset.objType);
  if (preset.expr) {
    const inp = document.getElementById('sim-func-input') as HTMLInputElement | null;
    if (inp) inp.value = preset.expr;
    onCustomFuncInput();
  }
  if (preset.params) {
    Object.entries(preset.params).forEach(([k, v]) => {
      (SimState as Record<string, unknown>)[k] = v;
    });
  }
  setSimMode(preset.mode);
  resetSimViewport();
}
