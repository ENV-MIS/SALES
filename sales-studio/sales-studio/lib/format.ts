export const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const FYM = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-IN');
export function inr(n: number) {
  const a = Math.abs(n), s = n < 0 ? '-' : '';
  if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + ' Cr';
  if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(2) + ' L';
  return s + '₹' + fmtInt(a);
}
export function short(v: number) {
  const a = Math.abs(v);
  if (a >= 1e7) return +(v / 1e7).toFixed(1) + 'Cr';
  if (a >= 1e5) return +(v / 1e5).toFixed(1) + 'L';
  if (a >= 1e3) return +(v / 1e3).toFixed(a < 1e4 ? 1 : 0) + 'k';
  return String(Math.round(v));
}
export const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
export const pf = (n: number, d = 1) => n.toFixed(d) + '%';
export const ymLabel = (ym: string) => MN[+ym.slice(5, 7) - 1] + ' ' + ym.slice(2, 4);
export function fyOfYm(ym: string) {
  const y = +ym.slice(0, 4), m = +ym.slice(5, 7), s = m >= 4 ? y : y - 1;
  return s + '-' + String((s + 1) % 100).padStart(2, '0');
}
export const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
