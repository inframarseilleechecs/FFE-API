/*************************************************************
 * CONFIGURATION
 *************************************************************/
export const DEBUG = false;
export const OPTIMIZED = true;
export const WITH_FIDE = false;
export const FETCH_ANTI_BOT = true;

/**
 * STRING_STRICT_COMPARE
 *
 * false (default):
 *   - insensitive to case
 *   - ignores accents
 *   - treats space and hyphen as equivalent
 *   - generates search variants
 *
 * true:
 *   - strict string matching
 *   - case-sensitive
 *   - no normalization
 *   - no variants generated
 */
export const STRING_STRICT_COMPARE = false;

/*************************************************************
 * CONFIG HTTP CENTRALISEE
 *************************************************************/

export const HTTP_CONFIG = {
  HEADERS: {
    "User-Agent": "Mozilla/5.0",
    "Content-Type": "application/x-www-form-urlencoded"
  },
  OPTIONS_GET: {
    method: "get",
    muteHttpExceptions: true,
    followRedirects: true,
    headers: {
      "User-Agent": "Mozilla/5.0"
    }
  },
  OPTIONS_POST: {
    method: "post",
    muteHttpExceptions: true,
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Content-Type": "application/x-www-form-urlencoded"
    }
  }
};