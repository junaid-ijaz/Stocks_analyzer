// Makes the installed app's icons from the site's logo (src/app/icon.svg). Run again if the logo changes:
//   node scripts/make-icons.mjs
import { readFile } from "node:fs/promises";
import sharp from "sharp";

const svg = await readFile(new URL("../src/app/icon.svg", import.meta.url), "utf8");
// The tag on its own, without the rounded square: for "maskable" icons the phone cuts its own shape,
// so the picture sits in the middle 60% on a full square of the same dark colour.
const tag = svg.replace(/<rect[^>]*\/>/, "").replace('viewBox="0 0 32 32"', 'viewBox="-5.3 -5.3 42.6 42.6"');
const maskable = tag.replace(/<svg([^>]*)>/, '<svg$1><rect x="-5.3" y="-5.3" width="42.6" height="42.6" fill="#1c1917"/>');
// Apple rounds the corners itself, and shows a transparent corner as black: a full square too.
const square = svg.replace(/rx="8"/, 'rx="0"');

const out = [
  [svg, 192, "public/icons/icon-192.png"],
  [svg, 512, "public/icons/icon-512.png"],
  [maskable, 512, "public/icons/maskable-512.png"],
  [square, 180, "src/app/apple-icon.png"],
];
for (const [source, size, file] of out) {
  await sharp(Buffer.from(source), { density: (72 * size) / 32 }).resize(size, size).png().toFile(file);
  console.log(file);
}
