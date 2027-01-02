import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { fixtureFiles } from './fixtures.mjs';

const run = promisify(execFile);
const project = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let fixture, origin, child;
const api = async (route, body, headers = {}) => {
  const response = await fetch(`${origin}${route}`, body === undefined ? {} : { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const git = args => run('git', args, { cwd: fixture, windowsHide: true });

before(async () => {
  await mkdir(path.join(project, '.local'), { recursive: true });
  fixture = await mkdtemp(path.join(project, '.local', 'integration-'));
  for (const name of ['server.mjs', 'lib', 'index.html', 'styles.css', 'app.js', 'assets', '.gitignore']) await cp(path.join(project, name), path.join(fixture, name), { recursive: true });
  await mkdir(path.join(fixture, 'data'));
  for (const [index, name] of ['giao-dich.csv', 'gia.csv', 'cai-dat.json'].entries()) await writeFile(path.join(fixture, 'data', name), fixtureFiles[index], 'utf8');
  const listener = net.createServer();
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
  origin = `http://127.0.0.1:${port}`;
  child = spawn(process.execPath, ['server.mjs'], { cwd: fixture, env: { ...process.env, PORT: String(port) }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server không khởi động')), 10000);
    child.stdout.on('data', data => { if (data.toString().includes(origin)) { clearTimeout(timeout); resolve(); } });
    child.once('error', reject); child.once('exit', code => { clearTimeout(timeout); reject(new Error(`Server dừng ${code}`)); });
  });
});
after(() => { child?.kill(); });

test('phục vụ dashboard và CSV, chặn đường dẫn riêng và nguồn web lạ', async () => {
  assert.equal((await fetch(origin)).status, 200);
  assert.equal((await fetch(`${origin}/data/giao-dich.csv`)).status, 200);
  assert.equal((await fetch(`${origin}/lib/market-prices.mjs`)).status, 200);
  assert.equal((await fetch(`${origin}/.git/config`)).status, 404);
  const state = (await api('/api/state')).body;
  assert.equal(state.transactions.length, 3);
  assert.equal((await api('/api/state', state, { Origin: 'https://example.com' })).status, 403);
  assert.equal((await api('/api/prices', state, { Origin: 'https://example.com' })).status, 403);
  assert.equal((await api('/api/prices', { revision: 'stale' })).status, 409);
  assert.equal((await api('/api/state', state, { 'Content-Type': 'text/plain' })).status, 415);
});

test('lưu CSV và bản sao; từ chối revision cũ và dữ liệu sai', async () => {
  const state = (await api('/api/state')).body;
  const updated = structuredClone(state); updated.prices[0].gia = 32000;
  const saved = await api('/api/state', updated);
  assert.equal(saved.status, 200);
  assert.notEqual(saved.body.revision, state.revision);
  assert.match(await readFile(path.join(fixture, 'data/gia.csv'), 'utf8'), /LPB,32000/);
  assert.ok((await readdir(path.join(fixture, '.local/backups'))).length >= 1);
  assert.equal((await api('/api/state', state)).status, 409);
  saved.body.transactions[0].so_luong = -1;
  assert.equal((await api('/api/state', saved.body)).status, 400);
});

test('hai lần lưu đồng thời cùng revision chỉ nhận một lần', async () => {
  const state = (await api('/api/state')).body;
  const left = structuredClone(state), right = structuredClone(state);
  left.prices[0].gia = 33000; right.prices[0].gia = 34000;
  const result = await Promise.all([api('/api/state', left), api('/api/state', right)]);
  assert.deepEqual(result.map(item => item.status).sort(), [200, 409]);
});

test('lưu giao dịch chờ bổ sung giá và tiền mua, đọc lại rồi sửa đủ dữ liệu', async () => {
  const state = (await api('/api/state')).body;
  state.settings.budgetStartDate = '2026-12-30';
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: '', von_nop: '', ghi_chu: 'Chờ bổ sung' });
  state.prices.push({ ma: 'CMG', gia: '', cap_nhat: '' });
  const saved = await api('/api/state', state);
  assert.equal(saved.status, 200, saved.body.error);
  assert.equal(saved.body.transactions.at(-1).tong_tien, null);
  assert.equal(saved.body.transactions.at(-1).von_nop, 0);
  assert.match(await readFile(path.join(fixture, 'data/giao-dich.csv'), 'utf8'), /2026-12-30,CMG,5,,0,/);
  const reloaded = (await api('/api/state')).body;
  assert.equal(reloaded.prices.at(-1).gia, null);
  reloaded.prices.at(-1).gia = 20000; reloaded.prices.at(-1).cap_nhat = '2026-12-30';
  reloaded.transactions.at(-1).tong_tien = 100500;
  const completed = await api('/api/state', reloaded);
  assert.equal(completed.status, 200, completed.body.error);
  assert.equal(completed.body.transactions.at(-1).tong_tien, 100500);
  assert.equal(completed.body.transactions.at(-1).so_luong, 5);
  assert.equal(completed.body.transactions.at(-1).von_nop, 0);
  assert.equal(completed.body.settings.budgetStartDate, '2026-12-30');
});

test('lưu và đọc lại cờ vốn ước tính; cho thay bằng tổng tiền thực trả', async () => {
  const state = (await api('/api/state')).body;
  const quantity = state.transactions[0].so_luong;
  state.transactions[0].uoc_tinh = true;
  const saved = await api('/api/state', state);
  assert.equal(saved.status, 200);
  assert.equal(saved.body.transactions[0].uoc_tinh, true);
  const reloaded = (await api('/api/state')).body;
  assert.equal(reloaded.transactions[0].uoc_tinh, true);
  assert.equal(reloaded.transactions[0].so_luong, quantity);
  assert.match(await readFile(path.join(fixture, 'data/giao-dich.csv'), 'utf8'), /ghi_chu,uoc_tinh/);
  reloaded.transactions[0].uoc_tinh = false;
  const actual = await api('/api/state', reloaded);
  assert.equal(actual.status, 200);
  assert.equal(actual.body.transactions[0].uoc_tinh, undefined);
});

test('lưu rồi đọc lại dự định mua thêm vẫn giữ ngày và bảng giá tham khảo, không thêm giao dịch', async () => {
  const state = (await api('/api/state')).body;
  const transactions = structuredClone(state.transactions);
  state.settings.buyingPreview = { symbol: 'HPG', budget: 100000, feePercent: 0.08,
    requestedDate: '2027-01-02', sessionDate: '2027-01-04',
    offer: { levels: [{ price: 18300, volume: 20 }], fetchedAt: '2026-12-31T03:00:00Z' } };
  const saved = await api('/api/state', state);
  assert.equal(saved.status, 200, saved.body.error);
  const reloaded = (await api('/api/state')).body;
  assert.deepEqual(reloaded.settings.buyingPreview, state.settings.buyingPreview);
  assert.deepEqual(reloaded.transactions, transactions);
  const settings = JSON.parse(await readFile(path.join(fixture, 'data/cai-dat.json'), 'utf8'));
  assert.deepEqual(settings.buyingPreview, state.settings.buyingPreview);
});

test('đồng bộ Git commit đúng dữ liệu và push được tới remote', async () => {
  const remote = path.join(fixture, '.local', 'remote.git');
  await run('git', ['init', '--bare', remote], { windowsHide: true });
  await git(['init', '-b', 'main']);
  await git(['config', 'user.name', 'Dashboard Test']);
  await git(['config', 'user.email', 'test@example.invalid']);
  await git(['add', '.']); await git(['commit', '-m', 'Fixture']);
  await git(['remote', 'add', 'origin', remote]); await git(['push', '-u', 'origin', 'main']);
  const state = (await api('/api/state')).body;
  state.transactions.push({ ngay: '2026-12-29', ma: 'HPG', so_luong: 1, tong_tien: 18300, von_nop: 100000, ghi_chu: 'Kiểm tra đồng bộ' });
  const saved = await api('/api/state', state);
  assert.equal(saved.status, 200);
  const result = await api('/api/sync', { revision: saved.body.revision });
  assert.equal(result.status, 200, result.body.error);
  assert.equal(result.body.git.dirty, false);
  const { stdout } = await run('git', ['--git-dir', remote, 'show', 'main:data/giao-dich.csv'], { windowsHide: true });
  assert.match(stdout, /Kiểm tra đồng bộ/);
});
