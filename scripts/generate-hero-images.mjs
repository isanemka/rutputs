// Creates the smaller widths of the landscape photos in public/img that
// heroImagesFor() and workPhotoFor() (src/data/site-pages.js) refer to:
//   public/img/25050.webp → 25050-800.webp, 25050-1200.webp, 25050-1600.webp
// Run it after adding or replacing a photo, and commit the result:
//   npm run images

import path from 'node:path';
import sharp from 'sharp';
import { LANDSCAPE_PHOTOS } from '../src/data/site-pages.js';

const dir = path.resolve('public/img');

for (const { name, widths } of LANDSCAPE_PHOTOS) {
  for (const width of widths) {
    const file = path.join(dir, `${name}-${width}.webp`);
    const { size } = await sharp(path.join(dir, `${name}.webp`))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 72 })
      .toFile(file);
    console.log(`${path.relative(process.cwd(), file)} ${Math.round(size / 1024)} kB`);
  }
}
