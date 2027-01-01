import test from 'node:test';
import assert from 'node:assert/strict';
import { marketSession, shouldAutoRefreshPrices, shouldSaveClosingPrices } from '../lib/market-session.mjs';

const at = (time, date = '2027-01-04') => new Date(`${date}T${time}:00+07:00`);

test('lấy giá theo giờ HOSE, nghỉ trưa và giữ phiên ATC đến 14:45', () => {
  for (const [time, phase, isOpen] of [
    ['08:59', 'before-open', false], ['09:00', 'morning', true],
    ['11:29', 'morning', true], ['11:30', 'lunch', false],
    ['12:59', 'lunch', false], ['13:00', 'afternoon', true],
    ['14:29', 'afternoon', true], ['14:30', 'atc', true],
    ['14:44', 'atc', true], ['14:45', 'closed', false], ['23:59', 'closed', false]
  ]) {
    const session = marketSession(at(time));
    assert.equal(session.phase, phase, time);
    assert.equal(session.isOpen, isOpen, time);
  }
  assert.equal(marketSession(new Date('2027-01-04T02:00:00Z')).phase, 'morning');
  assert.equal(marketSession(new Date('2027-01-03T18:00:00Z')).date, '2027-01-04');
});

test('không tự gọi nguồn giá khi mở trang vào giờ nghỉ, cuối tuần hoặc ngày lễ', () => {
  for (const [date, time] of [
    ['2027-01-01', '10:00'], ['2027-01-02', '10:00'], ['2027-01-03', '10:00'],
    ['2027-02-08', '10:00'], ['2027-01-04', '08:59'],
    ['2027-01-04', '11:30'], ['2027-01-04', '14:45'], ['2027-01-04', '21:00']
  ]) assert.equal(shouldAutoRefreshPrices(0, at(time, date)), false, `${date} ${time}`);
  assert.equal(marketSession(at('10:00', '2027-01-01')).phase, 'holiday');
});

test('trong phiên chỉ tự lấy giá tối đa một lần mỗi phút', () => {
  const last = at('09:00').getTime();
  assert.equal(shouldAutoRefreshPrices(0, at('09:00')), true);
  assert.equal(shouldAutoRefreshPrices(last, new Date(last + 59000)), false);
  assert.equal(shouldAutoRefreshPrices(last, new Date(last + 60000)), true);
  assert.equal(shouldAutoRefreshPrices(at('11:29').getTime(), at('11:30')), false);
  assert.equal(shouldAutoRefreshPrices(at('11:29').getTime(), at('13:00')), true);
});

test('trang mở qua giờ đóng cửa chốt thêm một lần, sau đó ngừng tự lấy giá', () => {
  const closing = at('14:45');
  assert.equal(shouldAutoRefreshPrices(at('14:44').getTime(), closing), true);
  assert.equal(shouldAutoRefreshPrices(closing.getTime(), at('14:46')), false);
  assert.equal(shouldAutoRefreshPrices(closing.getTime(), at('21:00')), false);
  assert.equal(shouldAutoRefreshPrices(at('14:44', '2026-12-31').getTime(), closing), false);
  assert.equal(shouldAutoRefreshPrices(at('14:44').getTime(), at('14:50', '2027-01-09')), false);
});

test('lịch GitHub chỉ lưu giá sau phiên và bỏ qua ngày nghỉ kể cả khi chạy trễ', () => {
  assert.equal(shouldSaveClosingPrices(at('14:44')), false);
  assert.equal(shouldSaveClosingPrices(at('14:50')), true);
  assert.equal(shouldSaveClosingPrices(at('21:00')), true);
  assert.equal(shouldSaveClosingPrices(at('14:50', '2027-01-01')), false);
  assert.equal(shouldSaveClosingPrices(at('14:50', '2027-01-02')), false);
  assert.equal(shouldSaveClosingPrices(at('08:00', '2027-01-05')), false);
});
