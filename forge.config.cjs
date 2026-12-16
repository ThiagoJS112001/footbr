const { join } = require('node:path');

const icon = join(__dirname, 'desktop', 'footbr.ico');

module.exports = {
  packagerConfig: {
    asar: true,
    icon,
    ignore: /^\/(?!desktop(?:\/|$)|dist(?:\/|$)|node_modules(?:\/|$)|package\.json$)|^\/desktop\/backend\.ts$/,
  },
  makers: [{
    name: '@electron-forge/maker-squirrel',
    config: {
      authors: 'FootBR',
      description: 'Jogo de gerenciamento de futebol',
      setupExe: 'FootBR-Setup.exe',
      setupIcon: icon,
    },
  }],
};
