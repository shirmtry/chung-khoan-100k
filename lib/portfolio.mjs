export const TRANSACTION_HEADERS = ['ngay', 'ma', 'so_luong', 'tong_tien', 'von_nop', 'ghi_chu'];
export const PRICE_HEADERS = ['ma', 'gia', 'cap_nhat'];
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
    const defaultContribution = !date || !contributedDates.has(date) ? settings.dailyBudget : 0;
    const contribution = row.von_nop === '' || row.von_nop == null ? defaultContribution : integer(row.von_nop, `Vốn nộp dòng ${index + 2}`);
    if (date) contributedDates.add(date);
    return {
      ngay: date, ma: ticker(row.ma),
      so_luong: integer(row.so_luong, `Số lượng dòng ${index + 2}`, 1),
      tong_tien: integer(row.tong_tien, `Tiền mua dòng ${index + 2}`, 1),
      von_nop: contribution,
      ghi_chu: String(row.ghi_chu ?? '').slice(0, 2000)
    };
  });
  const seen = new Set();
  const prices = input.prices.map(row => {
    const code = ticker(row.ma);
    if (seen.has(code)) throw new Error(`Giá mã ${code} bị trùng.`);
    seen.add(code);
    const updated = String(row.cap_nhat ?? '');
    if (updated && !validDate(updated)) throw new Error(`Ngày cập nhật giá ${code} không hợp lệ.`);
    return { ma: code, gia: integer(row.gia, `Giá ${code}`, 1), cap_nhat: updated };
  });
  for (const row of transactions) if (!seen.has(row.ma)) throw new Error(`Chưa có giá cho mã ${row.ma}. Thêm giá vào bảng giá trước.`);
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

export function calculatePortfolio(input) {
  const state = validateState(input);
  const groups = new Map();
  for (const row of state.transactions) {
    const item = groups.get(row.ma) ?? { symbol: row.ma, quantity: 0, cost: 0, purchases: 0 };
    item.quantity += row.so_luong; item.cost += row.tong_tien; item.purchases++;
    groups.set(row.ma, item);
  }
  const holdings = [...groups.values()].map((item, index) => {
    const price = state.prices.find(row => row.ma === item.symbol);
    const metadata = state.settings.companies[item.symbol] ?? {};
    const marketValue = item.quantity * price.gia;
    const netValue = marketValue * (1 - state.settings.sellDeductionRate);
    return { ...item, name: metadata.name || item.symbol, sector: metadata.sector || 'Cổ phiếu',
      color: /^#[a-f0-9]{6}$/i.test(metadata.color ?? '') ? metadata.color : PALETTE[index % PALETTE.length],
      price: price.gia, updatedAt: price.cap_nhat, averageCost: item.cost / item.quantity,
      marketValue, netValue, netProfit: netValue - item.cost, roi: item.cost ? (netValue - item.cost) / item.cost : 0 };
  });
  const quantity = holdings.reduce((sum, item) => sum + item.quantity, 0);
  const cost = holdings.reduce((sum, item) => sum + item.cost, 0);
  const marketValue = holdings.reduce((sum, item) => sum + item.marketValue, 0);
  const netValue = marketValue * (1 - state.settings.sellDeductionRate);
  const capital = state.transactions.reduce((sum, row) => sum + row.von_nop, 0);
  for (const item of holdings) item.weight = marketValue ? item.marketValue / marketValue : 0;
  return { holdings, totals: { quantity, cost, marketValue, netValue, netProfit: netValue - cost,
    roi: cost ? (netValue - cost) / cost : 0, capital, cash: capital - cost,
    deduction: marketValue - netValue, purchaseCount: state.transactions.length,
    datedDays: new Set(state.transactions.filter(row => row.ngay).map(row => row.ngay)).size,
    openingCount: state.transactions.filter(row => !row.ngay).length } };
}

export const roundMoney = value => Math.sign(value) * Math.round(Math.abs(value) + 1e-8);
export const money = value => new Intl.NumberFormat('vi-VN').format(roundMoney(value));
export const percent = (value, digits = 2) => new Intl.NumberFormat('vi-VN', { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
export const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
