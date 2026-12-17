// Las fechas de negocio son texto "YYYY-MM-DD" en hora local.
export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const today = () => ymd(new Date());
export const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
/** Suma meses. Si el día no existe en el mes de llegada, queda en el último (31 ene + 1 mes = 28 feb, no 3 mar). */
export const addMonths = (s: string, n: number) => {
  const d = parse(s),
    dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(dia, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return ymd(d);
};
export const fmt = (s: string) =>
  s
    ? parse(s).toLocaleDateString("es-CR", { day: "numeric", month: "short", year: "numeric" })
    : "";
export const daysDiff = (a: string, b: string) => Math.round((+parse(a) - +parse(b)) / 864e5);
/** Edad legible a partir del nacimiento, a hoy o a la fecha `ref`. */
export function edad(nac: string, ref?: string) {
  if (!nac) return "";
  const r = ref ? parse(ref) : new Date(),
    b = parse(nac);
  let m = (r.getFullYear() - b.getFullYear()) * 12 + (r.getMonth() - b.getMonth());
  if (r.getDate() < b.getDate()) m--;
  if (m < 0) return "";
  if (m < 1) {
    const d = Math.max(0, Math.floor((+r - +b) / 864e5));
    return d + (d === 1 ? " día" : " días");
  }
  if (m < 24) return m + (m === 1 ? " mes" : " meses");
  const a = Math.floor(m / 12),
    x = m % 12;
  return a + " años" + (x ? " y " + x + " m" : "");
}
/**
 * Días de calendario desde un instante ISO (como `lastBackup`, que está en UTC) hasta `hoy`.
 * Se pasa primero a fecha local: en Costa Rica, un respaldo de las 7 p. m. ya es «mañana» en UTC.
 */
export const diasDesde = (iso: string, hoy = today()) => daysDiff(hoy, ymd(new Date(iso)));
