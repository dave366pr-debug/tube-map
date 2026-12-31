/* Gives sw.js a new version whenever a file of the app has changed, so phones pick up the update */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '..'), file = path.join(dir, 'sw.js'), sw = fs.readFileSync(file, 'utf8');
const files = eval(sw.match(/FILES = (\[.*?\])/)[1]), h = crypto.createHash('sha256');
files.forEach(f => h.update(fs.readFileSync(path.join(dir, f === './' ? 'index.html' : f))));
fs.writeFileSync(file, sw.replace(/VERSION = '.*?'/, `VERSION = '${h.digest('hex').slice(0, 10)}'`));
