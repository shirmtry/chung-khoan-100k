import test from 'node:test';
import assert from 'node:assert/strict';
import { stateFromFiles, toCSV, PRICE_HEADERS } from '../lib/portfolio.mjs';
import { fetchMarketPrices, fetchSnapshotPrices, fetchOddLotOffers, parseMarketHistory, applyMarketQuotes } from '../lib/market-prices.mjs';
import { fixtureFiles } from './fixtures.mjs';

const now = new Date('2026-12-30T03:00:00.000Z');
const timestamp = Math.floor(Date.parse('2026-12-30T00:00:00Z') / 1000);
const history = { s: 'ok', t: [timestamp - 86400, timestamp], c: [31.55, 31.1] };

test('bảng VPS G4 lấy giá và khối lượng chào bán theo từng mức, tách khỏi khớp lô chẵn G1', async () => {
  const rows = [
    { sym: 'HDG', boardId: 'G1', lastPrice: 15.3 },
    { sym: 'HDG', boardId: 'G4', lastPrice: 15.25, bp1: 15.2, sp1: 15.45, sv1: 65, sp2: '15.5', sv2: 70, sp3: 15.7, sv3: 99 },
    { sym: 'CMG', boardId: 'G4', lastPrice: 17.5, sp1: 0, sv1: 0 }
  ];
  const fetchImpl = async (url, options) => {
    assert.equal(url, 'https://bgapidatafeed.vps.com.vn/getliststockdataoddlot_hsx/HDG,CMG');
    assert.equal(options.cache, 'no-store');
    return { ok: true, json: async () => rows };
  };
  const offers = await fetchOddLotOffers(['hdg', 'HDG', 'CMG'], { fetchImpl, now });
  assert.deepEqual(offers.get('HDG'), { levels: [{ price: 15450, volume: 65 }, { price: 15500, volume: 70 }, { price: 15700, volume: 99 }], fetchedAt: now.toISOString() });
  assert.deepEqual(offers.get('CMG').levels, []);
  const { quotes } = await fetchSnapshotPrices(['CMG', 'HDG'], { fetchImpl: async () => ({ ok: true, json: async () => rows }), now });
  assert.deepEqual(quotes.map(row => [row.ma, row.gia]), [['HDG', 15300]]);
});

test('không suy đoán giá bán lô lẻ khi thiếu dữ liệu hoặc mất kết nối', async () => {
  await assert.rejects(fetchOddLotOffers(['ABC/']), /Mã/);
  await assert.rejects(fetchOddLotOffers(['HDG'], { fetchImpl: async () => ({ ok: false, status: 503 }) }), /503/);
  for (const value of ['ATO', null, 0, -2, false]) {
    const result = await fetchOddLotOffers(['HDG'], { fetchImpl: async () => ({ ok: true, json: async () => [
      { sym: 'HDG', boardId: 'G4', lastPrice: 15.25, sp1: value, sv1: 50, sp2: 15.4, sv2: 10 }
    ] }) });
    assert.deepEqual(result.get('HDG').levels, []);
  }
});

test('đổi nghìn đồng sang đồng và lưu đúng ngày phiên, nguồn, thời điểm lấy', () => {
  const quote = parseMarketHistory('LPB', history, now);
  assert.deepEqual(quote, { ma: 'LPB', gia: 31100, cap_nhat: '2026-12-30', nguon: 'VNDIRECT', lay_luc: now.toISOString() });
  assert.equal(parseMarketHistory('LPB', { s: 'ok', t: [timestamp, timestamp - 86400], c: [31.55, 31.1] }, now).gia, 31550);
  assert.equal(parseMarketHistory('CMG', { s: 'ok', t: [timestamp - 86400], c: [17.9] }, now).cap_nhat, '2026-12-29');
});

test('từ chối dữ liệu thiếu, giá bằng 0, giá lỗi và timestamp tương lai', () => {
  for (const payload of [null, { s: 'no_data' }, { ...history, c: [] }, { ...history, t: [] }, { ...history, t: [timestamp, timestamp + 999999] }]) assert.throws(() => parseMarketHistory('LPB', payload, now));
  for (const close of [0, -1, null, '', 'NaN', Number.MAX_VALUE]) assert.throws(() => parseMarketHistory('LPB', { s: 'ok', t: [timestamp], c: [close] }, now), /giá nhận được/);
});

test('lấy từng mã từ VNDIRECT, loại trùng và giữ các mã thành công nếu một mã lỗi', async () => {
  const requested = [];
  const fetchImpl = async (url, options) => {
    requested.push(url.searchParams.get('symbol'));
    assert.equal(url.origin, 'https://dchart-api.vndirect.com.vn');
    assert.equal(url.searchParams.get('resolution'), 'D');
    assert.ok(options.signal instanceof AbortSignal);
    if (url.searchParams.get('symbol') === 'CMG') return { ok: false, status: 503 };
    return { ok: true, json: async () => history };
  };
  const result = await fetchMarketPrices(['lpb', 'LPB', 'CMG'], { fetchImpl, now });
  assert.deepEqual(requested, ['LPB', 'CMG']);
  assert.equal(result.quotes[0].gia, 31100);
  assert.equal(result.errors[0].symbol, 'CMG');
  assert.match(result.errors[0].message, /503/);
  const outage = await fetchMarketPrices(['LPB'], { now, fetchImpl: async () => { throw new Error('Mất mạng'); } });
  assert.deepEqual(outage.quotes, []); assert.equal(outage.errors.length, 1);
  await assert.rejects(fetchMarketPrices(['bad/../'], { fetchImpl, now }), /Mã/);
});

test('cập nhật giá giữ nguyên tiền mua, số lượng, vốn nộp và dữ liệu đầu vào', () => {
  const state = stateFromFiles(...fixtureFiles);
  state.transactions.push({ ngay: '2026-12-30', ma: 'CMG', so_luong: 5, tong_tien: null, von_nop: 0, ghi_chu: '' });
  state.prices.push({ ma: 'CMG', gia: null, cap_nhat: '' });
  const original = structuredClone(state);
  const quote = parseMarketHistory('CMG', { s: 'ok', t: [timestamp], c: [17.75] }, now);
  const next = applyMarketQuotes(state, [quote]);
  assert.deepEqual(next.transactions, original.transactions);
  assert.deepEqual(state, original);
  assert.equal(next.prices.at(-1).gia, 17750);
  assert.equal(next.transactions.at(-1).tong_tien, null);
  const restored = stateFromFiles(fixtureFiles[0], toCSV(PRICE_HEADERS, next.prices), fixtureFiles[2]);
  assert.equal(restored.prices.at(-1).nguon, 'VNDIRECT');
  assert.equal(restored.prices.at(-1).lay_luc, now.toISOString());
});

test('phản hồi cũ không ghi đè giá có ngày hoặc thời điểm mới hơn', () => {
  const state = stateFromFiles(...fixtureFiles);
  state.prices[0] = { ma: 'LPB', gia: 40000, cap_nhat: '2026-12-30', nguon: 'VNDIRECT', lay_luc: now.toISOString() };
  const yesterday = parseMarketHistory('LPB', { s: 'ok', t: [timestamp - 86400], c: [31.55] }, now);
  assert.equal(applyMarketQuotes(state, [yesterday]).prices[0].gia, 40000);
  const earlier = { ...parseMarketHistory('LPB', history, now), lay_luc: '2026-12-30T02:00:00.000Z' };
  assert.equal(applyMarketQuotes(state, [earlier]).prices[0].gia, 40000);
});

test('snapshot VPS lấy đúng giá khớp và chỉ ghi thời điểm lấy khi nguồn không có ngày phiên', async () => {
  const fetchImpl = async url => {
    assert.equal(url, 'https://bgapidatafeed.vps.com.vn/getliststockdata/LPB,CMG');
    return { ok: true, json: async () => [{ sym: 'LPB', boardId: 'G1', lastPrice: 31.55, r: 32 }, { sym: 'CMG', boardId: 'G1', lastPrice: 17.75 }] };
  };
  const { quotes, errors } = await fetchSnapshotPrices(['lpb', 'LPB', 'CMG'], { fetchImpl, now });
  assert.equal(quotes[0].gia, 31550);
  assert.equal(quotes[1].gia, 17750);
  assert.equal(quotes[0].nguon, 'VPS');
  assert.equal(quotes[0].cap_nhat, '');
  assert.equal(quotes[0].lay_luc, now.toISOString());
  assert.deepEqual(errors, []);
  const state = stateFromFiles(...fixtureFiles);
  state.prices[0].cap_nhat = '2026-12-29';
  assert.equal(applyMarketQuotes(state, quotes).prices[0].nguon, 'VPS');
  assert.equal(applyMarketQuotes(state, quotes).prices[0].cap_nhat, '');
});

test('snapshot thiếu mã hoặc giá khớp không hợp lệ giữ giá cũ thay vì dùng giá tham chiếu', async () => {
  for (const value of [0, -1, '', null, 'ATC']) {
    const result = await fetchSnapshotPrices(['LPB', 'CMG'], { now, fetchImpl: async () => ({ ok: true, json: async () => [{ sym: 'LPB', lastPrice: value, r: 31.55 }] }) });
    assert.equal(result.quotes.length, 0);
    assert.equal(result.errors.length, 2);
  }
  await assert.rejects(fetchSnapshotPrices(['LPB'], { now, fetchImpl: async () => ({ ok: false, status: 503 }) }), /503/);
  await assert.rejects(fetchSnapshotPrices(['LPB'], { now, fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /bảng giá hợp lệ/);
  await assert.rejects(fetchSnapshotPrices(['bad/../']), /Mã/);
  assert.deepEqual(await fetchSnapshotPrices([]), { quotes: [], errors: [] });
});
