#!/usr/bin/env node
// OpenClaw patch: إرسال Markdown خام بدل HTML في Telegram rich messages
// يشتغل على أي جهاز — يكتشف مسار OpenClaw تلقائياً
// التشغيل: node scripts/telegram-rich-markdown.patch.js [/path/to/openclaw]

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// اسم ملف send-*.js يتغيّر مع كل تحديث (hash)، فنحدده بمحتواه لا باسمه
const MARKER = 'function buildTelegramRichMarkdown(';
function findSendFile(dir) {
  const dist = path.join(dir, 'dist');
  if (!fs.existsSync(dist)) return null;
  const name = fs.readdirSync(dist).find((n) => /^send-.*\.js$/.test(n) &&
    fs.readFileSync(path.join(dist, n), 'utf8').includes(MARKER));
  return name ? path.join(dist, name) : null;
}

// اكتشاف مسار OpenClaw (أو تمريره يدوياً: node patch.js /path/to/openclaw)
const manualDir = process.argv[2] && path.resolve(process.argv[2]);
const candidates = manualDir ? [manualDir] : [
  path.join(process.env.HOME, '.npm-global/lib/node_modules/openclaw'),
  path.join(process.env.HOME, '.local/lib/node_modules/openclaw'),
  '/usr/local/lib/node_modules/openclaw',
  '/usr/lib/node_modules/openclaw',
];

if (!manualDir) {
  // محاولة عبر npm
  try {
    const npmGlobal = execSync('npm root -g 2>/dev/null', { encoding: 'utf8' }).trim();
    if (npmGlobal) candidates.unshift(path.join(npmGlobal, 'openclaw'));
  } catch {}

  // محاولة عبر which openclaw
  try {
    const ocPath = execSync('which openclaw 2>/dev/null', { encoding: 'utf8' }).trim();
    if (ocPath) {
      const resolved = fs.realpathSync(ocPath);
      const dir = path.dirname(path.dirname(resolved));
      if (fs.existsSync(path.join(dir, 'dist'))) candidates.unshift(dir);
    }
  } catch {}
}

let TARGET = null;
for (const dir of candidates) {
  TARGET = findSendFile(dir);
  if (TARGET) break;
}

if (!TARGET && !manualDir) {
  // ابحث عن أي ملف send-*.js فيه buildTelegramRichMarkdown
  console.log('🔍 Searching for send file...');
  try {
    const result = execSync('find / -maxdepth 8 -name "send-*.js" -path "*/openclaw/dist/*" 2>/dev/null | head -20', { encoding: 'utf8' }).trim();
    if (result) {
      TARGET = result.split('\n').find((f) => fs.existsSync(f) && fs.readFileSync(f, 'utf8').includes(MARKER)) || null;
    }
  } catch {}
}

if (!TARGET) {
  console.error('❌ Could not find dist/send-*.js containing buildTelegramRichMarkdown.');
  console.error('   Pass the OpenClaw path manually: node patch.js /path/to/openclaw');
  process.exit(1);
}

const OPENCLAW_DIR = path.dirname(path.dirname(TARGET));

console.log('📌 OpenClaw Telegram Rich Markdown Patch');
console.log('   OpenClaw:', OPENCLAW_DIR);
console.log('   Target:', TARGET);

let code = fs.readFileSync(TARGET, 'utf8');
let changes = 0;

// Patch 1: buildTelegramRichMarkdown
const OLD1 = `function buildTelegramRichMarkdown(markdown, options) {
\treturn buildTelegramRichHtml(markdownToTelegramRichHtml(markdown, options), options);
}`;
const NEW1 = `function buildTelegramRichMarkdown(markdown, options) {
\treturn options?.skipEntityDetection === true ? {
\t\tmarkdown: markdown,
\t\tskip_entity_detection: true
\t} : { markdown: markdown };
}`;

if (code.includes(NEW1)) {
  console.log('✅ Patch 1: already applied');
} else if (code.includes(OLD1)) {
  code = code.replace(OLD1, NEW1);
  changes++;
  console.log('✅ Patch 1: applied');
} else {
  console.log('⚠️ Patch 1: target not found (OpenClaw code may have changed)');
}

// Patch 2: splitTelegramRichMessageTextChunks
const OLD2 = `function splitTelegramRichMessageTextChunks(params) {
\tconst renderMarkdownChunk = (chunk) => prepareTelegramRichHtml(markdownToTelegramRichHtml(chunk, {
\t\ttableMode: params.tableMode,
\t\tskipEntityDetection: params.skipEntityDetection
\t}));
\treturn (params.textMode === "html" ? splitPreparedTelegramRichHtml({
\t\thtml: prepareTelegramRichHtml(params.text),
\t\tsourceFallback: params.text,
\t\ttextLimit: params.textLimit
\t}) : splitTelegramRichMarkdownChunks(params.text, params.textLimit, params.chunkMode).flatMap((chunk) => splitPreparedTelegramRichHtml({
\t\thtml: renderMarkdownChunk(chunk),
\t\tsourceFallback: chunk,
\t\ttextLimit: params.textLimit
\t}))).map((chunk) => ({
\t\ttext: chunk,
\t\ttextMode: "html",
\t\tplainText: telegramHtmlToPlainTextFallback(chunk)
\t}));
}`;
const NEW2 = `function splitTelegramRichMessageTextChunks(params) {
\tif (params.textMode !== "html") {
\t\treturn splitTelegramRichMarkdownChunks(params.text, params.textLimit, params.chunkMode).map((chunk) => ({
\t\t\ttext: chunk,
\t\t\ttextMode: "markdown",
\t\t\tplainText: chunk
\t\t}));
\t}
\treturn splitPreparedTelegramRichHtml({
\t\thtml: prepareTelegramRichHtml(params.text),
\t\tsourceFallback: params.text,
\t\ttextLimit: params.textLimit
\t}).map((chunk) => ({
\t\ttext: chunk,
\t\ttextMode: "html",
\t\tplainText: telegramHtmlToPlainTextFallback(chunk)
\t}));
}`;

if (code.includes(NEW2)) {
  console.log('✅ Patch 2: already applied');
} else if (code.includes(OLD2)) {
  code = code.replace(OLD2, NEW2);
  changes++;
  console.log('✅ Patch 2: applied');
} else {
  console.log('⚠️ Patch 2: target not found (OpenClaw code may have changed)');
}

if (changes > 0) {
  // backup
  fs.writeFileSync(TARGET + '.bak', fs.readFileSync(TARGET), 'utf8');
  fs.writeFileSync(TARGET, code, 'utf8');
  console.log(`\n🎉 Done! ${changes} patch(es) applied. Restart OpenClaw gateway.`);
} else {
  console.log('\n👌 No changes needed.');
}