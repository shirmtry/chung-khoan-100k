import { today } from './portfolio.mjs';
import { isMarketHoliday } from './buying-power.mjs';

export const PRICE_REFRESH_INTERVAL = 60000;
const marketTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// Giờ khớp lệnh cổ phiếu HOSE, gồm phiên ATC 14:30–14:45.
export function marketSession(now = new Date()) {
  const date = today(now);
  const [hour, minute] = marketTime.format(now).split(':').map(Number);
  const minutes = hour * 60 + minute;
  let phase, label;
  if (isMarketHoliday(date)) { phase = 'holiday'; label = 'Sàn nghỉ · Tạm dừng tự lấy giá'; }
  else if (minutes < 540) { phase = 'before-open'; label = 'Chưa mở cửa · Tự lấy giá từ 09:00'; }
  else if (minutes < 690) { phase = 'morning'; label = 'Phiên sáng · Tự lấy giá mỗi 60 giây'; }
  else if (minutes < 780) { phase = 'lunch'; label = 'Nghỉ trưa · Tự lấy giá lại lúc 13:00'; }
  else if (minutes < 870) { phase = 'afternoon'; label = 'Phiên chiều · Tự lấy giá mỗi 60 giây'; }
  else if (minutes < 885) { phase = 'atc'; label = 'Phiên đóng cửa ATC đến 14:45 · Tự lấy giá mỗi 60 giây'; }
  else { phase = 'closed'; label = 'Đã đóng cửa · Tạm dừng tự lấy giá'; }
  return { date, minutes, phase, label, isOpen: ['morning', 'afternoon', 'atc'].includes(phase) };
}

export function shouldAutoRefreshPrices(lastRefresh = 0, now = new Date()) {
  if (now.getTime() - lastRefresh < PRICE_REFRESH_INTERVAL) return false;
  const session = marketSession(now);
  if (session.isOpen) return true;
  // Trang đang mở qua giờ đóng cửa được lấy thêm đúng một lần để chốt giá.
  const openedAt = Date.parse(`${session.date}T09:00:00+07:00`);
  const closedAt = Date.parse(`${session.date}T14:45:00+07:00`);
  return session.phase === 'closed' && lastRefresh >= openedAt && lastRefresh < closedAt;
}

export function shouldSaveClosingPrices(now = new Date()) {
  return marketSession(now).phase === 'closed';
}
