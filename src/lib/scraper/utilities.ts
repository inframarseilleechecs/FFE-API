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

  const entities: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&#39;": "'",
    "&apos;": "'",
    "&quot;": '"',
    "&eacute;": "é",
    "&egrave;": "è",
    "&ecirc;": "ê",
    "&euml;": "ë",
    "&agrave;": "à",
    "&acirc;": "â",
    "&ocirc;": "ô",
    "&ouml;": "ö",
    "&ucirc;": "û",
    "&uuml;": "ü",
    "&icirc;": "î",
    "&iuml;": "ï",
    "&ccedil;": "ç",
    "&Eacute;": "É",
    "&Egrave;": "È",
    "&Agrave;": "À",
    "&Ocirc;": "Ô",
    "&Ccedil;": "Ç",
  };

  return text.replace(/&#x([0-9a-fA-F]+);|&#(\d+);|&[a-zA-Z0-9]+;/g, (match, hex, dec) => {
    if (hex) {
      const codePoint = parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    if (dec) {
      const codePoint = parseInt(dec, 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    }
    return entities[match] ?? match;
  });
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