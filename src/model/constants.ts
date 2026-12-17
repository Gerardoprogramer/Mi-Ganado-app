import type { Sexo } from "./types";

export const SEXO: Record<Sexo, string> = { H: "Hembra", M: "Macho" };
export const TIPOS = [
  "Vacuna",
  "Inyección / medicina",
  "Desparasitación",
  "Cambio de potrero",
  "Peso",
  "Tratamiento",
  "Servicio / monta",
  "Parto",
  "Nota",
];
export const RAZAS = [
  "Brahman",
  "Holstein",
  "Jersey",
  "Pardo Suizo",
  "Guernsey",
  "Angus",
  "Brangus",
  "Simmental",
  "Gyr",
  "Girolando",
  "Cruzado / criollo",
];
/** Topes de los campos de números: más que esto es un error de dedo y daría fechas que el respaldo no acepta. */
export const MAX_EDAD_MESES = 600;
export const MAX_REPETIR_DIAS = 3650;
export const MAX_PESO = 9999;
