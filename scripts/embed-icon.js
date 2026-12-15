const path = require('node:path');
const fs = require('node:fs');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;

  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const icoPath = path.resolve(context.packager.projectDir, 'assets', 'icon.ico');

  if (!fs.existsSync(exePath) || !fs.existsSync(icoPath)) {
    console.warn('[afterPack] Skipping icon embed: exe or icon.ico not found.');
    return;
  }

  const rceditMod = require('rcedit');
  const rcedit = typeof rceditMod === 'function' ? rceditMod : rceditMod.rcedit;

  console.log(`[afterPack] Embedding ${icoPath} into ${exePath}...`);
  await rcedit(exePath, {
    icon: icoPath,
    'version-string': {
      ProductName: 'Chronos Calendar',
      FileDescription: 'Chronos Calendar',
      CompanyName: 'Chronos',
      OriginalFilename: exeName,
    },
  });
  console.log('[afterPack] Icon embedded successfully into executable!');
};
