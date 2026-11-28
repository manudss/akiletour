/* Génère les icônes PNG à partir de docs/play-store/icone.svg (icône validée : porte entrouverte avec ?, roue colorée, fond turquoise). */
const puppeteer = require('puppeteer-core'), fs = require('fs'), path = require('path');
const svg = fs.readFileSync(path.join(__dirname, '../docs/play-store/icone.svg'), 'utf8');
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] });
  const p = await b.newPage();
  async function render(size, out, square) {
    const s = square ? svg.replace('rx="23"', 'rx="0"') : svg;
    await p.setViewport({ width: size, height: size });
    await p.setContent('<body style="margin:0;background:transparent">' + s.replace('width="100" height="100"', `width="${size}" height="${size}"`) + '</body>');
    await p.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  }
  for (const [d, s] of Object.entries(sizes)) await render(s, path.join(__dirname, `../app/src/main/res/mipmap-${d}/ic_launcher.png`));
  await render(512, path.join(__dirname, '../docs/play-store/icon-512.png'), true);
  await b.close();
})();
