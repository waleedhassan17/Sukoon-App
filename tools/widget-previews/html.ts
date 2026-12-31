/**
 * A widget tree (react-native-android-widget's buildWidgetTree, what Android
 * draws) as HTML, close enough to the device for the widget picker's preview
 * images: LinearLayout as flexbox, FrameLayout as stacked grid cells,
 * SvgWidget inline, TextWidget with its size, weight, line height, letter
 * spacing and line limit. `S` px per dp.
 */

interface Tree {
  type: string;
  props: Record<string, any>;
  children?: Tree[];
}

/** Android's #AARRGGBB as CSS #RRGGBBAA. */
function color(c: string): string {
  return /^#[0-9a-fA-F]{8}$/.test(c) ? `#${c.slice(3)}${c.slice(1, 3)}` : c;
}

// android.view.Gravity: horizontal and vertical bits.
const H: Record<number, string> = { 1: 'center', 3: 'flex-start', 5: 'flex-end', 0x800003: 'flex-start', 0x800005: 'flex-end' };
const V: Record<number, string> = { 16: 'center', 48: 'flex-start', 80: 'flex-end' };

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function box(p: Record<string, any>, parent: 'row' | 'column' | null, S: number): string[] {
  const css: string[] = [];
  const main = parent === 'row' ? 'width' : 'height';
  for (const k of ['width', 'height']) {
    const v = p[k];
    if (typeof v === 'number') css.push(`${k}:${v * S}px`, 'flex-shrink:0');
    else if (v === 'match_parent') {
      if (parent === null) css.push(`${k}:100%`);
      else if (k === main) css.push('flex:1 1 auto');
      else css.push('align-self:stretch');
    }
  }
  if (p.weight) css.push('flex:1 1 0', 'min-width:0', 'min-height:0');
  const sides = (o: any, name: string) => o && css.push(`${name}:${o.top * S}px ${o.right * S}px ${o.bottom * S}px ${o.left * S}px`);
  sides(p.margin, 'margin');
  sides(p.padding, 'padding');
  if (p.backgroundColor) css.push(`background:${color(p.backgroundColor)}`);
  if (p.backgroundGradient) {
    const g = p.backgroundGradient;
    css.push(`background:linear-gradient(135deg, ${color(g.from)}, ${color(g.to)})`);
  }
  if (p.borderRadius) {
    const r = p.borderRadius;
    css.push(`border-radius:${r.topLeft * S}px ${r.topRight * S}px ${r.bottomRight * S}px ${r.bottomLeft * S}px`);
  }
  if (p.overflow === 'hidden') css.push('overflow:hidden');
  return css;
}

/**
 * Per dp of font size: a single line's height with Android's font padding
 * (`box`), and the padding above the first and below the last line when a line
 * height is set (head bbox beyond hhea ascent / descent).
 */
const METRICS: Record<string, { box: number; top: number; bottom: number }> = {
  system: { box: 1.33, top: 0.13, bottom: 0.03 },
  AlQalamQuran: { box: 1.74, top: 0, bottom: 0 },
  JameelNooriNastaleeq: { box: 2.04, top: 0.36, bottom: 0.27 },
};

export function treeToHtml(t: Tree, S: number, parent: 'row' | 'column' | null = null): string {
  const p = t.props;
  const kids = (dir: 'row' | 'column' | null) => (t.children ?? []).map((c) => treeToHtml(c, S, dir)).join('');
  switch (t.type) {
    case 'LinearLayoutWidget': {
      const dir = p.orientation === 'HORIZONTAL' ? 'row' : 'column';
      const g = p.gravity ?? 0x800033;
      const h = H[g & 0x800007] ?? H[g & 7] ?? 'flex-start';
      const v = V[g & 0x70] ?? 'flex-start';
      // A horizontal LinearLayout lines its children up on their baselines.
      const across = dir === 'row' ? (v === 'center' ? 'center' : 'baseline') : h;
      const css = ['display:flex', `flex-direction:${dir}`, `justify-content:${dir === 'row' ? h : v}`, `align-items:${across}`, 'box-sizing:border-box', ...box(p, parent, S)];
      return `<div style="${css.join(';')}">${kids(dir)}</div>`;
    }
    case 'FrameLayoutWidget': {
      const css = ['display:grid', 'box-sizing:border-box', ...box(p, parent, S)];
      const layers = (t.children ?? [])
        .map((c) => `<div style="grid-area:1/1;display:flex;flex-direction:column;min-height:0">${treeToHtml(c, S, null)}</div>`)
        .join('');
      return `<div style="${css.join(';')}">${layers}</div>`;
    }
    case 'SvgWidget': {
      const svg = String(p.svgString).replace('<svg ', '<svg style="width:100%;height:100%;display:block" ');
      return `<div style="${['display:block', ...box(p, parent, S)].join(';')}">${svg}</div>`;
    }
    case 'TextWidget': {
      const family = p.fontFamily ? `'${p.fontFamily}'` : `'Roboto','Noto Sans','Noto Naskh Arabic',sans-serif`;
      const m = METRICS[p.fontFamily] ?? METRICS.system;
      const px = p.fontSize * S;
      const css = [
        `font-family:${family}`,
        `font-size:${p.fontSize * S}px`,
        `color:${color(p.color)}`,
        `font-weight:${p.fontWeight ?? 400}`,
        `text-align:${p.textAlign ?? 'left'}`,
        // A line as Android sets it: the font's own box, or the given height plus the font padding.
        p.lineHeight ? `line-height:${p.lineHeight * S}px;padding:${m.top * px}px 0 ${m.bottom * px}px` : `line-height:${m.box * px}px`,
        p.letterSpacing ? `letter-spacing:${p.letterSpacing * S}px` : '',
        'white-space:pre-wrap',
        'overflow:hidden',
        'display:-webkit-box',
        '-webkit-box-orient:vertical',
        `-webkit-line-clamp:${p.maxLines ?? 99}`,
        'unicode-bidi:plaintext',
        ...box(p, parent, S),
      ];
      return `<div style="${css.filter(Boolean).join(';')}">${esc(String(p.text))}</div>`;
    }
    default:
      throw new Error(`No preview for ${t.type}`);
  }
}
