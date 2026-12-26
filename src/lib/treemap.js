// Lays items out in a box, each with its value's share of the area and as
// near square as it can be (the squarified treemap of Bruls, Huizing and van
// Wijk): a row is filled along the shorter side for as long as one more item
// makes its tiles squarer. Biggest first, from the top left.

/** @returns {Array<{ item: object, x: number, y: number, w: number, h: number }>} */
export function treemap(items, box) {
  const left = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  const total = left.reduce((s, i) => s + i.value, 0);
  let { x, y, w, h } = box;
  if (!(total > 0) || !(w > 0) || !(h > 0)) return [];
  const scale = (w * h) / total;
  const out = [];
  // The worst shape in a row of these areas along a side this long.
  const worst = (areas, side) => {
    const sum = areas.reduce((s, a) => s + a, 0);
    const thick = sum / side;
    return Math.max(...areas.map((a) => Math.max(thick / (a / thick), a / thick / thick)));
  };
  while (left.length) {
    const side = Math.min(w, h);
    const row = [left.shift()];
    let areas = [row[0].value * scale];
    while (left.length) {
      const next = [...areas, left[0].value * scale];
      if (worst(next, side) > worst(areas, side)) break;
      areas = next;
      row.push(left.shift());
    }
    const thick = areas.reduce((s, a) => s + a, 0) / side;
    let at = 0;
    row.forEach((item, i) => {
      const long = areas[i] / thick;
      out.push(w >= h ? { item, x, y: y + at, w: thick, h: long } : { item, x: x + at, y, w: long, h: thick });
      at += long;
    });
    if (w >= h) {
      x += thick;
      w -= thick;
    } else {
      y += thick;
      h -= thick;
    }
  }
  return out;
}
