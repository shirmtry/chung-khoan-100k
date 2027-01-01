import http from 'node:http';
import { readFile, writeFile, rename, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { stateFromFiles, validateState, toCSV, TRANSACTION_HEADERS, PRICE_HEADERS } from './lib/portfolio.mjs';
import { fetchMarketPrices, applyMarketQuotes, marketSymbols } from './lib/market-prices.mjs';

const run = promisify(execFile);
const root = path.dirname(fileURLToPath(import.meta.url));
const dataPaths = ['data/giao-dich.csv', 'data/gia.csv', 'data/cai-dat.json'];
const host = '127.0.0.1';
const port = Number(process.env.PORT || 4173);
const origin = `http://${host}:${port}`;
let operation = Promise.resolve();
const serial = fn => { const next = operation.then(fn, fn); operation = next.catch(() => {}); return next; };

async function readState() {
  const files = await Promise.all(dataPaths.map(file => readFile(path.join(root, file), 'utf8')));
  const state = stateFromFiles(...files);
  const revision = createHash('sha256').update(files.join('\u0000')).digest('hex');
  return { ...state, revision };
}

async function git(args) {
  try {
    const result = await run('git', args, { cwd: root, windowsHide: true, timeout: 120000, maxBuffer: 1024 * 1024 });
    return result.stdout.trim();
  } catch (error) {
    throw new Error((error.stderr || error.stdout || error.message).trim());
  }
}

async function gitStatus() {
  try {
    const [changes, ahead] = await Promise.all([git(['status', '--porcelain', '--', ...dataPaths]), git(['rev-list', '--count', '@{upstream}..HEAD']).catch(() => '0')]);
    return { available: true, dirty: Boolean(changes) || Number(ahead) > 0 };
  } catch { return { available: false, dirty: false }; }
}

async function saveState(input) {
  const current = await readState();
  if (input.revision !== current.revision) {
    const error = new Error('File vừa được thay đổi ở nơi khác. Bấm Đọc lại rồi nhập lại thay đổi để tránh ghi đè.');
    error.status = 409; throw error;
  }
  const next = validateState(input);
  const backupDirectory = path.join(root, '.local', 'backups');
  await mkdir(backupDirectory, { recursive: true });
  await writeFile(path.join(backupDirectory, `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 8)}.json`), JSON.stringify(current, null, 2), 'utf8');
  const contents = [toCSV(TRANSACTION_HEADERS, next.transactions), toCSV(PRICE_HEADERS, next.prices), JSON.stringify(next.settings, null, 2) + '\n'];
  const pending = [];
  for (let i = 0; i < dataPaths.length; i++) {
    const target = path.join(root, dataPaths[i]);
    const temporary = path.join(root, '.local', `${randomUUID()}.tmp`);
    await writeFile(temporary, contents[i], 'utf8');
    pending.push({ target, temporary });
  }
  for (const file of pending) await rename(file.temporary, file.target);
  return { ...await readState(), git: await gitStatus(), mode: 'local' };
}

async function synchronize(input) {
  const state = await readState();
  if (input.revision !== state.revision) { const error = new Error('Dữ liệu đã đổi. Bấm Đọc lại trước khi đồng bộ.'); error.status = 409; throw error; }
  if (!(await gitStatus()).available) throw new Error('Thư mục này chưa được kết nối GitHub. Xem hướng dẫn trong README.md.');
  const staged = await git(['diff', '--cached', '--name-only']);
  if (staged.split('\n').filter(Boolean).some(file => !dataPaths.includes(file))) throw new Error('Có file khác đang được git add. Hãy hoàn tất công việc Git đó trước khi đồng bộ dữ liệu.');
  await git(['add', '--', ...dataPaths]);
  if (await git(['diff', '--cached', '--name-only'])) await git(['commit', '-m', `Cập nhật danh mục ${new Date().toISOString().slice(0, 10)}`, '--', ...dataPaths]);
  try { await git(['pull', '--rebase', 'origin', 'main']); }
  catch (error) {
    await git(['rebase', '--abort']).catch(() => {});
    throw new Error(`Chưa thể nhận thay đổi từ GitHub. Dữ liệu đã lưu và commit trên máy. ${error.message}`);
  }
  await git(['push', 'origin', 'main']);
  return { ...await readState(), git: await gitStatus(), mode: 'local', message: 'Đã đẩy dữ liệu lên GitHub. Bản web sẽ cập nhật sau khi triển khai xong.' };
}

async function refreshPrices(input) {
  const state = await readState();
  if (input.revision !== state.revision) { const error = new Error('Dữ liệu đã đổi. Bấm Đọc lại trước khi lấy giá.'); error.status = 409; throw error; }
  const symbols = marketSymbols(state);
  const { quotes, errors } = await fetchMarketPrices(symbols);
  if (symbols.length && !quotes.length) throw new Error('Chưa lấy được giá thị trường. Giá đang lưu được giữ nguyên.');
  const next = applyMarketQuotes(state, quotes);
  return { ...await saveState(next), quoteErrors: errors };
}

async function readJSON(request) {
  if (!(request.headers['content-type'] || '').startsWith('application/json')) { const e = new Error('Chỉ chấp nhận JSON.'); e.status = 415; throw e; }
  let bytes = 0; const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 2 * 1024 * 1024) { const e = new Error('Dữ liệu vượt quá 2 MB.'); e.status = 413; throw e; }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const e = new Error('JSON không hợp lệ.'); e.status = 400; throw e; }
}

const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer(async (request, response) => {
  const send = (status, body) => { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(JSON.stringify(body)); };
  try {
    if (request.headers.host !== `${host}:${port}`) return send(403, { error: 'Địa chỉ truy cập không hợp lệ. Hãy dùng 127.0.0.1.' });
    const url = new URL(request.url, origin);
    if (url.pathname.startsWith('/api/')) {
      if (request.method === 'GET' && url.pathname === '/api/state') return send(200, { ...await serial(readState), git: await gitStatus(), mode: 'local' });
      if (request.method === 'POST') {
        if (request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site') return send(403, { error: 'Chỉ dashboard trên máy được phép lưu dữ liệu.' });
        if (!['/api/state', '/api/sync', '/api/prices'].includes(url.pathname)) return send(404, { error: 'Không tìm thấy API.' });
        const input = await readJSON(request);
        const result = await serial(() => url.pathname === '/api/sync' ? synchronize(input) : url.pathname === '/api/prices' ? refreshPrices(input) : saveState(input));
        return send(200, result);
      }
      return send(405, { error: 'Phương thức không được hỗ trợ.' });
    }
    if (!['GET', 'HEAD'].includes(request.method)) return send(405, { error: 'Phương thức không được hỗ trợ.' });
    const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '') || 'index.html';
    if (!/^(index\.html|styles\.css|app\.js|assets\/[a-zA-Z0-9_.-]+|lib\/[a-zA-Z0-9_.-]+|data\/(giao-dich\.csv|gia\.csv|cai-dat\.json|mbb-2027-01-01\.json|gia-von-uoc-tinh-2027-01-01\.json))$/.test(relative)) return send(404, { error: 'Không tìm thấy file.' });
    const file = path.join(root, relative);
    if (!(await stat(file)).isFile()) return send(404, { error: 'Không tìm thấy file.' });
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) { send(error.status || (error.code === 'ENOENT' ? 404 : 400), { error: error.message }); }
});

server.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.log(`Dashboard đã chạy tại ${origin}`);
    if (process.argv.includes('--open')) openBrowser();
    process.exit(0);
  }
  console.error(error.message); process.exit(1);
});
function openBrowser() {
  if (process.platform === 'win32') spawn('explorer.exe', [origin], { detached: true, windowsHide: true, stdio: 'ignore' }).unref();
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [origin], { detached: true, stdio: 'ignore' }).unref();
}
server.listen(port, host, () => {
  console.log(`\n  góp. — Dashboard chứng khoán\n  ${origin}\n  Dữ liệu: ${path.join(root, 'data')}\n  Ctrl+C để dừng.\n`);
  if (process.argv.includes('--open')) openBrowser();
});
