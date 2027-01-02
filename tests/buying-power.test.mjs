import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePortfolio, stateFromFiles, today, validateState } from '../lib/portfolio.mjs';
import { estimateOddLot, spendingPlan, nextSession, isMarketHoliday } from '../lib/buying-power.mjs';
import { marketSymbols, applyMarketQuotes } from '../lib/market-prices.mjs';
import { fixtureFiles } from './fixtures.mjs';

function fixture() {
  const state = stateFromFiles(...fixtureFiles);
  state.settings.budgetStartDate = '2026-12-30';
  state.settings.purchasePlan = { symbol: 'HDG', date: '2026-12-31', budget: 200000, feePercent: 0.08,
    offer: { levels: [{ price: 15450, volume: 65 }], fetchedAt: '2026-12-31T02:37:31.258Z' } };
  state.prices.push({ ma: 'CMG', gia: 17200 }, { ma: 'HDG', gia: 15250 });
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: null, von_nop: 0 });
  return validateState(state);
}

test('100.000đ tính thử MBB mua 5 CP theo giá bán lô lẻ, không thay kế hoạch HDG hay sổ mua', () => {
  const state = fixture();
  const portfolio = calculatePortfolio(state, '2027-01-01');
  const savedPlan = spendingPlan(state, '2027-01-01');
  state.prices.push({ ma: 'MBB', gia: 17000, cap_nhat: '2026-12-31' });
  state.settings.buyingPreview = { symbol: 'MBB', budget: 100000, feePercent: 0.08,
    offer: { levels: [{ price: 17150, volume: 105 }, { price: 17200, volume: 810 }, { price: 17250, volume: 483 }], fetchedAt: '2027-01-01T02:55:19.102Z' } };
  const valid = validateState(state);
  const preview = valid.settings.buyingPreview;
  assert.deepEqual(estimateOddLot(preview.budget, preview.offer.levels, preview.feePercent), {
    quantity: 5, fills: [{ price: 17150, quantity: 5 }], subtotal: 85750, fee: 69, total: 85819, remainder: 14181
  });
  assert.deepEqual(calculatePortfolio(valid, '2027-01-01'), portfolio);
  assert.deepEqual(spendingPlan(valid, '2027-01-01'), savedPlan);
  assert.ok(marketSymbols(valid).includes('MBB'));
  delete valid.settings.purchasePlan;
  assert.equal(validateState(valid).settings.buyingPreview.symbol, 'MBB');
  for (const invalid of [{ symbol: 'FAKE' }, { budget: 1.5 }, { feePercent: -1 }, { offer: { levels: [], fetchedAt: preview.offer.fetchedAt } }]) {
    const broken = structuredClone(valid);
    Object.assign(broken.settings.buyingPreview, invalid);
    assert.throws(() => validateState(broken));
  }
});

test('lưu ngày dự định mua thêm qua cập nhật giá, giữ nguyên sổ và ngân sách khi chưa khớp', () => {
  const state = fixture();
  state.prices.push({ ma: 'MBB', gia: 17000, cap_nhat: '2026-12-31' });
  const before = calculatePortfolio(state, '2027-01-02');
  const funds = spendingPlan(state, '2027-01-02');
  state.settings.buyingPreview = { symbol: 'MBB', budget: 100000, feePercent: 0.08,
    requestedDate: '2027-01-02', sessionDate: nextSession('2027-01-02').date,
    offer: { levels: [{ price: 17150, volume: 105 }], fetchedAt: '2027-01-01T02:55:19.102Z' } };
  const saved = validateState(state);
  assert.equal(saved.settings.buyingPreview.requestedDate, '2027-01-02');
  assert.equal(saved.settings.buyingPreview.sessionDate, '2027-01-04');
  assert.deepEqual(calculatePortfolio(saved, '2027-01-02'), before);
  assert.deepEqual(spendingPlan(saved, '2027-01-02'), funds);
  const refreshed = applyMarketQuotes(saved, [{ ma: 'MBB', gia: 18000, cap_nhat: '2027-01-04', nguon: 'VNDIRECT', lay_luc: '2027-01-04T08:00:00Z' }]);
  assert.deepEqual(refreshed.settings.buyingPreview, saved.settings.buyingPreview);
  assert.deepEqual(refreshed.transactions, saved.transactions);
  assert.deepEqual(refreshed.settings.purchasePlan, saved.settings.purchasePlan);
  for (const dates of [
    { requestedDate: '2027-02-30' }, { sessionDate: '2027-01-01' },
    { requestedDate: undefined }, { sessionDate: undefined }
  ]) {
    const broken = structuredClone(saved);
    Object.assign(broken.settings.buyingPreview, dates);
    assert.throws(() => validateState(broken), /dự định/);
  }
});

test('200.000đ tính theo giá bán lô lẻ, cộng phí mua và không vượt ngân sách', () => {
  const book = [{ price: 15450, volume: 65 }];
  assert.deepEqual(estimateOddLot(200000, book, 0.08), {
    quantity: 12, fills: [{ price: 15450, quantity: 12 }], subtotal: 185400, fee: 148, total: 185548, remainder: 14452
  });
  assert.equal(estimateOddLot(185548, book, 0.08).quantity, 12);
  assert.equal(estimateOddLot(185547, book, 0.08).quantity, 11);
  assert.equal(estimateOddLot(200000, [{ price: 15300, volume: 99 }], 0.08).quantity, 13);
  assert.equal(estimateOddLot(200000, [{ price: 15350, volume: 99 }], 0.3).quantity, 12);
  assert.equal(estimateOddLot(200000, book, 0).remainder, 14600);
  assert.equal(estimateOddLot(200000, [{ price: 15200, volume: 49 }], 0.08).remainder, 2242);
  assert.equal(estimateOddLot(15449, book, 0).quantity, 0);
  assert.equal(estimateOddLot(0, book, 0).quantity, 0);
});

test('kế hoạch lưu nhiều mức chào bán, chuyển dư đúng ngay cả khi giá thị trường đổi', () => {
  const state = fixture();
  const levels = [{ price: 15150, volume: 5 }, { price: 15200, volume: 50 }, { price: 15300, volume: 65 }];
  state.settings.purchasePlan.offer.levels = levels;
  const current = validateState(state);
  const { estimate, remaining } = spendingPlan(current, '2026-12-31');
  assert.deepEqual(estimate.fills, [{ price: 15150, quantity: 5 }, { price: 15200, quantity: 8 }]);
  assert.equal(estimate.quantity, 13);
  assert.equal(estimate.total, 197508);
  assert.equal(remaining, 2492);
  current.prices.at(-1).gia = 16400;
  assert.equal(spendingPlan(current, '2027-01-04').available, 402492);
  state.settings.purchasePlan.offer.levels = [];
  assert.throws(() => validateState(state), /chào bán/);
  state.settings.purchasePlan.offer.levels = levels.reverse();
  assert.throws(() => validateState(state), /tăng dần/);
});

test('không giả định có thêm bên bán, chỉ dùng các mức có khối lượng và tối đa 99 CP', () => {
  const levels = [{ price: 15000, volume: 2 }, { price: 15500, volume: 10 }, { price: 15600, volume: 150 }];
  const result = estimateOddLot(200000, levels, 0.08);
  assert.equal(result.quantity, 12);
  assert.equal(result.total, 185148);
  assert.deepEqual(result.fills, [{ price: 15000, quantity: 2 }, { price: 15500, quantity: 10 }]);
  assert.equal(estimateOddLot(200000, levels.slice(0, 1), 0).quantity, 2);
  assert.equal(estimateOddLot(2000000, levels, 0).quantity, 99);
  assert.equal(estimateOddLot(200000, [], 0), null);
  for (const invalid of [0, -1, 1.1, null]) assert.throws(() => estimateOddLot(200000, [{ price: invalid, volume: 2 }], 0));
  for (const invalid of [NaN, -1, 101, null]) assert.throws(() => estimateOddLot(200000, levels, invalid));
  for (const invalid of [NaN, -1, 0.1, null]) assert.throws(() => estimateOddLot(invalid, levels, 0));
});

test('HDG có giá nhưng không làm tăng số mã đang giữ, vốn, lãi lỗ hay số lần mua', () => {
  const state = fixture(), before = structuredClone(state);
  const without = structuredClone(state);
  delete without.settings.purchasePlan;
  assert.equal(spendingPlan(without, '2026-12-31'), null);
  assert.deepEqual(marketSymbols(state), ['LPB', 'HPG', 'CTG', 'CMG', 'HDG']);
  const next = applyMarketQuotes(state, [{ ma: 'HDG', gia: 16000, cap_nhat: '2026-12-31' }]);
  const actual = calculatePortfolio(next, '2026-12-31');
  assert.deepEqual(actual, calculatePortfolio(without, '2026-12-31'));
  assert.equal(actual.totals.quantity, 16);
  assert.equal(actual.totals.capital, 500000);
  assert.equal(actual.totals.cash, null);
  assert.equal(spendingPlan(next, '2026-12-31').remaining, 14452);
  assert.deepEqual(state, before);
});

test('chuyển dư qua năm mới, tính cả lễ và cuối tuần, không cộng trùng ngày gốc hoặc khi mở lại', () => {
  const state = fixture();
  assert.equal(spendingPlan(state, '2026-12-30'), null);
  assert.equal(spendingPlan(state, '2026-12-31').available, 200000);
  for (const [date, amount] of [['2027-01-01', 114452], ['2027-01-02', 214452], ['2027-01-04', 414452]]) {
    const funds = spendingPlan(state, date);
    assert.equal(funds.available, amount);
    assert.equal(funds.remaining, amount);
    assert.deepEqual(spendingPlan(state, date), funds);
  }
  state.settings.budgetStartDate = '';
  assert.equal(spendingPlan(state, '2027-01-04').available, 14452);
});

test('giao dịch thực thay dự tính một lần, thiếu tiền mua thì chờ, không tự cộng vốn', () => {
  const state = fixture();
  state.transactions.push({ ngay: '2026-12-31', ma: 'HDG', so_luong: 12, tong_tien: null, von_nop: 0 });
  const pending = spendingPlan(state, '2027-01-01');
  assert.equal(pending.recorded, true);
  assert.equal(pending.estimate, null);
  assert.equal(pending.available, null);
  assert.equal(pending.remaining, null);
  state.transactions.at(-1).tong_tien = 185600;
  assert.equal(spendingPlan(state, '2026-12-31').remaining, 14400);
  state.transactions.push({ ngay: '2027-01-04', ma: 'HDG', so_luong: 1, tong_tien: 15000, von_nop: 1500 });
  assert.equal(spendingPlan(state, '2027-01-01').available, 114400);
  assert.equal(spendingPlan(state, '2027-01-04').available, 400900);
  assert.equal(marketSymbols(state).filter(ma => ma === 'HDG').length, 1);
});

test('đổi ngày theo giờ Việt Nam và bỏ qua ngày HOSE nghỉ giao dịch khi tính phiên kế tiếp', () => {
  assert.equal(isMarketHoliday('2027-01-01'), true);
  assert.equal(isMarketHoliday('2027-01-03'), true);
  assert.equal(isMarketHoliday('2027-01-04'), false);
  assert.equal(today(new Date('2026-12-31T16:59:59Z')), '2026-12-31');
  assert.equal(today(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
  assert.deepEqual(nextSession('2026-12-31'), { date: '2027-01-04', days: 4 });
  assert.deepEqual(nextSession('2027-01-04'), { date: '2027-01-05', days: 1 });
  assert.deepEqual(nextSession('2027-02-03'), { date: '2027-02-11', days: 8 });
  assert.equal(nextSession('2027-12-31'), null);
});

test('không khớp thì chuyển đủ 200.000đ, có thể khôi phục dự tính, sổ mua luôn được ưu tiên', () => {
  const state = fixture();
  state.settings.purchasePlan.skipped = true;
  const skipped = validateState(state);
  assert.equal(spendingPlan(skipped, '2026-12-31').remaining, 200000);
  assert.equal(spendingPlan(skipped, '2026-12-31').sessionBudget, 600000);
  assert.equal(spendingPlan(skipped, '2027-01-01').available, 300000);
  state.settings.purchasePlan.skipped = false;
  assert.equal(spendingPlan(validateState(state), '2027-01-01').available, 114452);
  skipped.transactions.push({ ngay: '2026-12-31', ma: 'HDG', so_luong: 13, tong_tien: 197500, von_nop: 0 });
  assert.equal(spendingPlan(skipped, '2027-01-01').available, 102500);
  assert.equal(spendingPlan(skipped, '2027-01-01').skipped, false);
  state.settings.purchasePlan.skipped = 'false';
  assert.throws(() => validateState(state), /bỏ qua/);
});

test('ngày bắt đầu góp sau ngày lập kế hoạch vẫn được tính đúng một lần', () => {
  const state = fixture();
  state.settings.budgetStartDate = '2027-01-02';
  const endOfYear = spendingPlan(state, '2026-12-31');
  assert.equal(endOfYear.tomorrow, '2027-01-01');
  assert.equal(endOfYear.daily, 0);
  assert.equal(endOfYear.sessionBudget, 314452);
  assert.equal(spendingPlan(state, '2027-01-01').daily, 100000);
  assert.equal(spendingPlan(state, '2027-01-02').available, 114452);
});

test('từ chối mốc giá và mã kế hoạch không hợp lệ', () => {
  for (const invalid of [{ date: '2026-02-30' }, { symbol: 'ABC' }, { budget: -10 }, { feePercent: 120 }, { offer: null }, { date: '2026-12-30' }]) {
    const state = fixture();
    Object.assign(state.settings.purchasePlan, invalid);
    assert.throws(() => validateState(state));
  }
});
