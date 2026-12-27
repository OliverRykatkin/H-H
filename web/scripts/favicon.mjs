/**
 * Ritar sajtens ikoner: hemicykeln i tre lika stora fält, i partifärger ur kontrakten.
 * Körs för hand om färgerna ändras (`node scripts/favicon.mjs`); resultatet är committat i public/.
 * sharp följer med Astro.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = path.dirname(fileURLToPath(import.meta.url));
const pub = path.join(here, "..", "public");
const constants = fs.readFileSync(path.join(here, "..", "..", "contracts", "ts", "constants.ts"), "utf-8");
const party = JSON.parse(constants.match(/export const PARTY_COLORS[^=]*= (\{.*\});/)[1]);
const COLORS = [party.S, party.M, party.SD];
const CX = 32, CY = 47, OUTER = 30, INNER = 12.5, GAP = 3.5;

const point = (r, a) => `${+(CX - r * Math.cos(a)).toFixed(2)} ${+(CY - r * Math.sin(a)).toFixed(2)}`;
const paths = COLORS.map((color, i) => {
  // Mellanrummet är lika brett längs hela kanten, därför olika vinkel på ytter- och innerbågen.
  const inset = (r) => Math.asin(GAP / 2 / r);
  const from = (r) => (i * Math.PI) / 3 + (i > 0 ? inset(r) : 0);
  const to = (r) => ((i + 1) * Math.PI) / 3 - (i < 2 ? inset(r) : 0);
  return `  <path fill="${color}" d="M${point(OUTER, from(OUTER))}A${OUTER} ${OUTER} 0 0 1 ${point(OUTER, to(OUTER))}L${point(INNER, to(INNER))}A${INNER} ${INNER} 0 0 0 ${point(INNER, from(INNER))}Z"/>`;
}).join("\n");
const svg = (rx, body = paths) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">\n  <rect width="64" height="64" rx="${rx}" fill="#fff"/>\n${body}\n</svg>\n`;
const png = (source, size) => sharp(Buffer.from(source), { density: size * 4.5 }).resize(size, size).png().toBuffer();

/** ICO med PNG-bilder: huvud (6 byte), en post per storlek (16 byte), sedan bilderna. */
function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let offset = head.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    head.writeUInt8(size, at);
    head.writeUInt8(size, at + 1);
    head.writeUInt16LE(1, at + 4);
    head.writeUInt16LE(32, at + 6);
    head.writeUInt32LE(data.length, at + 8);
    head.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...images.map((im) => im.data)]);
}

const icon = svg(10);
fs.writeFileSync(path.join(pub, "favicon.svg"), icon);
fs.writeFileSync(path.join(pub, "favicon.ico"), ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(icon, size) })))));
// iOS rundar hörnen själv: hel vit yta och lite mer luft runt märket.
fs.writeFileSync(path.join(pub, "apple-touch-icon.png"), await png(svg(0, `<g transform="translate(6.4 6.4) scale(.8)">\n${paths}\n</g>`), 180));
