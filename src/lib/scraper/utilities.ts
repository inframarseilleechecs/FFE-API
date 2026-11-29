import { STRING_STRICT_COMPARE } from "./config";

/*************************************************************
 * UTILITAIRES
 *************************************************************/
export function removeAccents(str: string): string {
  return str
    ? str.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    : "";
}

export function normalizeForMatch(str: string): string {
  if (!str) return "";
  return removeAccents(str)
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(str: string): string {
   if (!str) return "";
  return str.replace(/<[^>]+>/g, "");
}

export function stripTagsFast(str: string): string {
  let result = "";
  let inside = false;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (c === "<") {
      inside = true;
      continue;
    }
    if (c === ">") {
      inside = false;
      continue;
    }
    if (!inside) result += c;
  }
  return result;
}

export function decodeHTMLEntities(text: string): string {
  if (!text) return "";
  var entities: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&#39;': "'",
    '&quot;': '"',
    '&eacute;': 'é',
    '&egrave;': 'è',
    '&agrave;': 'à',
    '&ccedil;': 'ç',
    '&Eacute;': 'É'
  };
  return text.replace(/&[a-zA-Z0-9#]+;/g, m => entities[m] || m);
}

export function buildSearchVariantes(input: string): string[] {

  if (STRING_STRICT_COMPARE) {
    // 🔒 mode strict → aucune transformation
    return [String(input)];
  }

  // 🔓 mode tolérant
  const normalized = removeAccents(String(input).trim().toUpperCase());

  const variantes = [normalized];

  // espace → tiret
  if (normalized.includes(" ")) {
    variantes.push(normalized.replace(/\s+/g, "-"));
  }

  // tiret → espace
  if (normalized.includes("-")) {
    variantes.push(normalized.replace(/-/g, " "));
  }

  return variantes;
}