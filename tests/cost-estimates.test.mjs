import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFromFiles, calculatePortfolio, validateState, toCSV, TRANSACTION_HEADERS, PRICE_HEADERS, roundMoney } from '../lib/portfolio.mjs';
import { applyMarketQuotes } from '../lib/market-prices.mjs';
import { fixtureFiles } from './fixtures.mjs';

function estimatedState() {
  const state = stateFromFiles(...fixtureFiles);
  state.settings.budgetStartDate = '2026-12-30';
  for (const [symbol, price] of [['LPB', 31350], ['HPG', 18200], ['CTG', 27750]]) state.prices.find(row => row.ma === symbol).gia = price;
  state.prices.push({ ma: 'CMG', gia: 16550 }, { ma: 'MBB', gia: 17000 });
  state.transactions.push(
    { ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: 86069, von_nop: 0, ghi_chu: 'Ước tính theo giá đóng cửa và phí giả định', uoc_tinh: true },
    { ngay: '', ma: 'MBB', so_luong: 5, tong_tien: 85068, von_nop: 0, ghi_chu: 'Ước tính theo phiên tham khảo; chưa biết ngày mua', uoc_tinh: true }
  );
  return validateState(state);
}

test('vốn ước tính tính đủ tổng, lãi/lỗ và tiền dư; giữ nguyên số cổ và số liệu đã cung cấp', () => {
  const state = estimatedState();
  const original = structuredClone(state);
  const { holdings, totals } = calculatePortfolio(state, '2027-01-01');
  assert.equal(totals.quantity, 21);
  assert.equal(totals.cost, 444437);
  assert.equal(totals.marketValue, 436050);
  assert.equal(roundMoney(totals.netValue), 435178);
  assert.equal(roundMoney(totals.netProfit), -9259);
  assert.equal((totals.roi * 100).toFixed(2), '-2.08');
  assert.equal(totals.cash, 155563);
  assert.equal(totals.pendingCostCount, 0);
  assert.equal(totals.estimatedCostCount, 2);
  assert.deepEqual(holdings.filter(item => item.estimatedCostCount).map(item => item.symbol), ['CMG', 'MBB']);
  assert.deepEqual(holdings.slice(0, 3).map(item => item.cost), [96600, 91500, 85200]);
  assert.deepEqual(state, original);
});

test('CSV và lần cập nhật giá tiếp theo giữ nguồn vốn ước tính, không định giá lại tiền mua', () => {
  const state = estimatedState();
  const restored = stateFromFiles(toCSV(TRANSACTION_HEADERS, state.transactions), toCSV(PRICE_HEADERS, state.prices), state.settings);
  assert.deepEqual(restored, state);
  const next = applyMarketQuotes(restored, [{ ma: 'MBB', gia: 20000, cap_nhat: '2027-01-04', nguon: 'VNDIRECT', lay_luc: '2027-01-04T08:00:00Z' }]);
  assert.equal(next.transactions.at(-1).tong_tien, 85068);
  assert.equal(next.transactions.at(-1).uoc_tinh, true);
  assert.equal(next.transactions.at(-1).ngay, '');
  assert.equal(calculatePortfolio(next).totals.cost, 444437);
  assert.equal(calculatePortfolio(next).holdings.at(-1).marketValue, 100000);
});

test('thay bằng tiền thực trả bỏ cờ ước tính; một mã có nhiều lần mua vẫn cộng đúng', () => {
  const state = estimatedState();
  state.transactions.push({ ngay: '2027-01-04', ma: 'CMG', so_luong: 1, tong_tien: 17000, von_nop: 0 });
  const held = calculatePortfolio(state).holdings.find(item => item.symbol === 'CMG');
  assert.equal(held.quantity, 6);
  assert.equal(held.cost, 103069);
  assert.equal(held.estimatedCostCount, 1);
  for (const row of state.transactions) if (row.uoc_tinh) row.uoc_tinh = false;
  state.transactions.find(row => row.ma === 'MBB').tong_tien = 85819;
  const valid = validateState(state);
  assert.equal(valid.transactions.find(row => row.ma === 'MBB').uoc_tinh, undefined);
  assert.equal(calculatePortfolio(valid).totals.estimatedCostCount, 0);
});

test('không cho đánh dấu vốn ước tính khi chưa có số tiền hoặc cờ không hợp lệ', () => {
  const state = estimatedState();
  state.transactions.at(-1).tong_tien = null;
  assert.throws(() => validateState(state), /vốn ước tính/);
  state.transactions.at(-1).tong_tien = 85068;
  state.transactions.at(-1).uoc_tinh = 'yes';
  assert.throws(() => validateState(state), /uoc_tinh/);
  state.transactions.at(-1).uoc_tinh = 'true';
  assert.equal(validateState(state).transactions.at(-1).uoc_tinh, true);
});
