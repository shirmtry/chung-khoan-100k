import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stateFromFiles, calculatePortfolio, validateState, parseCSV, toCSV, roundMoney, TRANSACTION_HEADERS } from '../lib/portfolio.mjs';
import { fixtureFiles as files } from './fixtures.mjs';

const initial = () => stateFromFiles(...files);

test('file danh mục thực tế có cấu trúc và giá hợp lệ', async () => {
  const liveFiles = await Promise.all(['giao-dich.csv', 'gia.csv', 'cai-dat.json'].map(name => readFile(new URL(`../data/${name}`, import.meta.url), 'utf8')));
  assert.doesNotThrow(() => stateFromFiles(...liveFiles));
});

test('khớp từng dòng và tổng trong bảng người dùng cung cấp', () => {
  const { totals, holdings } = calculatePortfolio(initial());
  assert.equal(totals.quantity, 11);
  assert.equal(totals.cost, 273300);
  assert.equal(totals.marketValue, 269450);
  assert.equal(roundMoney(totals.netValue), 268911);
  assert.equal(roundMoney(totals.netProfit), -4389);
  assert.equal((totals.roi * 100).toFixed(2), '-1.61');
  assert.equal(totals.capital, 300000);
  assert.equal(totals.cash, 26700);
  assert.deepEqual(holdings.map(item => [item.symbol, roundMoney(item.netValue), roundMoney(item.netProfit), (item.weight * 100).toFixed(1)]), [
    ['LPB', 94461, -2139, '35.1'], ['HPG', 91068, -433, '33.9'], ['CTG', 83383, -1817, '31.0']
  ]);
  assert.equal(roundMoney(-432.5), -433);
  assert.notEqual(holdings.reduce((sum, item) => sum + roundMoney(item.netValue), 0), roundMoney(totals.netValue));
});

test('thêm một dòng tự cộng dồn mã cũ và vốn ngày mới; ngày trùng mặc định vốn nộp bằng 0', () => {
  const state = initial();
  state.transactions.push({ ngay: '2026-12-29', ma: 'hpg', so_luong: '5', tong_tien: '91500', von_nop: '', ghi_chu: 'Mua tiếp' });
  state.transactions.push({ ngay: '2026-12-29', ma: 'HPG', so_luong: 1, tong_tien: 18300, von_nop: '' });
  const valid = validateState(state);
  assert.equal(valid.transactions.at(-2).von_nop, 100000);
  assert.equal(valid.transactions.at(-1).von_nop, 0);
  const result = calculatePortfolio(valid);
  assert.equal(result.holdings.find(item => item.symbol === 'HPG').quantity, 11);
  assert.equal(result.totals.capital, 400000);
  assert.equal(result.totals.purchaseCount, 5);
  assert.equal(result.totals.datedDays, 1);
});

test('CSV xử lý BOM, ghi chú có dấu phẩy, ngoặc kép, xuống dòng và dấu chấm phẩy Excel', () => {
  const state = initial();
  state.transactions[0].ghi_chu = 'Góp, "đều" mỗi ngày\nGhi chú mới';
  const source = '\uFEFF' + toCSV(TRANSACTION_HEADERS, state.transactions);
  const restored = stateFromFiles(source, files[1], files[2]);
  assert.deepEqual(restored.transactions, state.transactions);
  assert.equal(parseCSV('ma;gia\r\nHPG;18250\r\n').records[0].ma, 'HPG');
  assert.throws(() => parseCSV('ma,gia\n"HPG,18250'), /ngoặc kép/);
  assert.throws(() => parseCSV('ma,ma\nHPG,18250'), /trùng/);
});

test('CSV xuất Excel giữ số âm là số và vô hiệu công thức trong ghi chú', () => {
  const source = toCSV(['note', 'value'], [{ note: '=1+1', value: -433 }], true);
  assert.equal(parseCSV(source).records[0].note, "'=1+1");
  assert.equal(parseCSV(source).records[0].value, '-433');
});

test('báo lỗi rõ khi thiếu giá, nhập số lẻ cổ phiếu, ngày sai hoặc tỷ lệ bán sai', () => {
  const state = initial();
  state.transactions.push({ ngay: '2026-12-29', ma: 'FPT', so_luong: 1, tong_tien: 100000, von_nop: 100000 });
  assert.throws(() => validateState(state), /Chưa có giá cho mã FPT/);
  state.transactions.pop(); state.transactions[0].so_luong = 1.5;
  assert.throws(() => validateState(state), /số nguyên/);
  state.transactions[0].so_luong = 3; state.transactions[0].ngay = '2026-02-30';
  assert.throws(() => validateState(state), /tồn tại trên lịch/);
  state.transactions[0].ngay = ''; state.settings.sellDeductionRate = 2;
  assert.throws(() => validateState(state), /0–100%/);
});

test('danh mục trống không tạo NaN và sửa giá tính lại mọi chỉ số', () => {
  const state = initial(); state.prices[0].gia = 40000;
  assert.equal(calculatePortfolio(state).holdings[0].marketValue, 120000);
  state.transactions = [];
  const { totals, holdings } = calculatePortfolio(state);
  assert.equal(holdings.length, 0);
  assert.equal(totals.roi, 0); assert.equal(totals.netValue, 0);
  assert.ok(Object.values(totals).every(Number.isFinite));
});
