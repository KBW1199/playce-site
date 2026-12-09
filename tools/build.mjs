// PLAYCE 빌드: 폴더에서 index.html을 바로 열어도(file://) 돌아가게 만든다.
//  1) js/data.js + js/app.js를 index.html 안의 <script type="module">로 넣는다
//     (브라우저는 file://에서 외부 모듈 파일을 막지만, 페이지 안에 쓴 모듈은 막지 않는다)
//  2) assets/models/*.json을 일반 스크립트 assets/models/models.js 하나로 묶는다
//     (file://에서는 fetch가 막히고, 일반 <script src>는 막히지 않는다)
// 쓰는 법: site 폴더에서  node tools/build.mjs
// 고칠 때는 js/app.js, js/data.js를 고치고 다시 빌드한다. index.html 안의 표시 사이는 손으로 고치지 않는다.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = p => fs.readFileSync(path.join(root, p), 'utf8');

// 1) 앱 코드
const data = rd('js/data.js').replace(/^export (const|function|let) /gm, '$1 ');
let app = rd('js/app.js');
const imp = /^import \{[^}]*\} from '\.\/data\.js';\r?\n/m;
if (!imp.test(app)) throw new Error('app.js: data.js import line not found');
app = app.replace(imp, '');
// three 쪽 import 줄은 모듈 맨 앞에 두어야 한다
const head = [], body = [];
for (const line of app.split('\n')) (/^import .* from '[^.][^']*';\r?$/.test(line) ? head : body).push(line);
const code = `${head.join('\n')}\n/* ---- js/data.js ---- */\n${data}\n/* ---- js/app.js ---- */\n${body.join('\n')}`;
if (/<\/script/i.test(code)) throw new Error('code contains </script');
if (/^\s*export /m.test(code)) throw new Error('export left in code');

const START = '<!-- app:start (tools/build.mjs가 js/data.js + js/app.js로 채움) -->', END = '<!-- app:end -->';
let html = rd('index.html');
const tag = '<script type="module" src="js/app.js"></script>';
if (html.includes(START)) {
  const a = html.indexOf(START), b = html.indexOf(END);
  if (b < a) throw new Error('markers out of order');
  html = html.slice(0, a) + START + '\n<script type="module">\n' + code + '\n</script>\n' + html.slice(b);
} else if (html.includes(tag)) {
  // replace()는 바꿀 글의 $$·$& 같은 특수 패턴을 바꿔 버리므로 split/join으로 넣는다
  html = html.split(tag).join(START + '\n<script type="module">\n' + code + '\n</script>\n' + END);
} else throw new Error('index.html: no app script tag or markers');
fs.writeFileSync(path.join(root, 'index.html'), html);

// 2) 모델 묶음
const dir = path.join(root, 'assets/models');
const ids = fs.readdirSync(dir).filter(f => /^(m\d\d|key)\.json$/.test(f)).sort().map(f => f.slice(0, -5));
let pack = '/* PLAYCE 모델 묶음 (tools/build.mjs가 assets/models/*.json으로 만듦). file://에서 열 때 쓴다. */\nwindow.PLAYCE_MODELS = {\n';
pack += ids.map(id => { const t = fs.readFileSync(path.join(dir, id + '.json'), 'utf8'); JSON.parse(t); return JSON.stringify(id) + ':' + t.trim(); }).join(',\n');
pack += '\n};\n';
fs.writeFileSync(path.join(dir, 'models.js'), pack);

console.log(`index.html: app ${(code.length / 1024).toFixed(0)} KB inline; models.js: ${ids.length} models, ${(pack.length / 1048576).toFixed(1)} MB`);
