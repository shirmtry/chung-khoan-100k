export const TRANSACTION_HEADERS = ['ngay', 'ma', 'so_luong', 'tong_tien', 'von_nop', 'ghi_chu', 'uoc_tinh'];
export const PRICE_HEADERS = ['ma', 'gia', 'cap_nhat', 'nguon', 'lay_luc'];
export const PALETTE = ['#245c4b', '#91b5a1', '#c8ad77', '#7b92b3', '#b38f9b', '#8e9b73'];

export function parseCSV(source) {
  const text = String(source).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const firstLine = text.split('\n')[0];
  const separator = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = [];
  let row = [], value = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else if (quoted || value.length === 0) quoted = !quoted;
      else throw new Error('Dấu ngoặc kép không hợp lệ trong CSV.');
    } else if (ch === separator && !quoted) {
      row.push(value); value = '';
    } else if (ch === '\n' && !quoted) {
      row.push(value);
      if (row.some(cell => cell.trim())) rows.push(row);
      row = []; value = '';
    } else value += ch;
  }
  if (quoted) throw new Error('CSV còn thiếu dấu đóng ngoặc kép.');
  row.push(value);
  if (row.some(cell => cell.trim())) rows.push(row);
  if (!rows.length) throw new Error('File CSV trống.');
  const headers = rows.shift().map(cell => cell.trim().toLowerCase());
  if (new Set(headers).size !== headers.length) throw new Error('Tiêu đề CSV bị trùng.');
  const records = rows.map((cells, i) => {
    if (cells.length > headers.length) throw new Error(`Dòng ${i + 2} thừa cột. Nếu ghi chú có dấu phẩy, hãy đặt ghi chú trong ngoặc kép.`);
    return Object.fromEntries(headers.map((header, index) => [header, (cells[index] ?? '').trim()]));
  });
  return { headers, records };
}

export function toCSV(headers, rows, excelSafe = false) {
  const escape = input => {
    let value = String(input ?? '');
    if (excelSafe && typeof input === 'string' && /^[=+@\-\t\r]/.test(value)) value = `'${value}`;
    return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  };
  return [headers.join(','), ...rows.map(row => headers.map(key => escape(row[key])).join(','))].join('\r\n') + '\r\n';
}

function integer(value, label, minimum = 0) {
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  if (value === '' || value == null || !Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new Error(`${label} phải là số nguyên từ ${minimum}, đơn vị đồng/cổ phiếu; không dùng dấu chấm ngăn nghìn.`);
  }
  return parsed;
}

const optionalMoney = (value, label) => value == null || String(value).trim() === '' ? null : integer(value, label, 1);

export function defaultContribution(state, date) {
  if (date && state.settings.budgetStartDate && date >= state.settings.budgetStartDate) return 0;
  return state.transactions.some(row => row.ngay && row.ngay === date) ? 0 : state.settings.dailyBudget;
}

export function validDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}

function ticker(value) {
  const code = String(value ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(code)) throw new Error('Mã cổ phiếu cần từ 2–10 ký tự chữ/số, bắt đầu bằng chữ.');
  return code;
}

export function validateState(input) {
  const settings = { ...input.settings };
  settings.version = 1;
  settings.dailyBudget = integer(settings.dailyBudget, 'Ngân sách mỗi ngày', 1);
  settings.budgetStartDate = String(settings.budgetStartDate ?? '').trim();
  settings.autoPrices = settings.autoPrices === true;
  if (settings.budgetStartDate && !validDate(settings.budgetStartDate)) throw new Error('Ngày bắt đầu ngân sách phải có dạng YYYY-MM-DD và tồn tại trên lịch.');
  settings.sellDeductionRate = Number(settings.sellDeductionRate);
  if (!Number.isFinite(settings.sellDeductionRate) || settings.sellDeductionRate < 0 || settings.sellDeductionRate > 1) {
    throw new Error('Tỷ lệ khấu trừ bán phải nằm trong khoảng 0–100%.');
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(settings.repository ?? '')) throw new Error('Tên repository GitHub không hợp lệ.');
  settings.companies = settings.companies && typeof settings.companies === 'object' ? settings.companies : {};
  if (!Array.isArray(input.transactions) || !Array.isArray(input.prices)) throw new Error('Thiếu bảng giao dịch hoặc bảng giá.');
  const contributedDates = new Set();
  const transactions = input.transactions.map((row, index) => {
    const date = String(row.ngay ?? '').trim();
    if (date && !validDate(date)) throw new Error(`Dòng ${index + 2}: ngày phải có dạng YYYY-MM-DD và tồn tại trên lịch.`);
    const automatic = date && settings.budgetStartDate && date >= settings.budgetStartDate;
    const suggested = automatic || (date && contributedDates.has(date)) ? 0 : settings.dailyBudget;
    const contribution = row.von_nop === '' || row.von_nop == null ? suggested : integer(row.von_nop, `Vốn nộp dòng ${index + 2}`);
    const estimateFlag = row.uoc_tinh ?? '';
    if (![true, false, '', 'true', 'false', '1', '0'].includes(estimateFlag)) throw new Error(`Dòng ${index + 2}: uoc_tinh phải là true hoặc false.`);
    const estimated = [true, 'true', '1'].includes(estimateFlag);
    const cost = optionalMoney(row.tong_tien, `Tiền mua dòng ${index + 2}`);
    if (estimated && cost == null) throw new Error(`Dòng ${index + 2}: cần nhập số tiền vốn ước tính.`);
    if (date) contributedDates.add(date);
    return {
      ngay: date, ma: ticker(row.ma),
      so_luong: integer(row.so_luong, `Số lượng dòng ${index + 2}`, 1),
      tong_tien: cost,
      von_nop: contribution,
      ghi_chu: String(row.ghi_chu ?? '').slice(0, 2000),
      ...(estimated ? { uoc_tinh: true } : {})
    };
  });
  const seen = new Set();
  const prices = input.prices.map(row => {
    const code = ticker(row.ma);
    if (seen.has(code)) throw new Error(`Giá mã ${code} bị trùng.`);
    seen.add(code);
    const updated = String(row.cap_nhat ?? '');
    if (updated && !validDate(updated)) throw new Error(`Ngày cập nhật giá ${code} không hợp lệ.`);
    const price = optionalMoney(row.gia, `Giá ${code}`);
    const fetchedAt = String(row.lay_luc ?? '').trim();
    if (fetchedAt && !Number.isFinite(Date.parse(fetchedAt))) throw new Error(`Thời điểm lấy giá ${code} không hợp lệ.`);
    return { ma: code, gia: price, cap_nhat: price == null ? '' : updated,
      nguon: price == null ? '' : String(row.nguon ?? '').slice(0, 80), lay_luc: price == null ? '' : fetchedAt };
  });
  for (const row of transactions) if (!seen.has(row.ma)) throw new Error(`Chưa có giá cho mã ${row.ma}. Thêm giá vào bảng giá trước.`);
  if (settings.buyingPreview != null) {
    const { symbol, budget, feePercent, offer, requestedDate, sessionDate } = settings.buyingPreview;
    const hasIntent = requestedDate != null || sessionDate != null;
    if (hasIntent && (!validDate(requestedDate) || !validDate(sessionDate) || sessionDate < requestedDate)) {
      throw new Error('Ngày ghi dự định và phiên dự kiến phải hợp lệ; phiên dự kiến không được trước ngày ghi.');
    }
    if (!seen.has(ticker(symbol))) throw new Error('Chưa có giá cho mã tính thử.');
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) throw new Error('Phí tính thử phải từ 0 đến 100%.');
    if (!offer || !Number.isFinite(Date.parse(offer.fetchedAt)) || !Array.isArray(offer.levels) || !offer.levels.length || offer.levels.length > 3) {
      throw new Error('Bảng bán tính thử cần thời điểm lấy và từ 1 đến 3 mức giá.');
    }
    const levels = offer.levels.map(level => ({ price: integer(level?.price, 'Giá chào bán', 1), volume: integer(level?.volume, 'Khối lượng bán', 1) }));
    if (levels.some((level, i) => i > 0 && level.price <= levels[i - 1].price)) throw new Error('Các mức giá chào bán phải tăng dần.');
    settings.buyingPreview = { symbol: ticker(symbol), budget: integer(budget, 'Ngân sách tính thử', 1), feePercent,
      offer: { levels, fetchedAt: offer.fetchedAt }, ...(hasIntent ? { requestedDate, sessionDate } : {}) };
  }
  if (settings.purchasePlan != null) {
    const { date, symbol, budget, feePercent, offer, skipped } = settings.purchasePlan;
    if (skipped != null && typeof skipped !== 'boolean') throw new Error('Trạng thái bỏ qua lần mua không hợp lệ.');
    if (!validDate(date) || !seen.has(ticker(symbol))) throw new Error('Kiểm tra ngày và mã trong kế hoạch mua.');
    if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) throw new Error('Phí mua dự tính phải từ 0 đến 100%.');
    if (!offer || !Number.isFinite(Date.parse(offer.fetchedAt)) || today(new Date(offer.fetchedAt)) !== date) {
      throw new Error('Thời điểm lấy giá lô lẻ phải thuộc ngày lập kế hoạch.');
    }
    if (!Array.isArray(offer.levels) || !offer.levels.length || offer.levels.length > 3) throw new Error('Cần từ 1 đến 3 mức giá chào bán.');
    const levels = offer.levels.map(level => ({ price: integer(level?.price, 'Giá chào bán', 1), volume: integer(level?.volume, 'Khối lượng bán', 1) }));
    if (levels.some((level, i) => i > 0 && level.price <= levels[i - 1].price)) throw new Error('Các mức giá chào bán phải tăng dần.');
    settings.purchasePlan = { date, symbol: ticker(symbol), budget: integer(budget, 'Ngân sách mua', 1), feePercent,
      offer: { levels, fetchedAt: offer.fetchedAt }, ...(skipped ? { skipped: true } : {}) };
  }
  const cost = transactions.reduce((sum, row) => sum + row.tong_tien, 0);
  const capital = transactions.reduce((sum, row) => sum + row.von_nop, 0);
  const market = transactions.reduce((sum, row) => sum + row.so_luong * prices.find(item => item.ma === row.ma).gia, 0);
  if (![cost, capital, market].every(Number.isSafeInteger)) throw new Error('Tổng giá trị quá lớn để tính chính xác.');
  return { settings, transactions, prices };
}

export function stateFromFiles(transactionCSV, priceCSV, settingsJSON) {
  const transactionData = parseCSV(transactionCSV);
  const priceData = parseCSV(priceCSV);
  for (const required of ['ngay', 'ma', 'so_luong', 'tong_tien']) {
    if (!transactionData.headers.includes(required)) throw new Error(`Bảng giao dịch thiếu cột ${required}.`);
  }
  for (const required of ['ma', 'gia']) if (!priceData.headers.includes(required)) throw new Error(`Bảng giá thiếu cột ${required}.`);
  const settings = typeof settingsJSON === 'string' ? JSON.parse(settingsJSON) : settingsJSON;
  return validateState({ transactions: transactionData.records, prices: priceData.records, settings });
}

export function calculatePortfolio(input, asOf = today()) {
  const state = validateState(input);
  if (!validDate(asOf)) throw new Error('Ngày tính ngân sách không hợp lệ.');
  const groups = new Map();
  for (const row of state.transactions) {
    const item = groups.get(row.ma) ?? { symbol: row.ma, quantity: 0, cost: 0, purchases: 0, estimatedCostCount: 0 };
    item.quantity += row.so_luong;
    item.cost = item.cost == null || row.tong_tien == null ? null : item.cost + row.tong_tien;
    item.purchases++;
    if (row.uoc_tinh) item.estimatedCostCount++;
    groups.set(row.ma, item);
  }
  const holdings = [...groups.values()].map((item, index) => {
    const price = state.prices.find(row => row.ma === item.symbol);
    const metadata = state.settings.companies[item.symbol] ?? {};
    const marketValue = price.gia == null ? null : item.quantity * price.gia;
    const netValue = marketValue == null ? null : marketValue * (1 - state.settings.sellDeductionRate);
    const netProfit = netValue == null || item.cost == null ? null : netValue - item.cost;
    return { ...item, name: metadata.name || item.symbol, sector: metadata.sector || 'Cổ phiếu',
      color: /^#[a-f0-9]{6}$/i.test(metadata.color ?? '') ? metadata.color : PALETTE[index % PALETTE.length],
      price: price.gia, updatedAt: price.cap_nhat, source: price.nguon, fetchedAt: price.lay_luc, averageCost: item.cost == null ? null : item.cost / item.quantity,
      marketValue, netValue, netProfit, roi: netProfit == null ? null : item.cost ? netProfit / item.cost : 0 };
  });
  const quantity = holdings.reduce((sum, item) => sum + item.quantity, 0);
  const sumComplete = key => holdings.some(item => item[key] == null) ? null : holdings.reduce((sum, item) => sum + item[key], 0);
  const cost = sumComplete('cost'), marketValue = sumComplete('marketValue');
  const netValue = marketValue == null ? null : marketValue * (1 - state.settings.sellDeductionRate);
  const netProfit = netValue == null || cost == null ? null : netValue - cost;
  const dailyDays = state.settings.budgetStartDate ? Math.max(0, Math.floor((Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${state.settings.budgetStartDate}T00:00:00Z`)) / 86400000) + 1) : 0;
  const dailyCapital = dailyDays * state.settings.dailyBudget;
  const manualCapital = state.transactions.reduce((sum, row) => sum + row.von_nop, 0);
  const capital = manualCapital + dailyCapital;
  if (![quantity, dailyCapital, capital].every(Number.isSafeInteger)) throw new Error('Tổng giá trị quá lớn để tính chính xác.');
  for (const item of holdings) item.weight = marketValue == null ? null : marketValue ? item.marketValue / marketValue : 0;
  return { holdings, totals: { quantity, cost, marketValue, netValue, netProfit,
    roi: netProfit == null ? null : cost ? netProfit / cost : 0, capital, cash: cost == null ? null : capital - cost,
    dailyDays, dailyCapital, manualCapital,
    pendingCostCount: state.transactions.filter(row => row.tong_tien == null).length,
    estimatedCostCount: state.transactions.filter(row => row.uoc_tinh).length,
    pendingPriceCount: holdings.filter(item => item.price == null).length,
    deduction: marketValue == null ? null : marketValue - netValue, purchaseCount: state.transactions.length,
    datedDays: new Set(state.transactions.filter(row => row.ngay).map(row => row.ngay)).size,
    openingCount: state.transactions.filter(row => !row.ngay).length } };
}

export const roundMoney = value => value == null ? null : Math.sign(value) * Math.round(Math.abs(value) + 1e-8);
export const money = value => value == null ? '—' : new Intl.NumberFormat('vi-VN').format(roundMoney(value));
export const percent = (value, digits = 2) => value == null ? '—' : new Intl.NumberFormat('vi-VN', { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
const marketDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
export const today = (now = new Date()) => marketDate.format(now);
