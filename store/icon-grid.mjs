// IveDue pixel mark: 16x16. 1 = emerald body, 3 = mint calendar band, 2 = white check, 0 = transparent.
export const GRID = [
  "0111111111111110",
  "1333333333333331",
  "1333333333333331",
  "1111111111111111",
  "1111111111111111",
  "1111111111112211",
  "1111111111122211",
  "1111111111222111",
  "1122111112221111",
  "1122211122211111",
  "1112222222111111",
  "1111222221111111",
  "1111122211111111",
  "1111111111111111",
  "1111111111111111",
  "0111111111111110"
];
export const COLORS = { 1: "#0d5245", 2: "#ffffff", 3: "#6fc4ab" };

/** SVG for the mark; `pad` cells of transparent margin around the 16-cell grid. */
export function markSvg(size, pad = 0) {
  const cells = 16 + pad * 2;
  let rects = "";
  GRID.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== "0") rects += `<rect x="${x + pad}" y="${y + pad}" width="1" height="1" fill="${COLORS[c]}"/>`;
    })
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${cells} ${cells}" shape-rendering="crispEdges">${rects}</svg>`;
}
