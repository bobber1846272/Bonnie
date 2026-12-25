// Zet Bonnie klaar in www/ en maakt de Windows-installer. `node build.js www` doet alleen het klaarzetten.
const fs = require('fs'), path = require('path');
const bron = path.join(__dirname, '..', '..'), www = path.join(__dirname, 'www');
fs.rmSync(www, { recursive: true, force: true });
fs.mkdirSync(www);
for (const f of ['index.html', 'bonnie-cloud.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'vendor'])
  fs.cpSync(path.join(bron, f), path.join(www, f), { recursive: true });
if (process.argv[2] !== 'www') {
  const { build, Platform, Arch } = require('electron-builder');
  const version = fs.readFileSync(path.join(__dirname, '..', 'VERSIE'), 'utf8').trim();
  build({ targets: Platform.WINDOWS.createTarget('nsis', Arch.x64), config: { extraMetadata: { version } }, publish: 'never' })
    .then(f => console.log(f.join('\n')), e => { console.error(e); process.exit(1) });
}
