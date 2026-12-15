/*************************************************************
 * UTILITAIRES
 *************************************************************/
export function removeAccents(str: string | null | undefined): string {
  if (!str) return "";
  return String(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function normalizeForMatch(str: string | null | undefined): string {
  if (!str) return "";
  return removeAccents(String(str))
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripTags(str: string | null | undefined): string {
  if (!str) return "";
  return String(str).replace(/<[^>]+>/g, "");
}

/**
 * Élimine rapidement les balises HTML sans faire d'allocations de regex massives.
 */
export function stripTagsFast(str: string | null | undefined): string {
  if (!str) return "";
  const input = String(str);
  let result = "";
  let inside = false;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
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

export function decodeHTMLEntities(text: string | null | undefined): string {
  if (!text) return "";
  const input = String(text);
  const entities: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&#39;": "'",
    "&apos;": "'",
    "&quot;": '"',
    "&eacute;": "é",
    "&egrave;": "è",
    "&agrave;": "à",
    "&ccedil;": "ç",
    "&ecirc;": "ê",
    "&Eacute;": "É",
    "&Egrave;": "È",
    "&Agrave;": "À",
    "&Ccedil;": "Ç",
    "&ocirc;": "ô",
    "&icirc;": "î",
    "&ugrave;": "ù",
    "&ucirc;": "û",
    "&iuml;": "ï",
    "&euml;": "ë",
  };

  return input.replace(/&[a-zA-Z0-9#]+;/g, (match) => {
    if (entities[match]) return entities[match];
    // Décodage décimal &#233;
    if (match.startsWith("&#") && !match.startsWith("&#x")) {
      const code = parseInt(match.slice(2, -1), 10);
      if (!isNaN(code)) return String.fromCharCode(code);
    }
    // Décodage hexadécimal &#xE9;
    if (match.startsWith("&#x") || match.startsWith("&#X")) {
      const code = parseInt(match.slice(3, -1), 16);
      if (!isNaN(code)) return String.fromCharCode(code);
    }
    return match;
  });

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
