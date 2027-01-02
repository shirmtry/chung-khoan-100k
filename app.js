import { calculatePortfolio, stateFromFiles, validateState, defaultContribution as suggestedContribution, toCSV, parseCSV, TRANSACTION_HEADERS, money, percent, today, roundMoney } from './lib/portfolio.mjs';
import { fetchSnapshotPrices, fetchOddLotOffers, applyMarketQuotes, marketSymbols } from './lib/market-prices.mjs';
import { estimateOddLot, spendingPlan, isMarketHoliday, nextSession } from './lib/buying-power.mjs';
import { marketSession, shouldAutoRefreshPrices, PRICE_REFRESH_INTERVAL } from './lib/market-session.mjs';

const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const icon = (name, className = '') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const signedMoney = value => `${value > 0 ? '+' : ''}${money(value)}`;
const signedPercent = value => `${value > 0 ? '+' : ''}${percent(value)}`;
const direction = value => value < 0 ? 'negative' : value > 0 ? 'positive' : '';
const estimateBadge = estimated => estimated ? '<small class="cost-estimate-badge">Ước tính</small>' : '';
let state, portfolio, isLocal = false, saving = false, currentView = 'overview', pendingImport, transactionFromQuick = false;
let renderedDate;
let updatingPrices = false, quoteStatus = '';
let offers = new Map(), offersError = false, selectedSymbol, budgetEdited = false, feeEdited = false;
let lastRefresh = 0, watchQuote = null, funds;
const dong = value => value == null ? '—' : `${money(value)} đ`;
const shortDate = date => date.split('-').reverse().join('/');
const fillDetails = result => result.fills.map(fill => `${fill.quantity} × ${money(fill.price)} đ`).join(' + ') || '0 CP';
const quoteTime = value => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', timeStyle: 'medium' }).format(new Date(value));
const fullQuoteTime = value => `${shortDate(today(new Date(value)))} ${quoteTime(value)}`;
const defaultBuySymbol = () => state.settings.buyingPreview?.symbol ?? state.settings.purchasePlan?.symbol;
const savedOffers = () => {
  const preview = state.settings.buyingPreview;
  return preview ? new Map([[preview.symbol, { ...preview.offer, saved: true }]]) : new Map();
};

function toast(message, error = false) {
  const item = document.createElement('div');
  item.className = `toast${error ? ' error' : ''}`; item.textContent = message;
  $('#toast-region').append(item);
  setTimeout(() => item.remove(), error ? 10000 : 6000);
}

async function jsonRequest(url, options = {}) {
  const response = await fetch(url, { cache: 'no-store', ...options });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Không thể đọc dữ liệu.');
  return result;
}

async function loadData(notify = false) {
  try {
    const localHost = ['127.0.0.1', 'localhost'].includes(location.hostname);
    if (localHost) {
      state = await jsonRequest('./api/state');
      isLocal = state.mode === 'local';
    } else {
      const paths = ['data/giao-dich.csv', 'data/gia.csv', 'data/cai-dat.json'];
      const files = await Promise.all(paths.map(async file => {
        const response = await fetch(`${file}?v=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Không đọc được ${file}.`);
        return response.text();
      }));
      state = stateFromFiles(...files); isLocal = false;
    }
    offers = savedOffers(); offersError = false; quoteStatus = ''; watchQuote = null;
    render();
    $('#load-error').hidden = true; $('#dashboard').hidden = false;
    if (!notify && location.hash === '#suc-mua') $('#suc-mua').scrollIntoView();
    if (notify) toast('Đã đọc lại dữ liệu từ file.');
    if (state.settings.autoPrices) void refreshMarketPrices();
  } catch (error) {
    const message = location.protocol === 'file:' ? 'Hãy mở MO-DASHBOARD.bat trong thư mục dự án để chạy dashboard và lưu dữ liệu. Trình duyệt không đọc CSV khi mở trực tiếp index.html.' : error.message;
    $('#load-error').textContent = `Chưa thể mở dữ liệu. ${message}`;
    $('#load-error').hidden = false;
    $('#save-status').innerHTML = '<i></i>Cần kiểm tra dữ liệu';
    if (notify) toast(message, true);
  } finally { $('#loading').hidden = true; }
}

function render() {
  renderedDate = today();
  portfolio = calculatePortfolio(state, renderedDate);
  funds = spendingPlan(state, renderedDate);
  const { totals: t, holdings } = portfolio;
  const hasEstimates = t.estimatedCostCount > 0;
  const values = {
    'stat-market': money(t.marketValue), 'stat-net': `${money(t.netValue)} đ`,
    'stat-cost': money(t.cost), 'stat-profit': signedMoney(t.netProfit),
    'stat-roi': signedPercent(t.roi), 'stat-quantity': `${money(t.quantity)} cổ phiếu`,
    'stat-capital': `${money(t.capital)} đ`, 'stat-cash': `${money(t.cash)} đ`,
    'sidebar-budget': `${money(state.settings.dailyBudget)} <small>đ / ngày</small>`,
    'budget-description': state.settings.budgetStartDate ? `${money(state.settings.dailyBudget)}đ mỗi ngày · ${t.dailyDays} ngày từ ${state.settings.budgetStartDate.split('-').reverse().join('/')}` : `Ngân sách ${money(state.settings.dailyBudget)}đ / ngày mua mới`,
    'holdings-count': `${holdings.length} mã`, 'nav-count': String(t.purchaseCount),
    'ledger-purchases': String(t.purchaseCount), 'ledger-cost': `${money(t.cost)} đ`,
    'ledger-budget': `${money(state.settings.dailyBudget)} đ`,
    'stat-cost-label': hasEstimates ? 'Vốn đã mua · Tạm tính' : 'Tổng tiền đã đầu tư',
    'stat-profit-label': hasEstimates ? 'Lãi / lỗ ròng · Tạm tính' : 'Lãi / lỗ ròng',
    'cash-label': hasEstimates ? 'Còn theo ngân sách · Tạm tính' : 'Còn theo ngân sách',
    'fee-footer': `Khấu trừ bán dự tính: ${percent(state.settings.sellDeductionRate)} · Có thể chỉnh trong cài đặt`
  };
  for (const [id, value] of Object.entries(values)) {
    if (id === 'sidebar-budget') $(`#${id}`).innerHTML = value;
    else $(`#${id}`).textContent = value;
  }
  $('#stat-purchases').innerHTML = `${String(t.purchaseCount).padStart(2, '0')} <small>lần</small>`;
  $('#profit-container').className = `stat-value ${direction(t.netProfit)}`;
  $('#stat-roi').className = `return-tag ${direction(t.roi)}`;
  $('#stat-cash').classList.toggle('negative', t.cash < 0);
  $('#stat-capital').title = `${money(t.manualCapital)}đ vốn theo sổ + ${money(t.dailyCapital)}đ ngân sách tự cộng (${t.dailyDays} ngày). Vốn đầu kỳ có thể sửa trong Sổ giao dịch.`;
  $('#stat-cash').title = 'Vốn theo sổ cộng ngân sách mỗi ngày, trừ tổng tiền đã mua. Đây là số dư theo dữ liệu nhập, không phải số dư xác nhận từ công ty chứng khoán.';
  const incomplete = t.pendingCostCount > 0 || t.pendingPriceCount > 0;
  $('#incomplete-notice').hidden = !incomplete;
  const missingCosts = [...new Set(state.transactions.filter(row => row.tong_tien == null).map(row => row.ma))];
  $('#incomplete-description').textContent = `Cần bổ sung ${[t.pendingCostCount ? `tiền mua gồm phí của ${missingCosts.join(', ')}` : '', t.pendingPriceCount ? `giá mới nhất cho ${t.pendingPriceCount} mã` : ''].filter(Boolean).join(' và ')}. Các tổng chưa đủ dữ liệu hiển thị “—”.`;
  $('#estimated-notice').hidden = !hasEstimates;
  const estimatedSymbols = [...new Set(state.transactions.filter(row => row.uoc_tinh).map(row => row.ma))];
  $('#estimated-description').textContent = `Giá vốn ${estimatedSymbols.join(', ')} đang dùng số ước tính từ giá tham khảo cộng phí giả định. Tổng vốn, lãi/lỗ và số dư ngân sách có sử dụng các số ước tính này. Sửa lại khi có tổng tiền thực trả.`;
  $('#cost-basis').textContent = hasEstimates ? 'Có vốn ước tính · Đã gồm phí mua' : 'Đã gồm phí mua';
  $('#complete-data').hidden = !isLocal;
  $('#public-notice').hidden = isLocal;
  const repository = state.settings.repository;
  $('#repo-link').href = `https://github.com/${repository}`;
  $('#edit-online-link').href = `https://github.com/${repository}/edit/main/data/giao-dich.csv`;
  $('#sync-button').innerHTML = isLocal ? `${icon('sync')}<span>Đồng bộ GitHub</span>` : `${icon('github')}<span>Mở GitHub</span>`;
  renderMarketStatus();
  const marketPrices = state.prices.filter(row => row.nguon);
  const sources = [...new Set(marketPrices.map(row => row.nguon))].join(' / ');
  const lastFetch = marketPrices.map(row => row.lay_luc).filter(Boolean).sort().at(-1);
  $('#quote-status').textContent = quoteStatus || (lastFetch ? `${sources} · Lấy lúc ${new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(lastFetch))}` : 'Chưa lấy giá tự động');
  $('#price-source-badge').innerHTML = `<i></i>${marketPrices.length ? `Giá ${escapeHTML(sources)}` : 'Giá nhập tay'}`;
  $('#save-status').innerHTML = isLocal ? `<i></i>${state.git?.dirty ? 'Đã lưu máy · Chưa đồng bộ' : 'Đã lưu trên máy'}` : '<i></i>Bản công khai · Chỉ xem';
  $('#save-status').classList.toggle('unsynced', Boolean(isLocal && state.git?.dirty));
  $('.quick-row').hidden = !isLocal; $('#import-transactions').hidden = !isLocal;
  $('#ticker-options').innerHTML = state.prices.map(row => `<option value="${escapeHTML(row.ma)}"></option>`).join('');
  $('#quick-date').value ||= today(); updateQuickContribution();
  $('#today-label').textContent = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  renderBoard(); renderHoldings(); renderComparison(); renderAllocation(); renderLedger();
}

function renderMarketStatus() {
  if (!state) return;
  const label = state.settings.autoPrices ? marketSession().label : 'Đã tắt tự lấy giá · Dùng giá đang lưu';
  $('#price-hint').textContent = `${label} · Giờ Việt Nam · Giá có thể trễ`;
  $('#market-session-status').textContent = `${label} · Giờ Việt Nam`;
}

function boardPrice(symbol) {
  const price = state.prices.find(row => row.ma === symbol);
  return watchQuote?.ma === symbol && watchQuote.lay_luc > (price?.lay_luc ?? '') && !portfolio.holdings.some(h => h.symbol === symbol) ? watchQuote : price;
}

function renderBoard() {
  const plan = state.settings.purchasePlan;
  const preview = state.settings.buyingPreview;
  $('#suc-mua').hidden = !funds && !preview;
  if (!funds && !preview) return;
  $('#buy-intent').hidden = !preview?.requestedDate;
  $('#buy-intent').textContent = preview?.requestedDate
    ? `Dự định mua thêm ${preview.symbol} · ${dong(preview.budget)} · Ghi ngày ${shortDate(preview.requestedDate)} · Phiên dự kiến ${shortDate(preview.sessionDate)}. Chờ bạn đặt lệnh và ghi số đã khớp.`
    : '';
  const focus = defaultBuySymbol();
  const symbols = [focus, ...marketSymbols(state).filter(symbol => symbol !== focus)];
  if (!symbols.includes(selectedSymbol)) { selectedSymbol = focus; $('#buy-price').value = ''; }
  const container = $('#quote-tiles');
  if (container.dataset.codes !== symbols.join(',')) {
    container.dataset.codes = symbols.join(',');
    container.innerHTML = symbols.map(symbol => `<button type="button" data-quote="${symbol}"><b>${symbol}</b><strong></strong><small></small><span class="quote-held"></span></button>`).join('');
  }
  for (const tile of container.children) {
    const symbol = tile.dataset.quote;
    const row = boardPrice(symbol);
    const offer = offers.get(symbol)?.levels[0];
    const held = portfolio.holdings.find(item => item.symbol === symbol);
    const source = row.nguon || 'Giá nhập tay';
    const time = row.lay_luc ? ` · ${shortDate(today(new Date(row.lay_luc)))} ${quoteTime(row.lay_luc)}` : '';
    tile.title = `${state.settings.companies[symbol]?.name || symbol} · ${held ? money(held.quantity) + ' CP đang giữ' : 'Đang theo dõi'} · ${source}${time}`;
    tile.setAttribute('aria-pressed', symbol === selectedSymbol);
    $('strong', tile).textContent = dong(row.gia);
    $('small', tile).textContent = offer ? `Chào bán ${money(offer.price)} × ${money(offer.volume)}` : 'Chào bán —';
    $('.quote-held', tile).textContent = held ? `Đang giữ ${money(held.quantity)} CP` : 'Chưa ghi nhận mua';
  }
  const selected = boardPrice(selectedSymbol), book = offers.get(selectedSymbol);
  const session = selected.cap_nhat ? ` · phiên ${shortDate(selected.cap_nhat)}` : '';
  const quote = selected.lay_luc ? `${selected.nguon} lấy ${fullQuoteTime(selected.lay_luc)}${session}` : 'giá lưu trong sổ';
  const bookStatus = book ? `${book.saved ? 'Bảng lô lẻ lưu' : 'Lô lẻ'} VPS lấy ${fullQuoteTime(book.fetchedAt)} · không có ngày phiên${offersError ? ' · chưa lấy được bảng mới' : ''}` : offersError ? 'Chưa lấy được bảng lô lẻ' : updatingPrices ? 'Đang lấy giá lô lẻ…' : 'Chưa có giá lô lẻ';
  $('#board-status').textContent = `${selectedSymbol} · Giá khớp ${quote} · ${bookStatus}${quoteStatus ? ' · ' + quoteStatus : ''}`;
  const held = portfolio.holdings.find(item => item.symbol === selectedSymbol);
  $('#selected-holding').textContent = `${selectedSymbol} đang giữ: ${money(held?.quantity ?? 0)} CP theo sổ. Ghi lần mua đã khớp để cộng số cổ.`;
  $('#record-selected').hidden = !isLocal;
  $('#record-selected').textContent = `Ghi lần mua ${selectedSymbol}`;
  $('#record-selected-online').hidden = isLocal;
  $('#record-selected-online').href = $('#edit-online-link').href;
  const nextTradingSession = funds?.session ?? nextSession(renderedDate);
  $('#offer-note').textContent = isMarketHoliday(renderedDate) ? `${shortDate(renderedDate)} · Sàn nghỉ. ${nextTradingSession ? `Phiên kế tiếp ${shortDate(nextTradingSession.date)}. ` : ''}Giá tham khảo.` : 'Chọn mã để tính theo tối đa 3 mức chào bán.';
  if (!budgetEdited) $('#buy-budget').value = preview ? money(preview.budget) : funds.available == null ? '' : money(Math.max(0, funds.available));
  if (!feeEdited) $('#buy-fee').value = String(preview?.feePercent ?? plan.feePercent).replace('.', ',');
  $('#buy-price').placeholder = book?.levels.length ? money(book.levels[0].price) : 'Nhập giá';
  renderEstimate();

  $('.saved-plan').hidden = !funds;
  if (!funds) return;
  const { estimate, remaining, daily, skipped, tomorrow, session: next, sessionBudget } = funds;
  const origin = `${plan.symbol} · ${shortDate(plan.date)}`;
  $('#plan-summary').textContent = estimate ? `Kế hoạch đã lưu · ${estimate.quantity} ${origin} · ${dong(estimate.total)} gồm phí dự tính`
    : skipped ? `Đã bỏ qua · ${origin}` : `Đã ghi vào sổ · ${origin}`;
  $('#plan-basis').textContent = estimate
    ? `VPS lúc ${quoteTime(plan.offer.fetchedAt)} · ${fillDetails(estimate)} + ${money(estimate.fee)} đ phí. Chưa xác nhận khớp lệnh.`
    : skipped ? 'Giữ lại toàn bộ ngân sách chưa chi.' : 'Dùng số tiền thực trả trong sổ, đã bỏ khoản dự tính.';
  $('#plan-rollover').textContent = remaining == null ? 'Cần bổ sung tiền mua thực tế từ ngày lập kế hoạch để tính số dư.'
    : `${estimate ? 'Dư theo kế hoạch' : 'Dư chuyển tiếp'} ${dong(remaining)} · Ngày ${shortDate(tomorrow)} có ${dong(remaining + daily)}` +
      (next && next.days > 1 ? ` · Phiên ${shortDate(next.date)} dự kiến ${dong(sessionBudget)}` : '');
  $('#plan-actions').hidden = !isLocal || funds.recorded;
  $('#skip-plan').textContent = skipped ? 'Dùng lại dự tính' : 'Không khớp';
}

function readDong(input) {
  const value = input.value.trim();
  if (!/^(?:[0-9]+|[0-9]{1,3}(?:[.][0-9]{3})+)$/.test(value)) throw new Error('Nhập số nguyên đồng, ví dụ 200.000.');
  return Number(value.replaceAll('.', ''));
}

function renderEstimate() {
  const price = $('#buy-price'), fee = $('#buy-fee').value.trim().replace(',', '.');
  const book = offers.get(selectedSymbol);
  let result, detail;
  try {
    if (!/^[0-9]+(?:[.][0-9]{1,4})?$/.test(fee)) throw new Error('Nhập phí mua theo %, ví dụ 0,08.');
    const levels = price.value ? [{ price: readDong(price), volume: 99 }] : book?.levels;
    result = estimateOddLot(readDong($('#buy-budget')), levels, Number(fee));
    if (!result) detail = book ? 'Chưa có bên bán lô lẻ. Nhập giá thử để tính.' : 'Chưa có giá bán lô lẻ. Nhập giá thử hoặc làm mới giá.';
    else if (!result.quantity) detail = `Ngân sách chưa đủ mua 1 cổ phiếu ${selectedSymbol} ở mức giá này.`;
    else {
      detail = (price.value ? 'Theo giá thử' : book.saved ? 'Theo bảng bán lô lẻ đã lưu' : 'Theo bên bán lô lẻ') + ` · ${fillDetails(result)} + ${money(result.fee)} đ phí giả định · Tối đa 99 CP/lệnh.`;
    }
  } catch (error) { detail = error.message; }
  $('#estimate-label').textContent = price.value ? `Tính thử ${selectedSymbol} theo giá nhập` : `Tính thử ${selectedSymbol} theo bên bán lô lẻ`;
  $('#buy-quantity').textContent = result ? `${result.quantity} ${selectedSymbol}` : '—';
  $('#buy-total').textContent = dong(result?.total);
  $('#buy-left').textContent = dong(result?.remainder);
  $('#buy-tomorrow').textContent = result ? dong(result.remainder + (funds?.daily ?? state.settings.dailyBudget)) : '—';
  $('#buy-detail').textContent = detail;
  $('#reset-buy').hidden = !budgetEdited && !feeEdited && !price.value && selectedSymbol === defaultBuySymbol();
}

function renderHoldings() {
  const { holdings, totals: t } = portfolio;
  $('#summary-quantity').textContent = money(t.quantity);
  $('#summary-symbol-count').textContent = String(holdings.length);
  $('#holdings-summary-list').innerHTML = holdings.length ? holdings.map(item => `<div class="holding-chip"><strong>${escapeHTML(item.symbol)}</strong><span>${money(item.quantity)} CP</span></div>`).join('') : '<p>Chưa có lần mua nào được ghi vào sổ.</p>';
  $('#holdings-body').innerHTML = holdings.length ? holdings.map(item => {
    const e = escapeHTML;
    const priceCell = isLocal ? `<input class="price-input" data-price="${e(item.symbol)}" type="number" min="1" step="1" value="${item.price ?? ''}" placeholder="Chưa nhập" aria-label="Giá mới nhất ${e(item.symbol)}" title="${item.updatedAt ? `Cập nhật ${e(item.updatedAt)}` : 'Giá nhập tay, chưa có ngày báo giá'}. Nhập giá theo đồng, Enter để lưu.">` : `<span class="price-static" title="${item.updatedAt ? `Cập nhật ${e(item.updatedAt)}` : item.source ? `Nguồn ${e(item.source)}; chỉ có thời điểm lấy, chưa xác nhận ngày phiên` : 'Giá nhập tay; chưa có ngày báo giá'}">${money(item.price)}</span>`;
    return `<tr><td><div class="holding-identity"><div class="ticker-logo" style="--ticker-color:${item.color}">${e(item.symbol)}</div><div><strong>${e(item.symbol)}</strong><small>${e(item.name)}</small></div></div></td><td class="numeric">${money(item.quantity)}</td><td class="numeric" title="Giá vốn bình quân ${money(item.averageCost)}đ / cổ phiếu${item.estimatedCostCount ? ' · Có sử dụng vốn ước tính' : ''}">${money(item.cost)}${estimateBadge(item.estimatedCostCount)}</td><td class="numeric">${priceCell}</td><td class="numeric">${money(item.marketValue)}</td><td class="numeric" title="Khấu trừ dự tính ${percent(state.settings.sellDeductionRate)}">${money(item.netValue)}</td><td class="numeric ${direction(item.netProfit)}">${signedMoney(item.netProfit)}</td><td class="numeric"><span class="pnl-badge ${direction(item.roi)}">${signedPercent(item.roi)}</span></td><td class="numeric weight-cell"><span>${percent(item.weight, 1)}</span><span class="weight-track"><i style="width:${item.weight * 100}%"></i></span></td></tr>`;
  }).join('') : '<tr><td colspan="9" class="empty-state">Danh mục đang trống. Thêm lần mua đầu tiên để bắt đầu.</td></tr>';
  $('#holdings-footer').innerHTML = `<tr><td>TỔNG DANH MỤC${estimateBadge(t.estimatedCostCount)}</td><td class="numeric">${money(t.quantity)}</td><td class="numeric">${money(t.cost)}</td><td></td><td class="numeric">${money(t.marketValue)}</td><td class="numeric">${money(t.netValue)}</td><td class="numeric ${direction(t.netProfit)}">${signedMoney(t.netProfit)}</td><td class="numeric ${direction(t.roi)}">${signedPercent(t.roi)}</td><td class="numeric">${percent(t.marketValue == null ? null : t.marketValue ? 1 : 0, 1)}</td></tr>`;
}

function renderComparison() {
  const holdings = portfolio.holdings;
  if (!holdings.length) { $('#comparison-chart').innerHTML = '<div class="empty-state">Biểu đồ sẽ xuất hiện khi có giao dịch.</div>'; return; }
  const width = Math.max(460, holdings.length * 90 + 65), height = 202, left = 52, bottom = 169, chartHeight = 141;
  const maximum = Math.max(...holdings.flatMap(item => [item.cost ?? 0, item.marketValue ?? 0]), 1);
  const magnitude = 10 ** Math.floor(Math.log10(maximum));
  const maximumTick = Math.ceil(maximum / magnitude) * magnitude;
  let svg = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Vốn và giá trị hiện tại theo từng mã, đơn vị đồng">`;
  for (let i = 0; i <= 4; i++) {
    const y = bottom - chartHeight * i / 4;
    const value = maximumTick * i / 4;
    const label = value >= 1e9 ? `${Number((value / 1e9).toFixed(1))}tỷ` : value >= 1e6 ? `${Number((value / 1e6).toFixed(1))}tr` : value >= 1000 ? `${Number((value / 1000).toFixed(1))}k` : money(value);
    svg += `<line x1="${left}" y1="${y}" x2="${width - 10}" y2="${y}" stroke="#edf0e6" stroke-width="1" ${i ? 'stroke-dasharray="3 5"' : ''}/><text x="${left - 13}" y="${y + 3}" text-anchor="end" fill="#a4ad98" font-size="8">${label}</text>`;
  }
  const slot = (width - left - 10) / holdings.length;
  holdings.forEach((item, index) => {
    const center = left + slot * (index + .5), barWidth = Math.min(28, slot / 4), gap = 5;
    const costHeight = item.cost / maximumTick * chartHeight, marketHeight = item.marketValue / maximumTick * chartHeight;
    if (item.cost != null) svg += `<rect x="${center - barWidth - gap / 2}" y="${bottom - costHeight}" width="${barWidth}" height="${costHeight}" rx="4" fill="#e4e9db"><title>${escapeHTML(item.symbol)}: vốn ${money(item.cost)}đ${item.estimatedCostCount ? ' (ước tính)' : ''}</title></rect>`;
    if (item.marketValue != null) svg += `<rect x="${center + gap / 2}" y="${bottom - marketHeight}" width="${barWidth}" height="${marketHeight}" rx="4" fill="#3b6a56"><title>${escapeHTML(item.symbol)}: giá trị hiện tại ${money(item.marketValue)}đ</title></rect>`;
    if (item.cost == null || item.marketValue == null) svg += `<text x="${center}" y="${bottom - Math.max(costHeight, marketHeight) - 8}" text-anchor="middle" fill="#986b3c" font-size="8">Chưa đủ giá</text>`;
    svg += `<text x="${center}" y="191" text-anchor="middle" fill="#718264" font-size="9" font-weight="500">${escapeHTML(item.symbol)}</text>`;
  });
  $('#comparison-chart').innerHTML = `${svg}</svg>`;
  if (holdings.length > 7) { $('#comparison-chart').style.overflowX = 'auto'; $('#comparison-chart svg').style.minWidth = `${width}px`; }
}

function renderAllocation() {
  const { holdings, totals } = portfolio;
  if (totals.marketValue == null) {
    $('#allocation-chart').innerHTML = '<div class="empty-state">Bổ sung giá mới nhất để tính tỷ trọng.</div>';
    $('#allocation-legend').innerHTML = holdings.map(item => `<div class="allocation-legend-row"><i style="background:${item.color}"></i><span>${escapeHTML(item.symbol)}</span><small>${money(item.quantity)} cổ phiếu</small><b>—</b></div>`).join('');
    return;
  }
  const radius = 61, circumference = 2 * Math.PI * radius;
  let offset = 0;
  const arcs = holdings.map(item => {
    const length = item.weight * circumference, visible = Math.max(0, length - 5);
    const arc = `<circle cx="102.5" cy="82.5" r="${radius}" fill="none" stroke="${item.color}" stroke-width="17" stroke-dasharray="${visible} ${circumference - visible}" stroke-dashoffset="${-offset}" stroke-linecap="round"><title>${escapeHTML(item.symbol)}: ${percent(item.weight, 1)}</title></circle>`;
    offset += length; return arc;
  }).join('');
  $('#allocation-chart').innerHTML = `<div class="allocation-chart-wrap"><svg viewBox="0 0 205 165" role="img" aria-label="Tỷ trọng ${holdings.map(item => `${escapeHTML(item.symbol)} ${percent(item.weight, 1)}`).join(', ')}"><circle cx="102.5" cy="82.5" r="${radius}" fill="none" stroke="#eff2e9" stroke-width="17"/>${arcs}</svg><div class="donut-center"><strong>${holdings.length.toString().padStart(2, '0')}</strong><span>mã cổ phiếu</span></div></div>`;
  $('#allocation-legend').innerHTML = holdings.map(item => `<div class="allocation-legend-row"><i style="background:${item.color}"></i><span>${escapeHTML(item.symbol)}</span><small>${escapeHTML(item.name)}</small><b>${percent(item.weight, 1)}</b></div>`).join('') || '<span class="muted">Chưa có tài sản</span>';
}

function renderLedger() {
  const query = $('#transaction-search').value.trim().toLowerCase();
  const records = state.transactions.map((row, index) => ({ ...row, index })).reverse().filter(row => `${row.ma} ${row.ghi_chu} ${row.ngay}`.toLowerCase().includes(query));
  $('#ledger-filter-count').textContent = `${records.length} / ${state.transactions.length} lần mua`;
  $('#ledger-body').innerHTML = records.map(row => {
    const date = row.ngay ? row.ngay.split('-').reverse().join('/') : '<span class="opening-badge">Đầu kỳ</span>';
    const actions = isLocal ? `<span class="row-actions"><button type="button" class="icon-button" data-edit="${row.index}" title="Sửa lần mua ${escapeHTML(row.ma)}" aria-label="Sửa lần mua ${escapeHTML(row.ma)}">${icon('edit')}</button><button type="button" class="icon-button delete" data-delete="${row.index}" title="Xóa lần mua ${escapeHTML(row.ma)}" aria-label="Xóa lần mua ${escapeHTML(row.ma)}">${icon('trash')}</button></span>` : '<span class="muted">—</span>';
    return `<tr><td>${date}</td><td><strong class="ledger-ticker">${escapeHTML(row.ma)}</strong></td><td class="numeric">${money(row.so_luong)}</td><td class="numeric">${money(row.tong_tien)}${estimateBadge(row.uoc_tinh)}</td><td class="numeric">${money(row.von_nop)}</td><td class="ledger-note" title="${escapeHTML(row.ghi_chu)}">${escapeHTML(row.ghi_chu) || '—'}</td><td class="numeric">${actions}</td></tr>`;
  }).join('') || '<tr><td class="empty-state" colspan="7">Chưa có lần mua phù hợp.</td></tr>';
}

function setView(view) {
  currentView = view;
  $$('[data-section]').forEach(section => { section.hidden = section.dataset.section !== view; });
  $$('[data-view]').forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
  });
  $('#page-breadcrumb').textContent = view === 'overview' ? 'Tổng quan' : 'Sổ giao dịch';
  $('#page-title').innerHTML = view === 'overview' ? 'Chậm mà chắc<span>.</span>' : 'Góp thêm mỗi ngày<span>.</span>';
  $('#page-description').textContent = view === 'overview' ? 'Một khoản nhỏ mỗi ngày. Một tương lai rộng mở.' : 'Mọi lần mua đều là một bước trên hành trình của bạn.';
  closeSidebar();
}

function closeSidebar() { $('#sidebar').classList.remove('open'); $('#sidebar-backdrop').hidden = true; $('#mobile-menu').setAttribute('aria-expanded', 'false'); }
function showDialog(id) { $(id).showModal(); }
function requireLocal() {
  if (isLocal) return true;
  toast('Bản công khai chỉ xem. Chạy MO-DASHBOARD.bat trên máy để sửa và đồng bộ, hoặc sửa CSV trên GitHub.');
  return false;
}

async function persist(next, message) {
  if (!requireLocal()) return false;
  if (saving) throw new Error('Đang lưu thay đổi trước. Vui lòng chờ một chút.');
  const valid = validateState(next);
  saving = true;
  $('#save-status').innerHTML = '<i></i>Đang lưu vào CSV…';
  try {
    state = await jsonRequest('./api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...valid, revision: state.revision }) });
    render(); if (message) toast(message); return true;
  } catch (error) {
    $('#save-status').innerHTML = '<i></i>Chưa lưu thay đổi';
    throw error;
  } finally { saving = false; }
}

function defaultContribution(date) { return suggestedContribution(state, date); }
function updateQuickContribution() { if (state) $('#quick-capital').value = defaultContribution($('#quick-date').value); }

function openTransaction(index = null, draft = null) {
  if (!state) return;
  if (!requireLocal()) { showDialog('#help-dialog'); return; }
  const form = $('#transaction-form');
  transactionFromQuick = index == null && draft?.so_luong != null;
  form.reset(); $('#transaction-error').hidden = true;
  form.elements.index.value = index ?? '';
  $('#transaction-title').textContent = index == null ? 'Ghi lần mua mới' : 'Sửa lần mua';
  const row = index == null ? { ngay: today(), von_nop: defaultContribution(today()), ...draft } : state.transactions[index];
  for (const key of TRANSACTION_HEADERS) {
    if (key === 'uoc_tinh') form.elements[key].checked = row[key] === true;
    else if (row[key] != null) form.elements[key].value = row[key];
  }
  form.elements.gia.value = state.prices.find(price => price.ma === String(row.ma).toUpperCase())?.gia ?? '';
  showDialog('#transaction-dialog');
}

function formError(id, error) { $(id).textContent = error.message; $(id).hidden = false; }

function openPrices() {
  if (!state) return;
  $('#price-error').hidden = true;
  $('#price-rows').innerHTML = state.prices.map(row => `<label class="price-editor-row"><span><strong>${escapeHTML(row.ma)}</strong><small>${row.cap_nhat ? `Cập nhật ${escapeHTML(row.cap_nhat.split('-').reverse().join('/'))}` : row.nguon ? `Nguồn ${escapeHTML(row.nguon)} · Không có ngày phiên` : 'Chưa có ngày báo giá'}</small></span><input name="${escapeHTML(row.ma)}" aria-label="Giá ${escapeHTML(row.ma)}" type="number" min="1" step="1" value="${row.gia ?? ''}" placeholder="Chưa nhập" ${isLocal ? '' : 'readonly'}></label>`).join('');
  $('#price-save').hidden = !isLocal || !state.prices.length;
  $('#price-online-link').hidden = isLocal;
  $('#price-online-link').href = `https://github.com/${state.settings.repository}/edit/main/data/gia.csv`;
  $('#price-description').textContent = isLocal ? 'Nhập giá theo đồng / cổ phiếu, ví dụ 31550. Lưu để tính lại danh mục. Có thể để trống giá chưa biết.' : 'Để lưu giá vào danh mục, mở bản trên máy bằng MO-DASHBOARD.bat hoặc sửa bảng giá trên GitHub.';
  showDialog('#price-dialog');
}

async function refreshMarketPrices(notify = false) {
  if (!state || saving || updatingPrices || document.querySelector('dialog[open]')) return;
  if (!notify && (!state.settings.autoPrices || !shouldAutoRefreshPrices(lastRefresh))) return;
  updatingPrices = true;
  const button = $('#fetch-prices'), previous = state;
  const symbols = marketSymbols(state);
  lastRefresh = Date.now();
  button.disabled = $('#refresh-board').disabled = true;
  $('#quote-status').textContent = 'Đang lấy giá thị trường…';
  // Hai nguồn độc lập. Không thay giá lô lẻ bằng giá khớp thường nếu bảng bán bị lỗi.
  const orderBook = state.settings.purchasePlan || state.settings.buyingPreview ? fetchOddLotOffers(symbols).catch(() => null) : null;
  try {
    let errors;
    if (isLocal) {
      saving = true;
      const result = await jsonRequest('./api/prices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision }) });
      state = result; errors = result.quoteErrors || [];
      // Nếu máy chỉ cập nhật mã đang giữ, bổ sung giá hiển thị cho mã theo dõi, không ghi vào sổ.
      const watch = state.settings.purchasePlan?.symbol;
      watchQuote = null;
      if (watch && !state.transactions.some(row => row.ma === watch) &&
          state.prices.find(row => row.ma === watch)?.lay_luc === previous.prices.find(row => row.ma === watch)?.lay_luc) {
        const snapshot = await fetchSnapshotPrices([watch]).catch(() => null);
        watchQuote = snapshot?.quotes[0] ?? null;
        if (watchQuote) errors = errors.filter(error => error.symbol !== watch);
        else if (!errors.some(error => error.symbol === watch)) errors.push({ symbol: watch });
      }
    } else {
      const result = await fetchSnapshotPrices(symbols);
      if (!result.quotes.length && symbols.length) throw new Error('Nguồn giá chưa phản hồi.');
      if (state !== previous) return;
      state = applyMarketQuotes(state, result.quotes); errors = result.errors;
    }
    quoteStatus = '';
    render();
    if (errors.length) {
      quoteStatus = `Giữ giá đang lưu cho: ${errors.map(error => error.symbol).join(', ')}. Các mã còn lại đã cập nhật.`;
      $('#quote-status').textContent = quoteStatus;
    }
  } catch (error) {
    quoteStatus = 'Chưa lấy được giá mới · Đang dùng giá lưu gần nhất';
    $('#quote-status').textContent = quoteStatus;
    if (notify) toast(`${quoteStatus}. ${error.message}`, true);
  } finally {
    if (isLocal) saving = false;
    if (orderBook) {
      const result = await orderBook;
      offersError = !result;
      offers = result ?? savedOffers();
    }
    updatingPrices = false;
    button.disabled = $('#refresh-board').disabled = false;
    renderBoard();
    if (notify && !quoteStatus) toast(offersError ? 'Đã lấy giá khớp. Bảng bán lô lẻ chưa phản hồi.' : 'Đã lấy giá thị trường và tính lại danh mục.');
  }
}

function confirmAction(title, description, callback, label = 'Tiếp tục') {
  $('#confirm-title').textContent = title; $('#confirm-description').textContent = description;
  const button = $('#confirm-action'); button.textContent = label; button.disabled = false;
  button.onclick = async () => {
    button.disabled = true;
    try { await callback(); $('#confirm-dialog').close(); }
    catch (error) { toast(error.message, true); }
    finally { button.disabled = false; }
  };
  showDialog('#confirm-dialog');
}

function download(name, source, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF', source], { type: mime }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

$$('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
$$('[data-close]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
$$('dialog').forEach(dialog => dialog.addEventListener('click', event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); } }));
$('#mobile-menu').addEventListener('click', () => { const open = $('#sidebar').classList.toggle('open'); $('#sidebar-backdrop').hidden = !open; $('#mobile-menu').setAttribute('aria-expanded', String(open)); });
$('#sidebar-backdrop').addEventListener('click', closeSidebar);
document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSidebar(); });
$('#open-help').addEventListener('click', () => { closeSidebar(); showDialog('#help-dialog'); });
$('#add-transaction').addEventListener('click', () => openTransaction());
$('#edit-prices').addEventListener('click', openPrices);
$('#fetch-prices').addEventListener('click', () => refreshMarketPrices(true));
$('#refresh-board').addEventListener('click', () => refreshMarketPrices(true));
$('#record-selected').addEventListener('click', () => openTransaction(null, { ma: selectedSymbol }));
$('#quote-tiles').addEventListener('click', event => {
  const button = event.target.closest('[data-quote]');
  if (!button || selectedSymbol === button.dataset.quote) return;
  selectedSymbol = button.dataset.quote;
  $('#buy-price').value = '';
  renderBoard();
});
$('.buy-inputs').addEventListener('input', event => {
  if (event.target.id === 'buy-budget') budgetEdited = true;
  if (event.target.id === 'buy-fee') feeEdited = true;
  renderEstimate();
});
$('#reset-buy').addEventListener('click', () => {
  selectedSymbol = defaultBuySymbol();
  $('#buy-price').value = '';
  budgetEdited = feeEdited = false;
  renderBoard();
});
$('#record-plan').addEventListener('click', () => {
  const { symbol, date } = state.settings.purchasePlan;
  openTransaction(null, { ma: symbol, ngay: date, von_nop: defaultContribution(date) });
});
$('#skip-plan').addEventListener('click', () => {
  if (!isLocal || funds?.recorded) return;
  const { symbol, skipped, date } = state.settings.purchasePlan;
  const action = skipped ? 'Dùng lại dự tính' : 'Bỏ qua lần mua';
  const description = skipped ? 'Tiền dư sẽ tính theo giá và phí đã lưu trong kế hoạch.' : 'Toàn bộ số chưa chi được chuyển tiếp. Sổ giao dịch giữ nguyên.';
  confirmAction(`${action} ${symbol} ngày ${shortDate(date)}?`, description, async () => {
    const next = structuredClone(state);
    next.settings.purchasePlan.skipped = !skipped;
    await persist(next, 'Đã cập nhật số dư chuyển tiếp trên máy.');
  }, action);
});
$('#complete-data').addEventListener('click', () => {
  const index = state.transactions.findIndex(row => row.tong_tien == null);
  if (index >= 0) openTransaction(index); else openPrices();
});
$('#price-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (!requireLocal()) return;
  const fields = new FormData(event.currentTarget), next = structuredClone(state), submit = $('#price-save');
  for (const row of next.prices) {
    const value = fields.get(row.ma), price = value === '' ? null : Number(value);
    if (price !== row.gia) Object.assign(row, { gia: price, cap_nhat: price == null ? '' : today(), nguon: '', lay_luc: '' });
  }
  submit.disabled = true;
  try { if (await persist(next, 'Đã lưu bảng giá và tính lại danh mục.')) $('#price-dialog').close(); }
  catch (error) { formError('#price-error', error); }
  finally { submit.disabled = false; }
});
$('#refresh-data').addEventListener('click', () => { if (!saving) loadData(true); });
$('#transaction-search').addEventListener('input', () => { if (state) renderLedger(); });
$('#quick-date').addEventListener('change', updateQuickContribution);

$('#holdings-body').addEventListener('keydown', event => { if (event.target.matches('[data-price]') && event.key === 'Enter') { event.preventDefault(); event.target.blur(); } });
$('#holdings-body').addEventListener('change', async event => {
  const input = event.target;
  if (!input.matches('[data-price]') || !isLocal) return;
  const row = state.prices.find(price => price.ma === input.dataset.price), value = input.value === '' ? null : Number(input.value);
  if (value === row.gia) return;
  const next = structuredClone(state);
  Object.assign(next.prices.find(price => price.ma === row.ma), { gia: value, cap_nhat: value == null ? '' : today(), nguon: '', lay_luc: '' });
  input.disabled = true;
  try { await persist(next, value == null ? `Đã để trống giá ${row.ma}. Bổ sung sau để tính định giá.` : `Đã cập nhật ${row.ma}: ${money(value)}đ / CP.`); }
  catch (error) { input.value = row.gia ?? ''; input.disabled = false; toast(error.message, true); }
});

$('#transaction-form').elements.ma.addEventListener('input', event => {
  event.target.value = event.target.value.toUpperCase();
  const price = state?.prices.find(row => row.ma === event.target.value.trim());
  $('#transaction-form').elements.gia.value = price?.gia ?? '';
});
$('#transaction-form').elements.ngay.addEventListener('change', event => { if (!$('#transaction-form').elements.index.value) $('#transaction-form').elements.von_nop.value = defaultContribution(event.target.value); });
$('#transaction-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, fields = Object.fromEntries(new FormData(form)), next = structuredClone(state);
  const row = Object.fromEntries(TRANSACTION_HEADERS.map(key => [key, fields[key]]));
  row.ma = row.ma.trim().toUpperCase();
  const oldPrice = next.prices.find(price => price.ma === row.ma);
  const price = fields.gia === '' ? null : Number(fields.gia);
  if (!oldPrice) next.prices.push({ ma: row.ma, gia: price, cap_nhat: price == null ? '' : today() });
  else if (price !== oldPrice.gia) Object.assign(oldPrice, { gia: price, cap_nhat: price == null ? '' : today(), nguon: '', lay_luc: '' });
  if (fields.index === '') next.transactions.push(row); else next.transactions[Number(fields.index)] = row;
  const submit = form.querySelector('[type=submit]'); submit.disabled = true;
  try {
    if (await persist(next, fields.index === '' ? 'Đã ghi thêm một lần mua. Danh mục đã cộng dồn.' : 'Đã lưu thay đổi lần mua.')) {
      $('#transaction-dialog').close();
      if (transactionFromQuick) { $('#quick-form').reset(); $('#quick-date').value = today(); updateQuickContribution(); }
    }
  } catch (error) { formError('#transaction-error', error); }
  finally { submit.disabled = false; }
});

$('#quick-form').addEventListener('submit', async event => {
  event.preventDefault(); if (!requireLocal()) return;
  const form = event.currentTarget, fields = Object.fromEntries(new FormData(form));
  fields.ma = fields.ma.trim().toUpperCase();
  if (!state.prices.some(row => row.ma === fields.ma)) { openTransaction(null, fields); return; }
  const next = structuredClone(state); next.transactions.push(fields);
  const submit = $('[form=quick-form][type=submit]'); submit.disabled = true;
  try {
    await persist(next, 'Đã thêm một dòng. Toàn bộ danh mục đã cập nhật.');
    form.reset(); $('#quick-date').value = today(); updateQuickContribution();
  } catch (error) { toast(error.message, true); }
  finally { submit.disabled = false; }
});

$('#ledger-body').addEventListener('click', event => {
  const edit = event.target.closest('[data-edit]'), remove = event.target.closest('[data-delete]');
  if (edit) openTransaction(Number(edit.dataset.edit));
  if (remove && requireLocal()) {
    const index = Number(remove.dataset.delete), row = state.transactions[index];
    confirmAction('Xóa lần mua này?', `${row.ma} · ${row.so_luong} cổ phiếu · ${money(row.tong_tien)}đ. Vốn nộp của dòng này cũng được xóa. Bản sao dữ liệu trước khi sửa được giữ trên máy.`, async () => { const next = structuredClone(state); next.transactions.splice(index, 1); await persist(next, 'Đã xóa lần mua và tính lại danh mục.'); }, 'Xóa lần mua');
  }
});

$('#open-settings').addEventListener('click', () => {
  if (!state) return; closeSidebar();
  const form = $('#settings-form');
  form.elements.dailyBudget.value = state.settings.dailyBudget;
  form.elements.budgetStartDate.value = state.settings.budgetStartDate;
  form.elements.autoPrices.checked = state.settings.autoPrices;
  form.elements.sellDeductionPercent.value = Number((state.settings.sellDeductionRate * 100).toFixed(6));
  $$('input,button[type=submit]', form).forEach(element => { element.disabled = !isLocal; });
  $('#settings-error').hidden = true; showDialog('#settings-dialog');
});
$('#settings-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget, next = structuredClone(state), submit = form.querySelector('[type=submit]');
  next.settings.dailyBudget = form.elements.dailyBudget.value;
  next.settings.budgetStartDate = form.elements.budgetStartDate.value;
  next.settings.autoPrices = form.elements.autoPrices.checked;
  next.settings.sellDeductionRate = Number(form.elements.sellDeductionPercent.value) / 100; submit.disabled = true;
  try { if (await persist(next, 'Đã lưu cài đặt danh mục.')) $('#settings-dialog').close(); }
  catch (error) { formError('#settings-error', error); }
  finally { submit.disabled = false; }
});

$('#sync-button').addEventListener('click', async () => {
  if (!state || saving) return;
  if (!isLocal) { window.open(`https://github.com/${state.settings.repository}`, '_blank', 'noopener'); return; }
  const button = $('#sync-button'); saving = true; button.disabled = true;
  button.innerHTML = `${icon('sync')}<span>Đang đồng bộ…</span>`;
  try {
    const result = await jsonRequest('./api/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision: state.revision }) });
    state = result; render(); toast(result.message);
  } catch (error) { toast(`Chưa đồng bộ được. ${error.message}`, true); button.innerHTML = `${icon('sync')}<span>Thử đồng bộ lại</span>`; }
  finally { saving = false; button.disabled = false; }
});

$('#export-transactions').addEventListener('click', () => { if (state) download(`giao-dich-${today()}.csv`, toCSV(TRANSACTION_HEADERS, state.transactions, true)); });
$('#export-holdings').addEventListener('click', () => {
  if (!portfolio) return;
  const headers = ['Ma CP', 'Tong SL dang giu', 'Tong tien da bo ra (+phi)', 'Gia moi nhat', 'Tong gia tri theo gia moi', 'Thuc nhan (-phi ban/thue)', 'Lai/Lo rong (VND)', '% Lai/Lo tren von', 'Ty trong tai san', 'Tinh chat gia von'];
  const make = (symbol, item, price = '') => Object.fromEntries(headers.map((header, index) => [header, [symbol, item.quantity, roundMoney(item.cost), price, roundMoney(item.marketValue), roundMoney(item.netValue), roundMoney(item.netProfit), percent(item.roi), percent(item.marketValue == null ? null : 'weight' in item ? item.weight : item.marketValue ? 1 : 0, 1), item.estimatedCostCount ? 'Co uoc tinh' : 'Theo so da nhap'][index]]));
  download(`danh-muc-${today()}.csv`, toCSV(headers, [...portfolio.holdings.map(item => make(item.symbol, item, item.price)), make('TONG', portfolio.totals)], true));
});
$('#import-transactions').addEventListener('click', () => { if (requireLocal()) { $('#csv-file').value = ''; $('#csv-file').click(); } });
$('#csv-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    const parsed = parseCSV(await file.text());
    for (const header of ['ngay', 'ma', 'so_luong', 'tong_tien']) if (!parsed.headers.includes(header)) throw new Error(`File thiếu cột ${header}. Hãy dùng file xuất từ Sổ giao dịch làm mẫu.`);
    const next = structuredClone(state); next.transactions = parsed.records;
    pendingImport = validateState(next);
    const totals = calculatePortfolio(pendingImport).totals;
    confirmAction('Thay sổ bằng file CSV?', `${file.name}: ${pendingImport.transactions.length} dòng, tổng tiền mua ${money(totals.cost)}đ. Thao tác thay toàn bộ sổ hiện tại; bản sao trước khi thay được lưu trên máy.`, async () => { await persist(pendingImport, 'Đã nhập sổ giao dịch từ CSV.'); pendingImport = null; }, 'Nhập và thay sổ');
  } catch (error) { toast(error.message, true); }
});

const refreshDay = () => {
  if (state && !saving && today() !== renderedDate) render();
  renderMarketStatus();
};
setInterval(refreshDay, 30000);
setInterval(() => { if (!document.hidden && state?.settings.autoPrices) void refreshMarketPrices(); }, PRICE_REFRESH_INTERVAL);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  refreshDay();
  if (state?.settings.autoPrices) void refreshMarketPrices();
});
setView('overview');
loadData();
