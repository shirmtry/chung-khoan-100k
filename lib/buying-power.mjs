import { today, validDate, roundMoney } from './portfolio.mjs';

// Một lệnh lô lẻ tối đa 99 cổ phiếu. Chỉ dùng khối lượng thực có ở từng mức bán.
export function estimateOddLot(budget, levels, feePercent) {
  if (!Number.isSafeInteger(budget) || budget < 0) throw new Error('Nhập ngân sách bằng số nguyên đồng.');
  if (!Number.isFinite(feePercent) || feePercent < 0 || feePercent > 100) throw new Error('Phí mua phải từ 0 đến 100%.');
  if (!levels?.length) return null;
  let quantity = 0, subtotal = 0, fee = 0;
  const fills = [];
  for (const { price, volume } of levels) {
    if (![price, volume].every(n => Number.isSafeInteger(n) && n > 0)) throw new Error('Giá hoặc khối lượng bán không hợp lệ.');
    let count = 0;
    while (count < volume && quantity < 99) {
      const next = subtotal + price, nextFee = roundMoney(next * feePercent / 100);
      if (next + nextFee > budget) break;
      subtotal = next;
      fee = nextFee;
      quantity++;
      count++;
    }
    if (count) fills.push({ price, quantity: count });
    if (count < volume || quantity === 99) break;
  }
  return { quantity, fills, subtotal, fee, total: subtotal + fee, remainder: budget - subtotal - fee };
}

const dayMs = 86400000;
const daysBetween = (start, end) => (Date.parse(end) - Date.parse(start)) / dayMs;

// Lịch nghỉ theo thông báo 1691/SGDVN-GSTT của Sở GDCK Việt Nam.
// https://www.hsx.vn/lich-giao-dich/hose--thong-bao-ve-viec-cong-bo-lich-nghi-giao-dich-trong-nam-2027/2520608
const holidays = new Set([
  '2027-01-01', '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10',
  '2027-04-16', '2027-04-30', '2027-05-03', '2027-07-27', '2027-09-02', '2027-09-03', '2027-11-24'
]);

export function nextSession(date) {
  if (!validDate(date)) throw new Error('Ngày tính phiên không hợp lệ.');
  const next = new Date(date);
  do {
    next.setUTCDate(next.getUTCDate() + 1);
    if (next.getUTCFullYear() !== 2027) return null;
  } while (isMarketHoliday(next.toISOString().slice(0, 10)));
  return { date: next.toISOString().slice(0, 10), days: daysBetween(date, next) };
}

export function isMarketHoliday(date) {
  return [0, 6].includes(new Date(date).getUTCDay()) || holidays.has(date);
}

// Cộng từ ngày sau mốc ngân sách, hoặc từ ngày kích hoạt nếu bắt đầu muộn hơn.
function contributions(settings, from, through) {
  const start = settings.budgetStartDate;
  if (!start || through < start) return 0;
  const count = start > from ? daysBetween(start, through) + 1 : daysBetween(from, through);
  return count * settings.dailyBudget;
}

// Ngân sách tại ngày gốc đã bao gồm phần góp hôm đó. Chỉ tính thêm từ hôm sau.
// Tách riêng khỏi tài sản. Khi có giao dịch đúng mã và ngày thì dùng duy nhất sổ mua.
export function spendingPlan({ settings, transactions }, asOf = today()) {
  const plan = settings.purchasePlan;
  if (!plan || asOf < plan.date) return null;
  if (!validDate(asOf)) throw new Error('Ngày tính ngân sách không hợp lệ.');
  const rows = transactions.filter(row => row.ngay >= plan.date && row.ngay <= asOf);
  const recorded = rows.some(row => row.ngay === plan.date && row.ma === plan.symbol);
  const skipped = !recorded && plan.skipped === true;
  const estimate = recorded || skipped ? null : estimateOddLot(plan.budget, plan.offer.levels, plan.feePercent);
  const tomorrow = new Date(Date.parse(asOf) + dayMs).toISOString().slice(0, 10);
  const daily = contributions(settings, asOf, tomorrow);
  const session = nextSession(asOf);
  const pending = rows.some(row => row.tong_tien == null);
  const balance = plan.budget + contributions(settings, plan.date, asOf) + rows.reduce((sum, row) => sum + row.von_nop - row.tong_tien, 0);
  const reserved = estimate?.total ?? 0;
  const remaining = balance - reserved;
  const sessionBudget = session ? remaining + contributions(settings, asOf, session.date) : null;
  if (![balance, remaining, remaining + daily, sessionBudget ?? 0].every(Number.isSafeInteger)) throw new Error('Ngân sách quá lớn để tính chính xác.');
  return { recorded, skipped, estimate, daily, tomorrow, session, sessionBudget: pending ? null : sessionBudget, remaining: pending ? null : remaining,
    available: pending ? null : asOf === plan.date ? balance : remaining };
}
