import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stateFromFiles, toCSV, PRICE_HEADERS } from './lib/portfolio.mjs';
import { fetchMarketPrices, applyMarketQuotes, marketSymbols } from './lib/market-prices.mjs';
import { shouldSaveClosingPrices } from './lib/market-session.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
try {
  const files = await Promise.all(['giao-dich.csv', 'gia.csv', 'cai-dat.json'].map(name => readFile(path.join(root, 'data', name), 'utf8')));
  const state = stateFromFiles(...files);
  if (process.argv.includes('--scheduled') && !shouldSaveClosingPrices()) {
    console.log('Chưa đến giờ lưu giá cuối phiên hoặc sàn nghỉ. Giữ nguyên bảng giá.');
  } else if (!state.settings.autoPrices) {
    console.log('Tự lấy giá đang tắt. Giữ nguyên bảng giá.');
  } else {
    const symbols = marketSymbols(state);
    const { quotes, errors } = await fetchMarketPrices(symbols);
    for (const error of errors) console.warn(error.message);
    if (symbols.length && !quotes.length) throw new Error('Không lấy được giá mã nào; giữ nguyên file giá hiện có.');
    const next = applyMarketQuotes(state, quotes);
    const temporary = path.join(root, 'data', 'gia.csv.tmp');
    await writeFile(temporary, toCSV(PRICE_HEADERS, next.prices), 'utf8');
    await rename(temporary, path.join(root, 'data', 'gia.csv'));
    console.log(`Đã cập nhật ${quotes.length}/${symbols.length} mã từ VNDIRECT; giữ nguyên toàn bộ giao dịch và tiền mua.`);
    for (const quote of quotes) console.log(`${quote.ma}: ${quote.gia}đ · phiên ${quote.cap_nhat}`);
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
