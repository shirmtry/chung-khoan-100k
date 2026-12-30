import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stateFromFiles, calculatePortfolio, validateState, defaultContribution, parseCSV, toCSV, roundMoney, money, percent, TRANSACTION_HEADERS, PRICE_HEADERS } from '../lib/portfolio.mjs';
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

test('ngân sách cộng theo ngày lịch kể cả ngày không mua, cuối tuần và khi mở lại', () => {
  const state = initial(); state.settings.budgetStartDate = '2026-12-30';
  const unchanged = structuredClone(state);
  for (const [date, days] of [['2026-12-29', 0], ['2026-12-30', 1], ['2026-12-31', 2], ['2027-01-03', 5]]) {
    const { totals } = calculatePortfolio(state, date);
    assert.equal(totals.dailyDays, days);
    assert.equal(totals.dailyCapital, days * 100000);
    assert.equal(totals.capital, 300000 + days * 100000);
    assert.equal(totals.cash, 26700 + days * 100000);
    assert.deepEqual(calculatePortfolio(state, date).totals, totals);
  }
  assert.deepEqual(state, unchanged);
  state.transactions = [];
  assert.equal(calculatePortfolio(state, '2026-12-31').totals.capital, 200000);
  state.settings.budgetStartDate = '2028-02-28';
  assert.equal(calculatePortfolio(state, '2028-03-01').totals.dailyDays, 3);
});

test('mua nhiều lần không cộng trùng ngân sách; vốn nộp thêm vẫn được giữ', () => {
  const state = initial(); state.settings.budgetStartDate = '2026-12-30';
  assert.equal(defaultContribution(state, '2026-12-30'), 0);
  assert.equal(defaultContribution(state, ''), 100000);
  assert.equal(defaultContribution(state, '2026-12-29'), 100000);
  for (const date of ['2026-12-30', '2026-12-30', '2026-12-31']) {
    state.transactions.push({ ngay: date, ma: 'HPG', so_luong: 1, tong_tien: 18300, von_nop: '' });
  }
  const valid = validateState(state);
  assert.deepEqual(valid.transactions.slice(-3).map(row => row.von_nop), [0, 0, 0]);
  assert.equal(calculatePortfolio(valid, '2026-12-31').totals.capital, 500000);
  valid.transactions.at(-1).von_nop = 25000;
  assert.equal(calculatePortfolio(valid, '2026-12-31').totals.capital, 525000);
  valid.settings.budgetStartDate = '2026-02-30';
  assert.throws(() => validateState(valid), /Ngày bắt đầu/);
  assert.throws(() => calculatePortfolio(state, '2026-02-30'), /Ngày tính/);
});

test('ghi nhận số lượng CMG khi chưa có tiền mua và giá, không tính thiếu thành số 0', () => {
  const state = initial(); state.settings.budgetStartDate = '2026-12-30';
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: '', von_nop: '' });
  state.prices.push({ ma: 'CMG', gia: '', cap_nhat: '' });
  const valid = validateState(state);
  assert.equal(valid.transactions.at(-1).tong_tien, null);
  assert.equal(valid.transactions.at(-1).von_nop, 0);
  assert.equal(valid.prices.at(-1).gia, null);
  const { totals, holdings } = calculatePortfolio(valid, '2026-12-30');
  assert.equal(totals.quantity, 16);
  assert.equal(totals.capital, 400000);
  assert.equal(totals.pendingCostCount, 1);
  assert.equal(totals.pendingPriceCount, 1);
  for (const key of ['cost', 'marketValue', 'netValue', 'netProfit', 'roi', 'cash']) assert.equal(totals[key], null);
  assert.equal(holdings.at(-1).quantity, 5);
  assert.equal(holdings[0].marketValue, 94650);
  assert.ok(holdings.every(item => item.weight === null));
  assert.equal(money(null), '—'); assert.equal(percent(null), '—'); assert.equal(roundMoney(null), null);
  const restored = stateFromFiles(toCSV(TRANSACTION_HEADERS, valid.transactions), toCSV(PRICE_HEADERS, valid.prices), valid.settings);
  assert.deepEqual(restored, valid);
});

test('bổ sung tiền mua và giá tính lại độc lập, giữ nguyên số lượng và ngân sách', () => {
  const state = initial(); state.settings.budgetStartDate = '2026-12-30';
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: null, von_nop: 0 });
  state.prices.push({ ma: 'CMG', gia: 20000, cap_nhat: '2026-12-30' });
  let result = calculatePortfolio(state, '2026-12-30');
  assert.equal(result.totals.marketValue, 369450);
  assert.equal(result.totals.netProfit, null);
  assert.equal(result.totals.pendingPriceCount, 0);
  state.transactions.at(-1).tong_tien = 100500;
  result = calculatePortfolio(state, '2026-12-30');
  assert.equal(result.totals.cost, 373800);
  assert.equal(result.totals.cash, 26200);
  assert.equal(result.totals.pendingCostCount, 0);
  assert.equal(roundMoney(result.totals.netProfit), -5089);
  state.prices.at(-1).gia = null;
  assert.equal(calculatePortfolio(state, '2026-12-30').totals.cash, 26200);
  assert.equal(calculatePortfolio(state, '2026-12-30').totals.marketValue, null);
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 1, tong_tien: null, von_nop: 0 });
  assert.equal(calculatePortfolio(state, '2026-12-30').holdings.at(-1).cost, null);
  state.transactions.at(-1).tong_tien = 0;
  assert.throws(() => validateState(state), /Tiền mua/);
  state.transactions.at(-1).tong_tien = null; state.prices.at(-1).gia = 0;
  assert.throws(() => validateState(state), /Giá CMG/);
});
