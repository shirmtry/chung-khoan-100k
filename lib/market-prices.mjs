import { validateState } from './portfolio.mjs';

export const QUOTE_SOURCE = 'VNDIRECT';
const endpoint = 'https://dchart-api.vndirect.com.vn/dchart/history';

export function parseMarketHistory(symbol, payload, now = new Date()) {
  if (payload?.s !== 'ok' || !Array.isArray(payload.t) || !payload.t.length || !Array.isArray(payload.c) || payload.t.length !== payload.c.length) {
    throw new Error(`${symbol}: nguồn giá chưa trả dữ liệu hợp lệ.`);
  }
  const timestamps = payload.t.map(Number);
  if (!timestamps.every(value => Number.isSafeInteger(value) && value > 0 && value <= Math.floor(now.getTime() / 1000))) {
    throw new Error(`${symbol}: thời gian báo giá không hợp lệ.`);
  }
  const latest = timestamps.indexOf(Math.max(...timestamps));
  const close = payload.c[latest], price = Math.round(Number(close) * 1000);
  if (close == null || String(close).trim() === '' || !Number.isFinite(Number(close)) || !Number.isSafeInteger(price) || price <= 0) {
    throw new Error(`${symbol}: giá nhận được không hợp lệ.`);
  }
  // Giá đồ thị VNDIRECT dùng nghìn đồng, còn sổ danh mục dùng đồng.
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(timestamps[latest] * 1000));
  return { ma: symbol, gia: price, cap_nhat: date, nguon: QUOTE_SOURCE, lay_luc: now.toISOString() };
}

export async function fetchMarketPrices(symbols, { fetchImpl = globalThis.fetch, now = new Date() } = {}) {
  const requested = [...new Set(symbols.map(symbol => String(symbol).trim().toUpperCase()))];
  if (requested.some(symbol => !/^[A-Z][A-Z0-9]{1,9}$/.test(symbol))) throw new Error('Mã cần lấy giá không hợp lệ.');
  const end = Math.floor(now.getTime() / 1000);
  const results = await Promise.allSettled(requested.map(async symbol => {
    const url = new URL(endpoint);
    url.search = new URLSearchParams({ resolution: 'D', symbol, from: String(end - 30 * 86400), to: String(end) }).toString();
    const response = await fetchImpl(url, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error(`${symbol}: nguồn giá trả lỗi HTTP ${response.status}.`);
    return parseMarketHistory(symbol, await response.json(), now);
  }));
  return { quotes: results.filter(result => result.status === 'fulfilled').map(result => result.value),
    errors: results.flatMap((result, index) => result.status === 'rejected' ? [{ symbol: requested[index], message: result.reason?.message || 'Không lấy được giá.' }] : []) };
}

export async function fetchSnapshotPrices(symbols, { fetchImpl = globalThis.fetch, now = new Date() } = {}) {
  const requested = [...new Set(symbols.map(symbol => String(symbol).trim().toUpperCase()))];
  if (requested.some(symbol => !/^[A-Z][A-Z0-9]{1,9}$/.test(symbol))) throw new Error('Mã cần lấy giá không hợp lệ.');
  if (!requested.length) return { quotes: [], errors: [] };
  const response = await fetchImpl(`https://bgapidatafeed.vps.com.vn/getliststockdata/${requested.join(',')}`, { cache: 'no-store', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error(`VPS trả lỗi HTTP ${response.status}.`);
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error('VPS chưa trả bảng giá hợp lệ.');
  const quotes = [], errors = [];
  for (const symbol of requested) {
    const row = rows.find(item => item.sym === symbol && item.boardId === 'G1') ?? rows.find(item => item.sym === symbol);
    const value = row?.lastPrice, price = Math.round(Number(value) * 1000);
    if (value == null || String(value).trim() === '' || !Number.isFinite(Number(value)) || !Number.isSafeInteger(price) || price <= 0) {
      errors.push({ symbol, message: `${symbol}: VPS chưa có giá khớp hợp lệ; giữ giá đã lưu.` });
      continue;
    }
    // Bảng snapshot không trả ngày phiên: chỉ ghi thời điểm lấy, không suy đoán ngày giao dịch.
    quotes.push({ ma: symbol, gia: price, cap_nhat: '', nguon: 'VPS', lay_luc: now.toISOString() });
  }
  return { quotes, errors };
}

export function applyMarketQuotes(input, quotes) {
  const next = structuredClone(input);
  for (const quote of quotes) {
    const current = next.prices.find(row => row.ma === quote.ma);
    if (!current) continue;
    if (quote.cap_nhat && current.cap_nhat && quote.cap_nhat < current.cap_nhat) continue;
    if (quote.lay_luc && current.lay_luc && Date.parse(quote.lay_luc) < Date.parse(current.lay_luc)) continue;
    Object.assign(current, quote);
  }
  return { ...input, ...validateState(next) };
}
