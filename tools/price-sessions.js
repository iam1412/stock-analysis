'use strict';

// Official cash-equity calendars. Refresh the following year's dates before year-end.
// SET: https://www.set.or.th/en/about/event-calendar/holiday
// US: https://www.nyse.com/trade/hours-calendars
const MARKETS = {
  TH: { zone: 'Asia/Bangkok', close: 17 * 60, holidays: {
    2026: '01-01 01-02 03-03 04-06 04-13 04-14 04-15 05-01 05-04 06-01 06-03 07-28 07-29 08-12 10-13 10-16 10-23 12-07 12-10 12-16 12-31',
    2027: '01-01 02-22 04-06 04-13 04-14 04-15 05-03 05-04 05-20 06-03 07-19 07-28 08-12 10-13 10-25 12-06 12-10 12-31',
  } },
  US: { zone: 'America/New_York', close: 16 * 60, holidays: {
    2026: '01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25',
    2027: '01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24',
  }, early: new Set(['2026-11-27', '2026-12-24', '2027-11-26']) },
};
const marketOf = (currency) => ({ THB: 'TH', USD: 'US' })[currency];
const formatter = (zone) => new Intl.DateTimeFormat('en-CA', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const dates = Object.fromEntries(Object.entries(MARKETS).map(([k, v]) => [k, formatter(v.zone)]));
function local(market, ms) {
  const p = Object.fromEntries(dates[market].formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
const dateAt = (market, seconds) => local(market, seconds * 1000).date;

/** ตลาดที่ยังไม่มีปฏิทินของปีหน้า (เตือนตั้งแต่ พ.ย.) — ขาดแล้วทั้ง cron และ prep หยุดวันแรกของปี (บริสุทธิ์) */
function calendarGap(now) {
  const d = new Date(now), next = String(d.getUTCFullYear() + 1);
  return d.getUTCMonth() < 10 ? [] : Object.keys(MARKETS).filter((m) => !MARKETS[m].holidays[next]).map((m) => `${m} ${next}`);
}

function latestClosed(market, now) {
  const calendar = MARKETS[market];
  const t = local(market, now);
  let cursor = Date.parse(t.date);
  // Wait 15 minutes beyond the exchange close before accepting the session.
  const close = calendar.early?.has(t.date) ? 13 * 60 : calendar.close;
  if (t.minutes < close + 15) cursor -= 86400000;
  for (;;) {
    const day = new Date(cursor), iso = day.toISOString().slice(0, 10);
    const holidays = calendar.holidays[iso.slice(0, 4)];
    if (!holidays) throw new Error(`Missing ${market} market calendar for ${iso.slice(0, 4)}`);
    const weekday = day.getUTCDay();
    if (weekday > 0 && weekday < 6 && !holidays.split(' ').includes(iso.slice(5))) return iso;
    cursor -= 86400000;
  }
}

/** วันทำการก่อนหน้าของตลาด ก่อนวันที่ให้มา | null เมื่อไม่มีปฏิทินปีนั้น (หน้าเว็บไม่แสดง % ดีกว่าเทียบผิดวัน) (บริสุทธิ์) */
function previousSession(market, date) {
  for (let cursor = Date.parse(date) - 86400000; !isNaN(cursor); cursor -= 86400000) {
    const day = new Date(cursor), iso = day.toISOString().slice(0, 10), holidays = MARKETS[market].holidays[iso.slice(0, 4)];
    if (!holidays) return null;
    if (day.getUTCDay() > 0 && day.getUTCDay() < 6 && !holidays.split(' ').includes(iso.slice(5))) return iso;
  }
  return null;
}

/** เดือนของแท่งราคา (Date UTC ที่อ่านปี/เดือนได้) — Yahoo ให้ gmtoffset ของ "วันนี้" ค่าเดียว แท่งรายเดือนที่ประทับเที่ยงคืนช่วงเวลาออมแสง
 *  จึงเลื่อนไป 23:00 ของเดือนก่อนในฤดูหนาว (669 กราฟ ธ.ค. 2569) · เผื่อ 2 ชม. ไม่ชนแท่งปิดตลาด 16:00 ของวันสิ้นเดือน (บริสุทธิ์) */
const barMonth = (ts, gmtoffset) => new Date((ts + (gmtoffset || 0) + 7200) * 1000);

function historicalQuote(market, date, monthly, daily) {
  if (monthly.currency !== daily.currency || marketOf(daily.currency) !== market) return null;
  const bar = daily.bars.find((b) => dateAt(market, b.ts) === date);
  if (!(bar?.close > 0)) return null;
  // Keep only prior months, then append the exact daily close.
  const month = date.slice(0, 7);
  const bars = monthly.bars.filter((b) => {
    // Yahoo monthly timestamps are not consistently at midnight in the exchange zone.
    // The daily bar below provides the unambiguous last point for the target month.
    const label = barMonth(b.ts, monthly.gmtoffset).toISOString().slice(0, 7);
    return label < month;
  }).concat(bar);
  return { ...monthly, price: bar.close, marketTime: bar.ts, gmtoffset: daily.gmtoffset,
    bars, historical: true };
}

module.exports = { marketOf, dateAt, latestClosed, previousSession, historicalQuote, barMonth, calendarGap };
