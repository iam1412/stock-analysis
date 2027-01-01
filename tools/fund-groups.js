'use strict';
/**
 * fund-groups.js — จัดกองหุ้นเข้าหมวดประเทศและธีม จากชื่อกอง กองหลัก และกลุ่มที่ต้นทางระบุ
 * ★ จัดเฉพาะเมื่อมีคำบอกตรง ๆ · ไม่เข้าหมวดใด = ไม่แสดงในหมวดนั้น (ยังค้นหาได้จาก /funds) ห้ามเดา
 */
const RE = {
  us: /\bU\.?S\.?A?\b|\bUS(?=EQ|TECH|500|ND|SMALL|A\b)|S&P ?500|NASDAQ|\bNDQ|RUSSELL|DOW JONES|AMERICAN? |UNITED STATES|ยูเอส|สหรัฐ|อเมริกา/i,
  china: /CHINA|CHINESE|CSI ?300|HANG SENG|A50|STAR ?50|HONG KONG|ไชน่า|จีน|ฮ่องกง/i,
  japan: /JAPAN|NIKKEI|TOPIX|ญี่ปุ่น|เจแปน|นิกเคอิ|NIPPON/i,
  india: /\bINDIAN?\b|อินเดีย|ภารตะ/i,
  vietnam: /VIETNAM|VN30|เวียดนาม/i,
  europe: /EUROPE|EURO STOXX|EURO ?50|\bEURO\b|10EURO|\bDAX\b|GERMAN|ยุโรป|ยูโร/i,
  asia: /ASIA|ASEAN|EMERGING|KOREA|TAIWAN|PACIFIC|INDONESIA|LATIN AMERICA|CLMV|อินโดนีเซีย|ลาตินอเมริกา|ซีแอลเอ็มวี|เอเชีย|เอเชี่ยน|อาเซียน|เกิดใหม่|อีเมอร์จิ้ง|เกาหลี|ไต้หวัน/i,
  tech: /TECH|SEMICON|CLOUD|CYBER|ROBOT|\bA\.?I\.?\b|ARTIFICIAL INTEL|BIG DATA|DIGITAL|BLOCKCHAIN|INNOVAT|DISRUPT|AUTOMATION|INTERNET|METAVERSE|QUANTUM|SOFTWARE|เทคโนโลยี|ดิจิทัล|ดิจิตอล|นวัตกรรม|เซมิคอนดัก|ไซเบอร์|โรโบ/i,
  health: /HEALTH|BIOTECH|GENOM|LIFE SCIENCE|MEDICAL|MEDTECH|PHARMA|เฮลธ์|สุขภาพ|การแพทย์|ไบโอ/i,
};
const EXCEPT = { china: /EX[- ]?CHINA|เอ็กซ์ ?ไชน่า|ไม่รวมจีน/i, japan: /EX[- ]?JAPAN|ไม่รวมญี่ปุ่น|NIPPON INDIA/i, tech: /HEALTH|BIOTECH|(CLEAN|CLIMATE) (TECH|INNOV)|NUCLEAR/i, us: /LATIN AMERICA/i };
const PLACES = ['us', 'china', 'japan', 'india', 'vietnam', 'europe', 'asia'], THEMES = ['tech', 'health'];
/** หมวดของกอง: ['th'] หรือ ['us', 'tech'] ฯลฯ · กองที่ไม่ใช่หุ้น = [] */
function groupsOf(f) {
  if (f.pol !== 'ตราสารทุน' && f.pol !== 'หุ้น') return [];
  const text = [f.n, f.e, f.master, f.group].filter(Boolean).join(' | '), hit = (k) => RE[k].test(text) && !(EXCEPT[k] && EXCEPT[k].test(text));
  const theme = THEMES.filter(hit);
  if (f.at === 'th' || (f.at === 'mix' && /THAILAND|THAI EQUITY|\bSET ?\d*\b/i.test(text) && !/VIETNAM/i.test(text))) return ['th', ...theme];
  const place = PLACES.filter(hit), one = place.filter((k) => k !== 'asia');
  // ชื่อประเทศชัดกว่าคำว่าเอเชีย · หลายประเทศ = ไม่ใช่กองของประเทศเดียว
  const at = one.length === 1 ? one : place.length ? ['asia'] : /GLOBAL|WORLD|ACWI|INTERNATIONAL|โกลบอล|โลก|เวิลด์/i.test(text) ? ['world'] : [];
  return [...(f.at === 'mix' ? at.filter((k) => k === 'asia') : at), ...theme];
}
module.exports = { groupsOf, RE };
