import { STRING_STRICT_COMPARE } from "./config";

/**
 * Supprime les accents et diacritiques d'une chaîne (ex: "Échecs" -> "Echecs").
 */
export function removeAccents(str: string | null | undefined): string {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

/**
 * Normalise une chaîne pour comparaison souple :
 * - Sans accents
 * - En minuscules
 * - Tirets remplacés par des espaces
 * - Espaces multiples regroupés en un seul espace
 * - Trim
 */
export function normalizeForMatch(str: string | null | undefined): string {
  if (!str) return "";
  return removeAccents(String(str))
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Génère les variantes de recherche pour un nom / club :
 * - Gestion des espaces convertis en tirets et inversement
 * - Retrait des accents
 * - Mise en majuscules
 */
export function buildSearchVariantes(input: string | null | undefined, strict = STRING_STRICT_COMPARE): string[] {
  if (!input) return [];
  const raw = String(input).trim();
  if (!raw) return [];

  if (strict) {
    // 🔒 mode strict → aucune transformation
    return [raw];
  }

  // 🔓 mode tolérant
  const normalized = removeAccents(raw).toUpperCase();
  const variantes: string[] = [normalized];

  // variante espace -> tiret
  if (normalized.includes(" ")) {
    variantes.push(normalized.replace(/\s+/g, "-"));
  }

  // variante tiret -> espace
  if (normalized.includes("-")) {
    variantes.push(normalized.replace(/-/g, " "));
  }

  // déduplication
  return Array.from(new Set(variantes));
}