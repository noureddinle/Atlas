export const onlyDigits = (s: string) => s.replace(/\D/g, "");

const RIB_GROUPS = [3, 3, 4, 4, 4, 4, 2];

export function formatRib(value: string) {
  const d = onlyDigits(value).slice(0, 24);
  const out: string[] = [];
  let i = 0;
  for (const g of RIB_GROUPS) {
    if (i >= d.length) break;
    out.push(d.slice(i, i + g));
    i += g;
  }
  return out.join(" ");
}

export function ribKeyOk(value: string) {
  const d = onlyDigits(value);
  if (d.length !== 24) return false;
  let r = 0;
  for (const c of d) r = (r * 10 + Number(c)) % 97;
  return r === 0;
}

export function withRibKey(first22: string) {
  let r = 0;
  for (const c of first22 + "00") r = (r * 10 + Number(c)) % 97;
  return first22 + String(97 - r).padStart(2, "0");
}

const BANKS: Record<string, string> = {
  "007": "Attijariwafa bank",
  "011": "Bank of Africa",
  "013": "BMCI",
  "021": "Crédit du Maroc",
  "022": "Saham Bank",
  "230": "CIH Bank",
  "350": "Al Barid Bank",
};

export function bankFromRib(value: string): string | null {
  const code = onlyDigits(value).slice(0, 3);
  if (code.length < 3) return null;
  if (BANKS[code]) return BANKS[code];
  const n = Number(code);
  if (n >= 100 && n < 200) return "Banque Populaire";
  return null;
}

export const iceOk = (v: string) => /^\d{15}$/.test(v.replace(/\s/g, ""));
export const taxIdOk = (v: string) => /^\d{5,10}$/.test(v.trim());
export const rcOk = (v: string) => /^\d{1,8}$/.test(v.trim());

export const normalizeCnie = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const cnieOk = (v: string) => /^[A-Z]{1,2}\d{3,7}$/.test(normalizeCnie(v));

export function formatMobile(value: string) {
  let d = onlyDigits(value);
  if (d.startsWith("212")) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  d = d.slice(0, 9);
  return [d.slice(0, 1), d.slice(1, 3), d.slice(3, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}
export const mobileOk = (v: string) => /^[5-7]\d{8}$/.test(onlyDigits(formatMobile(v)));

export function formatDate(value: string, previous = "") {
  const d = onlyDigits(value).slice(0, 8);
  // Let backspace remove the separator
  if (value.length < previous.length && /\s\/\s?$/.test(previous)) return previous.replace(/\s\/\s?$/, "").slice(0, -1);
  if (d.length >= 5) return `${d.slice(0, 2)} / ${d.slice(2, 4)} / ${d.slice(4)}`;
  if (d.length >= 3) return `${d.slice(0, 2)} / ${d.slice(2)}`;
  return d;
}

export function parseDate(v: string): Date | null {
  const d = onlyDigits(v);
  if (d.length !== 8) return null;
  const day = Number(d.slice(0, 2));
  const month = Number(d.slice(2, 4));
  const year = Number(d.slice(4));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

export function ageOn(birth: Date, now = new Date()) {
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const m = now.getUTCMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < birth.getUTCDate())) age--;
  return age;
}

export const normalizeDescriptor = (v: string) => v.toUpperCase().replace(/[^A-Z0-9 &.,-]/g, "").replace(/\s{2,}/g, " ");
export function descriptorOk(v: string) {
  const s = v.trim();
  return s.length >= 5 && s.length <= 22 && /[A-Z]/.test(s);
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const websiteOk = (v: string) => /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}(\/\S*)?$/i.test(v.trim());

export const CITIES = [
  "Casablanca",
  "Rabat",
  "Salé",
  "Marrakech",
  "Fès",
  "Tanger",
  "Agadir",
  "Meknès",
  "Oujda",
  "Kénitra",
  "Tétouan",
  "Mohammédia",
  "El Jadida",
  "Nador",
  "Béni Mellal",
  "Safi",
  "Essaouira",
  "Laâyoune",
  "Dakhla",
  "Errachidia",
  "Ouarzazate",
  "Khouribga",
  "Settat",
  "Taza",
  "Al Hoceïma",
];
