import {
  DEBUG,
  FETCH_ANTI_BOT,
  HTTP_CONFIG,
  OPTIMIZED,
  STRING_STRICT_COMPARE,
  WITH_FIDE
} from "./config";
import { Club, ClubConstructor, ClubInstance, JoueurInstance } from "./model";
import { buildSearchVariantes, removeAccents } from "./normalization";
import {
  extractTotalPages,
  FfeHttpRequestOptions,
  FfeHttpResponse,
  parseFFEHtml,
  setBenchmarkFetchUrl
} from "./parser";
import { decodeHTMLEntities, stripTags } from "./utilities";

const ClubCtor = Club as unknown as ClubConstructor;

export interface BatchRequestItem extends FfeHttpRequestOptions {
  url: string;
}

interface CacheEntry {
  value: string;
  expiresAt: number;
}

const scriptCacheStore = new Map<string, CacheEntry>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function putScriptCache(key: string, value: string, ttlSeconds: number): void {
  scriptCacheStore.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000
  });
}

export function getScriptCacheValue(key: string): string | null {
  const entry = scriptCacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    scriptCacheStore.delete(key);
    return null;
  }
  return entry.value;
}

function buildBody(payload?: Record<string, string> | string): BodyInit | undefined {
  if (!payload) return undefined;
  if (typeof payload === "string") return payload;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(payload)) {
    params.append(k, v);
  }
  return params.toString();
}

function detectResponseCharset(buffer: ArrayBuffer, contentType: string): string {
  const headerCharset = contentType.match(/charset=([^\s;]+)/i)?.[1];
  const metaCharset = !headerCharset
    ? new TextDecoder("latin1")
        .decode(buffer.slice(0, 2048))
        .match(/<meta[^>]+charset=["']?\s*([^"'\s/>]+)/i)?.[1]
    : undefined;

  return (headerCharset || metaCharset || "utf-8")
    .trim()
    .toLowerCase()
    .replace(/^["']|["']$/g, "");
}

async function executeSingleHttp(url: string, options?: FfeHttpRequestOptions): Promise<FfeHttpResponse> {
  const method = (options?.method || "get").toUpperCase();
  const headers: Record<string, string> = {
    ...(options?.headers || {})
  };
  const body = method === "POST" ? buildBody(options?.payload) : undefined;
  if (method === "POST" && body !== undefined && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    redirect: options?.followRedirects === false ? "manual" : "follow"
  });

  const statusCode = response.status;
  const contentType = response.headers.get("content-type") || "";
  const buffer = await response.arrayBuffer();
  const detectedCharset = detectResponseCharset(buffer, contentType);

  return {
    getResponseCode: () => statusCode,
    getContentText: (encoding?: string) => {
      const normalizedEncoding = encoding || detectedCharset;
      try {
        return new TextDecoder(normalizedEncoding).decode(buffer);
      } catch {
        return new TextDecoder("utf-8").decode(buffer);
      }
    }
  };
}

/*************************************************************
 * GLOBAL
 *************************************************************/
export const NETWORK_CONFIG = {
  BASE_CHUNK_SIZE: 5,
  MIN_CHUNK_SIZE: 2,
  MAX_CHUNK_SIZE: 8,
  REQUEST_DELAY_MS: 50,
  MAX_RETRIES: 3
};

/*************************************************************
 * FETCH FFE
 *************************************************************/

/**
 * @function fetchUrl
 * @description Effectue une requête HTTP unique avec gestion des erreurs normalisée.
 * @param {string} url - URL cible
 * @param {object} options - Options UrlFetchApp
 * @returns {string} HTML brut de la réponse
 * @throws {Error} TIMEOUT, RATE_LIMIT, HTTP_ERROR, FETCH_ERROR
 */
export async function fetchUrl(url: string, options?: FfeHttpRequestOptions): Promise<string> {

  if (!url) {
    throw new Error("fetchUrl called with invalid URL");
  }

  const start = DEBUG ? Date.now() : null;

  try {

    const response = await executeSingleHttp(url, options);
    const responseCode = response.getResponseCode();

    if (DEBUG && start !== null) {
      const elapsed = Date.now() - start;
      console.log("FETCH " + elapsed + " ms → " + url);
    }

    if (responseCode !== 200) {
      throw new Error("HTTP_ERROR " + responseCode + " → " + url);
    }

    return response.getContentText();

  } catch (e: unknown) {

    const elapsed = DEBUG && start !== null ? (Date.now() - start) : null;

    if (DEBUG) {
      console.log("FETCH " + elapsed + " ms (ERROR) → " + url);
    }

    const errMessage = e instanceof Error ? e.message : String(e);
    const message = errMessage.toLowerCase();

    if (message.includes("timeout")) {
      throw new Error("TIMEOUT → " + url);
    }

    if (message.includes("too many")) {
      throw new Error("RATE_LIMIT → " + url);
    }

    throw new Error("FETCH_ERROR → " + errMessage + " → " + url);
  }
}

setBenchmarkFetchUrl(fetchUrl);

/**
 * @function fetchAll
 * @description Exécute un batch de requêtes HTTP en parallèle avec gestion d'erreurs homogène.
 * @param {Array<object>} requests - Tableau de requêtes UrlFetchApp
 * @param {string} [label] - Contexte pour logs/debug
 * @returns {Array<HTTPResponse>} Réponses HTTP valides
 * @throws {Error} TIMEOUT_BATCH, RATE_LIMIT_BATCH, FETCH_BATCH_ERROR
 */
export async function fetchAll(requests: BatchRequestItem[], label = ""): Promise<FfeHttpResponse[]> {

  const start = DEBUG ? Date.now() : null;

  try {

    const responses = await Promise.all(
      requests.map((req) => executeSingleHttp(req.url, req))
    );

    if (DEBUG && start !== null) {
      const elapsed = Date.now() - start;
      console.log("BATCH FETCH (" + requests.length + ") " + elapsed + " ms → " + label);
    }

    return responses.map((resp, i) => {

      const code = resp.getResponseCode();
      const url = requests[i].url;

      if (code === 200) return resp;

      // Gestion des erreurs cohérente avec fetchUrl
      if (code === 429) {
        throw new Error("RATE_LIMIT → " + url);
      }

      if (code >= 500) {
        throw new Error("SERVER_ERROR " + code + " → " + url);
      }

      if (code >= 400) {
        throw new Error("HTTP_ERROR " + code + " → " + url);
      }

      return resp;

    });

  } catch (e: unknown) {

    if (DEBUG && start !== null) {
      const elapsed = Date.now() - start;
      console.log("BATCH FETCH ERROR " + elapsed + " ms → " + label);
    }

    const errMessage = e instanceof Error ? e.message : String(e);
    const message = errMessage.toLowerCase();

    if (message.includes("timeout")) {
      throw new Error("TIMEOUT_BATCH → " + label);
    }

    if (message.includes("rate")) {
      throw new Error("RATE_LIMIT_BATCH → " + label);
    }

    throw new Error("FETCH_BATCH_ERROR → " + errMessage);
  }
}

/**
 * @function fetchAllSafe
 * @description Wrapper de fetchAll avec retry exponentiel simple.
 * @param {Array<object>} requests
 * @param {string} [label]
 * @param {number} [retries=2]
 * @returns {Array<HTTPResponse>}
 */
export async function fetchAllSafe(requests: BatchRequestItem[], label = "", retries = 2): Promise<FfeHttpResponse[]> {

  let attempt = 0;

  while (true) {

    try {
      return await fetchAll(requests, label);
    } catch (e: unknown) {

      attempt++;

      if (attempt > retries) throw e;

      await sleep(200 * attempt);
    }
  }
}

/**
 * @function fetchAllWithBackoff (pour FETCH_ANTI_BOT)
 * @description Wrapper autour de fetchAllSafe avec adaptation dynamique du chunkSize
 *              en cas de RATE_LIMIT. Ne duplique pas la logique de retry interne.
 *
 * @param {Array<Object>} requests - Liste de requêtes
 * @param {string} label - Contexte (ex: code club)
 * @param {number} chunkSize - Taille actuelle du batch
 *
 * @returns {{responses: HTTPResponse[], chunkSize: number}}
 *
 * @throws {Error} Si erreur non liée au rate limit ou échec persistant
 */
export async function fetchAllWithBackoff(
  requests: BatchRequestItem[],
  label: string,
  chunkSize: number
): Promise<{ responses: FfeHttpResponse[]; chunkSize: number }> {

  let dynamicChunkSize = chunkSize;

  try {

    // ✅ On laisse fetchAllSafe gérer ses retries internes
    const responses = await fetchAllSafe(requests, "club " + label);

    return {
      responses,
      chunkSize: dynamicChunkSize
    };

  } catch (e: unknown) {

    const errMessage = e instanceof Error ? e.message : String(e);
    const message = errMessage.toLowerCase();

    // ❌ Si ce n'est pas un rate limit → on remonte direct
    if (!message.includes("rate")) {
      throw e;
    }

    // 🔻 Réduction du chunk (UNE seule fois ici)
    dynamicChunkSize = Math.max(
      NETWORK_CONFIG.MIN_CHUNK_SIZE,
      Math.floor(dynamicChunkSize / 2)
    );

    const backoff = 400; // léger backoff (fetchAllSafe a déjà retry)

    if (DEBUG) {
      console.log(
        "RATE_LIMIT detected → reduce chunk=" + dynamicChunkSize +
        " | sleep=" + backoff +
        " | label=" + label
      );
    }

    await sleep(backoff);

    // 🔁 Nouveau try avec chunk réduit (SANS boucle)
    const reducedRequests = requests.slice(0, dynamicChunkSize);

    const responses = await fetchAllSafe(reducedRequests, "club " + label);

    return {
      responses,
      chunkSize: dynamicChunkSize
    };
  }
}

/*************************************************************
 * RECHERCHE NOMINALE (ROUTEUR)
 *************************************************************/

/**
 * @function fetchPlayersList
 * @description Point d'entrée principal pour la recherche de joueurs. Aiguille vers la méthode appropriée selon la configuration.
 * @param {string} nom - Le nom du joueur
 * @param {string} prenom - Le prénom du joueur
 * @returns {Array<Player>} Liste des joueurs trouvés et dédupliqués
 */
export async function fetchPlayersList(nom: string, prenom: string): Promise<JoueurInstance[]> {
  // Aiguillage dynamique
  return OPTIMIZED
    ? fetchPlayersListUltra(nom, prenom)
    : fetchPlayersListStandard(nom, prenom);
}

/*************************************************************
 * RECHERCHE NOMINALE : IMPLEMENTATIONS
 *************************************************************/

/**
 * @function fetchPlayersList
 * @description Récupère la liste des joueurs FFE correspondant à un nom et prénom donnés.
 *              Version classique : concaténation + déduplication via `dedupeByFFE`.
 *
 * @param {string} nom - Nom du joueur. Les accents seront retirés et le nom mis en majuscules.
 * @param {string} prenom - Prénom du joueur. Les accents seront retirés.
 *
 * @returns {Array<Player>} Liste des joueurs FFE trouvés pour ce nom/prénom.
 *
 * @note
 * - Pour chaque variante du nom (espaces remplacés par des tirets) :
 *    - Effectue une requête GET vers "ListeJoueurs.aspx?Action=FFE"
 *    - Parse le HTML via `parseFFEHtml`
 * - Tous les joueurs sont concaténés puis dédupliqués via `dedupeByFFE`
 * - Les erreurs de fetch sont loggées si `DEBUG` est activé
 */
export async function fetchPlayersListStandard(nom: string, prenom: string): Promise<JoueurInstance[]> {

  const variantes = buildSearchVariantes(nom);

  // ⚠️ gestion prénom selon mode strict
  const prenomNormalized = STRING_STRICT_COMPARE
    ? String(prenom).trim()
    : removeAccents(String(prenom).trim());

  let joueurs: JoueurInstance[] = [];

  const prenomEncoded = encodeURIComponent(prenomNormalized);
  for (const n of variantes) {

    const url =
      "https://www.echecs.asso.fr/ListeJoueurs.aspx?Action=FFE" +
      "&JrNom=" + encodeURIComponent(n) +
      "&JrPrenom=" + prenomEncoded;

    try {
      const html = await fetchUrl(url, HTTP_CONFIG.OPTIONS_GET);
      joueurs = joueurs.concat(parseFFEHtml(html));
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (DEBUG) console.log(message);
    }

  }

  return dedupeByFFE(joueurs);
}

/**
 * @function fetchPlayersListUltra
 * @description Récupère la liste des joueurs FFE correspondant à un nom et prénom donnés.
 *              Version optimisée : accumulation via map pour une déduplication immédiate et plus rapide.
 *
 * @param {string} nom - Nom du joueur. Les accents seront retirés et le nom mis en majuscules.
 * @param {string} prenom - Prénom du joueur. Les accents seront retirés.
 *
 * @returns {Array<Player>} Liste des joueurs FFE dédupliqués trouvés pour ce nom/prénom.
 *
 * @note
 * - Pour chaque variante du nom (espaces remplacés par des tirets) :
 *    - Effectue une requête GET vers "ListeJoueurs.aspx?Action=FFE"
 *    - Parse le HTML via `parseFFEHtml`
 *    - Chaque joueur est inséré dans un objet clé/valeur basé sur `NrFFE()`
 * - À la fin, les valeurs de la map sont renvoyées comme tableau dédupliqué
 * - Les erreurs de fetch sont loggées si `DEBUG` est activé
 */
export async function fetchPlayersListUltra(nom: string, prenom: string): Promise<JoueurInstance[]> {

  const variantes = buildSearchVariantes(nom);

  const prenomNormalized = STRING_STRICT_COMPARE
    ? String(prenom).trim()
    : removeAccents(String(prenom).trim());

  const joueursMap: Record<string, JoueurInstance> = {};


  const prenomEncoded = encodeURIComponent(prenomNormalized);
  for (const n of variantes) {

    const url =
      "https://www.echecs.asso.fr/ListeJoueurs.aspx?Action=FFE" +
      "&JrNom=" + encodeURIComponent(n) +
      "&JrPrenom=" + prenomEncoded;

    try {
      const html = await fetchUrl(url, HTTP_CONFIG.OPTIONS_GET);
      const joueurs = parseFFEHtml(html);

      joueurs.forEach(j => {
        const id = j.NrFFE();
        if (id && !joueursMap[id]) {
          joueursMap[id] = j;
        }
      });

    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (DEBUG) console.log(message);
    }

  }

  return Object.values(joueursMap);
}

/*************************************************************
 * FETCH CLUB REF
 *************************************************************/

/**
 * @function fetchClubRef
 * @description Recherche des clubs FFE à partir d’un mot-clé et extrait leurs références (Ref).
 *
 * @param {string} motCle - Nom ou fragment du nom du club (ex: "marseille", "cavalier-noir")
 *
 * @returns {Club[]} Liste d’objets Club contenant :
 *   - nom (string) : nom du club
 *   - ref (string) : identifiant FFE (utilisé pour accéder à la fiche club)
 *   - code (null)  : non résolu ici (sera rempli via resolveClubCodesFromInput)
 *
 * @throws {Error} Propagée depuis fetchUrl en cas d’erreur réseau
 *
 * @note
 * - Effectue une requête POST sur ListeClubs.aspx
 * - Parse la table HTML contenant les résultats
 * - Ne résout PAS le ClubCode (XYYYYY), seulement la Ref
 *
 * @depends fetchUrl, stripTags, Club
 */
export async function fetchClubRef(motCle: string): Promise<ClubInstance[]> {

  const url = "https://www.echecs.asso.fr/ListeClubs.aspx?Action=CLUB";

  const options: FfeHttpRequestOptions = Object.assign({}, HTTP_CONFIG.OPTIONS_POST, {
    payload: { "ClubNom": motCle }
  });

  const html = await fetchUrl(url, options);


  const tableMatch = html.match(/<table[^>]*>[\s\S]*?Dep\.[\s\S]*?<\/table>/i);
  if (!tableMatch) return [];

  const tableHtml = tableMatch[0];
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;

  let match: RegExpExecArray | null;
  const clubs: ClubInstance[] = [];

  while ((match = rowRegex.exec(tableHtml)) !== null) {

    const row = match[1];

    const refMatch = row.match(/FicheClub\.aspx\?Ref=([A-Z0-9]+)/i);
    if (!refMatch) continue;

    const ref = refMatch[1];

    const cols = row.match(/<td[^>]*>([\s\S]*?)<\/td>/gi);
    if (!cols || cols.length < 3) continue;

    const nomClub = stripTags(cols[2]).trim();
    if (!nomClub) continue;

    clubs.push(new ClubCtor(nomClub, ref, ""));
  }

  return clubs;
}

/*************************************************************
 * FETCH THREADED WITH SEQUENTIAL FALLBACK
 *************************************************************/

/**
 * @function fetchPlayersListClub
 * @description Point d'entrée principal avec fallback automatique (threaded → sequential).
 * @param {string} clubInput
 * @param {string} [taskId]
 * @returns {Array<Player>}
 */
export async function fetchPlayersListClub(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const globalStart = DEBUG ? Date.now() : null;
  if (taskId) {
    putScriptCache(taskId, JSON.stringify({
      current: 0,
      total: 1
    }), 600);
  }

  try {

    if (FETCH_ANTI_BOT) {
      // jitter anti-pattern
      await sleep(20 + Math.floor(Math.random() * 30));
    }

    let joueurs: JoueurInstance[];

    // 🔀 AIGUILLAGE DYNAMIQUE SELON LA CONFIGURATION
    if (!OPTIMIZED) {
      // Mode standard / debug
      joueurs = await fetchPlayersListClubThreaded(clubInput, taskId);
    } else if (FETCH_ANTI_BOT) {
      // Mode optimisé avec sécurité anti-bot
      joueurs = await fetchPlayersListClubThreadedV3(clubInput, taskId);
    } else {
      // Mode optimisé vitesse maximale (V4 corrigée)
      joueurs = await fetchPlayersListClubThreadedV4(clubInput, taskId);
    }

    return joueurs;

  } catch (e: unknown) {

    const errMessage = e instanceof Error ? e.message : String(e);
    const message = errMessage.toLowerCase();

    if (FETCH_ANTI_BOT && message.includes("rate_limit")) {
      if (DEBUG) console.log("GLOBAL RATE_LIMIT → fallback sequential");
      await sleep(1500);
      return await fetchPlayersListClubSequential(clubInput, taskId);
    }

    if (DEBUG) console.log("Fallback Sequential → " + errMessage);
    return await fetchPlayersListClubSequential(clubInput, taskId);

  } finally {
    if (DEBUG && globalStart !== null) {
      const elapsed = Date.now() - globalStart;
      console.log("TOTAL CLUB FETCH → " + elapsed + " ms");
    }
  }
}

/*************************************************************
 * SEQUENTIAL
 *************************************************************/

/**
 * @function fetchPlayersListClubSequential
 * @description Fallback séquentiel robuste en cas d'échec du mode threaded.
 * @param {string} clubInput
 * @param {string} [taskId]
 * @returns {Array<Player>}
 */
export async function fetchPlayersListClubSequential(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const start = DEBUG ? Date.now() : null;

  try {

    const clubs = OPTIMIZED ? await resolveClubCodesFromInputUltra(clubInput) : await resolveClubCodesFromInput(clubInput);

    if (!clubs.length) return [];
    const totalClubs = clubs.length;

    let tousJoueurs: JoueurInstance[] = [];

    for (const c of clubs) {

      let request = buildClubPageRequest(c.Code(), null, null, 1);
      let response = await executeSingleHttp(request.url, request);
      let html = response.getContentText();

      let joueurs = parseFFEHtml(html);

      let viewStateMatch = html.match(/id="__VIEWSTATE" value="([^"]+)"/);
      let viewStateGenMatch = html.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);

      if (!viewStateMatch || !viewStateGenMatch) {
        tousJoueurs = tousJoueurs.concat(joueurs);
        continue;
      }

      let viewState = viewStateMatch[1];
      let viewStateGenerator = viewStateGenMatch[1];

      const totalPages_per_club = extractTotalPages(html);
      const totalPages = totalPages_per_club * totalClubs;

      // --- MISE À JOUR DU CACHE (Première page) ---
      if (taskId) {
        putScriptCache(taskId, JSON.stringify({ current: 1, total: totalPages }), 600);
      }
      if (DEBUG) { console.log("page 1 / " + totalPages); }

      let pagesProcessed = 0;
      for (let page = 2; page <= totalPages_per_club; page++) {

        await sleep(50);

        request = buildClubPageRequest(c.Code(), viewState, viewStateGenerator, page);
        response = await executeSingleHttp(request.url, request);

        if (response.getResponseCode() !== 200) continue;

        html = response.getContentText();
        joueurs = joueurs.concat(parseFFEHtml(html));

        viewStateMatch = html.match(/id="__VIEWSTATE" value="([^"]+)"/);
        viewStateGenMatch = html.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);

        if (viewStateMatch) viewState = viewStateMatch[1];
        if (viewStateGenMatch) viewStateGenerator = viewStateGenMatch[1];

        // --- MISE À JOUR DU CACHE (Pages suivantes) ---
        if (taskId) {
          putScriptCache(taskId, JSON.stringify({ current: (pagesProcessed + page), total: totalPages }), 600);
        }
        if (DEBUG) { console.log("page " + (pagesProcessed + page) + " / " + totalPages); }

      }
      pagesProcessed += totalPages_per_club;

      tousJoueurs = tousJoueurs.concat(joueurs);
    }

    return dedupeByFFE(tousJoueurs);

  } finally {

    if (DEBUG && start !== null) {
      const elapsed = Date.now() - start;
      console.log("SEQUENTIAL TOTAL → " + elapsed + " ms");
    }

  }
}

/*************************************************************
 * THREADED
 *************************************************************/

/**
 * @function fetchPlayersListClubThreaded
 * @description Récupère les joueurs d'un club en parallèle avec adaptation dynamique du débit.
 * @param {string} clubInput
 * @param {string} [taskId] - ID pour suivi progression (cache)
 * @returns {Array<Player>}
 */
export async function fetchPlayersListClubThreaded(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const start = DEBUG ? Date.now() : null;

  if (taskId) {
    putScriptCache(taskId, JSON.stringify({ current: 0, total: 1 }), 600);
  }

  try {

    const clubs = OPTIMIZED ? await resolveClubCodesFromInputUltra(clubInput) : await resolveClubCodesFromInput(clubInput);

    if (!clubs.length) return [];

    const totalClubs = clubs.length;

    let tousJoueurs: JoueurInstance[] = [];
    let pagesProcessedGlobal = 0;

    for (const c of clubs) {

      let dynamicChunkSize = NETWORK_CONFIG.BASE_CHUNK_SIZE; // ✅ chunk LOCAL

      const firstRequest = buildClubPageRequest(c.Code(), null, null, 1);
      const firstResponse = await executeSingleHttp(firstRequest.url, firstRequest);

      if (firstResponse.getResponseCode() !== 200) {
        throw new Error("Erreur page 1 club " + c.Code());
      }

      const firstHtml = firstResponse.getContentText();
      let joueurs = parseFFEHtml(firstHtml);

      const viewStateMatch = firstHtml.match(/id="__VIEWSTATE" value="([^"]+)"/);
      const viewStateGenMatch = firstHtml.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);

      if (!viewStateMatch || !viewStateGenMatch) {
        tousJoueurs = tousJoueurs.concat(joueurs);
        continue;
      }

      const viewState = viewStateMatch[1];
      const viewStateGenerator = viewStateGenMatch[1];

      const totalPages_per_club = extractTotalPages(firstHtml);
      const totalPages = totalPages_per_club * totalClubs;

      let pagesProcessed = 1;

      if (taskId) {
        putScriptCache(taskId, JSON.stringify({
          current: pagesProcessedGlobal + pagesProcessed,
          total: totalPages
        }), 600);
      }

      if (totalPages_per_club === 1) {
        tousJoueurs = tousJoueurs.concat(joueurs);
        pagesProcessedGlobal += 1;
        continue;
      }

      const requests: BatchRequestItem[] = [];

      for (let page = 2; page <= totalPages_per_club; page++) {
        requests.push(
          buildClubPageRequest(c.Code(), viewState, viewStateGenerator, page)
        );
      }

      for (let i = 0; i < requests.length; ) {

        const chunkSize = FETCH_ANTI_BOT ? dynamicChunkSize : NETWORK_CONFIG.BASE_CHUNK_SIZE;
        const chunk = requests.slice(i, i + chunkSize);

        let responses: FfeHttpResponse[];

        if (FETCH_ANTI_BOT) {

          await sleep(NETWORK_CONFIG.REQUEST_DELAY_MS + Math.floor(Math.random() * 30));

          const result = await fetchAllWithBackoff(
            chunk,
            c.Code(),
            dynamicChunkSize
          );

          responses = result.responses;
          dynamicChunkSize = result.chunkSize;

        } else {

          //responses = UrlFetchApp.fetchAll(chunk);
          responses = await fetchAllSafe(chunk, "club " + c.Code());

        }

        for (let r = 0; r < responses.length; r++) {

          const resp = responses[r];
          if (resp.getResponseCode() !== 200) continue;

          joueurs = joueurs.concat(
            parseFFEHtml(resp.getContentText())
          );
        }

        pagesProcessed += chunk.length;

        if (taskId) {
          putScriptCache(taskId, JSON.stringify({
            current: pagesProcessedGlobal + pagesProcessed,
            total: totalPages
          }), 600);
        }

        if (DEBUG) {
          console.log(
            "page " +
            (pagesProcessedGlobal + pagesProcessed) +
            " / " +
            totalPages +
            (FETCH_ANTI_BOT ? " | chunk=" + dynamicChunkSize : "")
          );
        }
        i += chunkSize;
      }

      pagesProcessedGlobal += totalPages_per_club;
      tousJoueurs = tousJoueurs.concat(joueurs);
    }

    return dedupeByFFE(tousJoueurs);

  } finally {

    if (DEBUG && start !== null) {
      console.log("THREADED TOTAL → " + (Date.now() - start) + " ms");
    }
  }
}

/**
 * @function fetchPlayersListClubThreadedUltra
 * @description Version optimisée du threaded :
 *              - batching réseau conservé
 *              - accumulation rapide (push)
 *              - déduplication finale optimisée (Set)
 *
 * @param {string} clubInput
 * @param {string} [taskId]
 *
 * @returns {Object[]} Liste des joueurs dédupliqués
 */
export async function fetchPlayersListClubThreadedUltra(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const start = DEBUG ? Date.now() : null;

  if (taskId) {
    putScriptCache(taskId, JSON.stringify({ current: 0, total: 1 }), 600);
  }

  try {

    const clubs = OPTIMIZED ? await resolveClubCodesFromInputUltra(clubInput) : await resolveClubCodesFromInput(clubInput);

    if (!clubs.length) return [];

    const totalClubs = clubs.length;

    // ✅ tableau unique (pas de concat en chaîne)
    const allPlayers: JoueurInstance[] = [];

    let pagesProcessedGlobal = 0;

    for (let ci = 0; ci < clubs.length; ci++) {

      const c = clubs[ci];
      let dynamicChunkSize = NETWORK_CONFIG.BASE_CHUNK_SIZE;

      const firstRequest = buildClubPageRequest(c.Code(), null, null, 1);
      const firstResponse = await executeSingleHttp(firstRequest.url, firstRequest);

      if (firstResponse.getResponseCode() !== 200) {
        throw new Error("Erreur page 1 club " + c.Code());
      }

      const firstHtml = firstResponse.getContentText();

      // ✅ push direct (plus rapide que concat)
      const parsedFirst = parseFFEHtml(firstHtml);
      for (let i = 0; i < parsedFirst.length; i++) {
        allPlayers.push(parsedFirst[i]);
      }

      const viewStateMatch = firstHtml.match(/id="__VIEWSTATE" value="([^"]+)"/);
      const viewStateGenMatch = firstHtml.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);

      if (!viewStateMatch || !viewStateGenMatch) {
        pagesProcessedGlobal++;
        continue;
      }

      const viewState = viewStateMatch[1];
      const viewStateGenerator = viewStateGenMatch[1];

      const totalPages_per_club = extractTotalPages(firstHtml);
      const totalPages = totalPages_per_club * totalClubs;

      let pagesProcessed = 1;

      if (taskId) {
        putScriptCache(taskId, JSON.stringify({
          current: pagesProcessedGlobal + pagesProcessed,
          total: totalPages
        }), 600);
      }

      if (totalPages_per_club === 1) {
        pagesProcessedGlobal += 1;
        continue;
      }

      const requests: BatchRequestItem[] = [];

      for (let page = 2; page <= totalPages_per_club; page++) {
        requests.push(
          buildClubPageRequest(c.Code(), viewState, viewStateGenerator, page)
        );
      }

      for (let i = 0; i < requests.length; ) {

        const chunkSize = FETCH_ANTI_BOT
          ? dynamicChunkSize
          : NETWORK_CONFIG.BASE_CHUNK_SIZE;

        const chunk = requests.slice(i, i + chunkSize);

        let responses: FfeHttpResponse[];

        if (FETCH_ANTI_BOT) {

          await sleep(
            NETWORK_CONFIG.REQUEST_DELAY_MS +
            Math.floor(Math.random() * 30)
          );

          const result = await fetchAllWithBackoff(
            chunk,
            c.Code(),
            dynamicChunkSize
          );

          responses = result.responses;
          dynamicChunkSize = result.chunkSize;

        } else {

          responses = await fetchAllSafe(chunk, "club " + c.Code());
        }

        // ✅ push direct au lieu de concat
        for (let r = 0; r < responses.length; r++) {

          const resp = responses[r];
          if (resp.getResponseCode() !== 200) continue;

          const parsed = parseFFEHtml(resp.getContentText());

          for (let j = 0; j < parsed.length; j++) {
            allPlayers.push(parsed[j]);
          }
        }

        pagesProcessed += chunk.length;

        if (taskId) {
          putScriptCache(taskId, JSON.stringify({
            current: pagesProcessedGlobal + pagesProcessed,
            total: totalPages
          }), 600);
        }

        if (DEBUG) {
          console.log(
            "page " +
            (pagesProcessedGlobal + pagesProcessed) +
            " / " +
            totalPages +
            (FETCH_ANTI_BOT ? " | chunk=" + dynamicChunkSize : "")
          );
        }

        i += chunkSize;
      }

      pagesProcessedGlobal += totalPages_per_club;
    }

    // ✅ déduplication finale optimisée
    return dedupeByFFE(allPlayers);

  } finally {

    if (DEBUG && start !== null) {
      console.log("THREADED ULTRA TOTAL → " + (Date.now() - start) + " ms");
    }
  }
}

/**
 * @function fetchPlayersListClubThreadedV3
 * @description Threaded version avec batching adaptatif et push direct.
 *              Micro-optimisation : ajuste le chunk dynamiquement selon perf et fin de batch.
 * @param {string} clubInput
 * @param {string} [taskId]
 * @returns {Array<Player>} Liste des joueurs dédupliqués
 */
export async function fetchPlayersListClubThreadedV3(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const start = DEBUG ? Date.now() : null;

  if (taskId) {
    putScriptCache(taskId, JSON.stringify({ current: 0, total: 1 }), 600);
  }

  try {

    const clubs = OPTIMIZED ? await resolveClubCodesFromInputUltra(clubInput) : await resolveClubCodesFromInput(clubInput);

    if (!clubs.length) return [];

    const allPlayers: JoueurInstance[] = [];
    let pagesProcessedGlobal = 0;

    for (const c of clubs) {

      let dynamicChunkSize = NETWORK_CONFIG.BASE_CHUNK_SIZE;

      // --- page 1
      const firstRequest = buildClubPageRequest(c.Code(), null, null, 1);
      const firstResponse = await executeSingleHttp(firstRequest.url, firstRequest);

      if (firstResponse.getResponseCode() !== 200) {
        throw new Error("Erreur page 1 club " + c.Code());
      }

      const firstHtml = firstResponse.getContentText();
      const parsedFirst = parseFFEHtml(firstHtml);
      for (let p of parsedFirst) allPlayers.push(p);

      const viewStateMatch = firstHtml.match(/id="__VIEWSTATE" value="([^"]+)"/);
      const viewStateGenMatch = firstHtml.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);
      if (!viewStateMatch || !viewStateGenMatch) {
        pagesProcessedGlobal++;
        continue;
      }

      let viewState = viewStateMatch[1];
      let viewStateGenerator = viewStateGenMatch[1];

      const totalPages_per_club = extractTotalPages(firstHtml);
      const totalPages = totalPages_per_club * clubs.length;

      let pagesProcessed = 1;
      if (taskId) {
        putScriptCache(taskId, JSON.stringify({
          current: pagesProcessedGlobal + pagesProcessed,
          total: totalPages
        }), 600);
      }

      if (totalPages_per_club === 1) {
        pagesProcessedGlobal++;
        continue;
      }

      // --- construire toutes les requêtes pour les pages suivantes
      const requests: BatchRequestItem[] = [];
      for (let page = 2; page <= totalPages_per_club; page++) {
        requests.push(buildClubPageRequest(c.Code(), viewState, viewStateGenerator, page));
      }

      // --- batching adaptatif
      for (let i = 0; i < requests.length; ) {

        // chunk réel (limite fin de batch)
        const chunkSize = Math.min(dynamicChunkSize, requests.length - i);
        const chunk = requests.slice(i, i + chunkSize);

        let responses: FfeHttpResponse[];

        if (FETCH_ANTI_BOT) {
          await sleep(NETWORK_CONFIG.REQUEST_DELAY_MS + Math.floor(Math.random() * 30));
          const result = await fetchAllWithBackoff(chunk, c.Code(), dynamicChunkSize);
          responses = result.responses;
          dynamicChunkSize = result.chunkSize;
        } else {
          responses = await fetchAllSafe(chunk, "club " + c.Code());
        }

        const batchStart = Date.now();

        // --- push direct
        for (let resp of responses) {
          if (resp.getResponseCode() !== 200) continue;
          const parsed = parseFFEHtml(resp.getContentText());
          for (let j of parsed) allPlayers.push(j);
        }

        pagesProcessed += chunk.length;

        if (taskId) {
          putScriptCache(taskId, JSON.stringify({
            current: pagesProcessedGlobal + pagesProcessed,
            total: totalPages
          }), 600);
        }

        // --- micro-optimisation : ajustement dynamique chunk
        if (!FETCH_ANTI_BOT) {
          const batchDuration = Date.now() - batchStart;
          if (batchDuration < 6000 && dynamicChunkSize < NETWORK_CONFIG.MAX_CHUNK_SIZE) {
            dynamicChunkSize++;
          } else if (batchDuration > 10000 && dynamicChunkSize > NETWORK_CONFIG.MIN_CHUNK_SIZE) {
            dynamicChunkSize--;
          }
        }

        if (DEBUG) {
          console.log(
            "page " + (pagesProcessedGlobal + pagesProcessed) +
            " / " + totalPages +
            (FETCH_ANTI_BOT ? " | chunk=" + dynamicChunkSize : "")
          );
        }

        i += chunkSize;
      }

      pagesProcessedGlobal += totalPages_per_club;
    }

    // --- déduplication finale
    return dedupeByFFE(allPlayers);

  } finally {
    if (DEBUG && start !== null) {
      console.log("THREADED V3 TOTAL → " + (Date.now() - start) + " ms");
    }
  }
}

/**
 * @function fetchPlayersListClubThreadedV4
 * @description Threaded ultra-optimisé avec chunk adaptatif et déduplication partielle.
 * @param {string} clubInput
 * @param {string} [taskId]
 * @returns {Array<Player>} Joueurs dédupliqués
 */
export async function fetchPlayersListClubThreadedV4(clubInput: string, taskId?: string): Promise<JoueurInstance[]> {

  const start = DEBUG ? Date.now() : null;

  if (taskId) putScriptCache(taskId, JSON.stringify({ current: 0, total: 1 }), 600);

  const clubs = OPTIMIZED ? await resolveClubCodesFromInputUltra(clubInput) : await resolveClubCodesFromInput(clubInput);
  if (!clubs.length) return [];

  const allPlayers: JoueurInstance[] = [];
  let pagesProcessedGlobal = 0;

  for (const c of clubs) {

    let dynamicChunkSize = NETWORK_CONFIG.BASE_CHUNK_SIZE;
    let viewState: string | null = null;
    let viewStateGenerator: string | null = null;

    // --- Page 1
    const firstReq = buildClubPageRequest(c.Code(), null, null, 1);
    const firstResp = await executeSingleHttp(firstReq.url, firstReq);

    if (firstResp.getResponseCode() !== 200) throw new Error("Erreur page 1 club " + c.Code());

    const firstHtml = firstResp.getContentText();
    for (let p of parseFFEHtml(firstHtml)) allPlayers.push(p);

    const vsMatch = firstHtml.match(/id="__VIEWSTATE" value="([^"]+)"/);
    const vsGenMatch = firstHtml.match(/id="__VIEWSTATEGENERATOR" value="([^"]+)"/);
    if (vsMatch && vsGenMatch) { viewState = vsMatch[1]; viewStateGenerator = vsGenMatch[1]; }

    const totalPagesPerClub = extractTotalPages(firstHtml);
    const totalPages = totalPagesPerClub * clubs.length;

    let pagesProcessed = 1;
    if (taskId) putScriptCache(taskId, JSON.stringify({ current: pagesProcessedGlobal + pagesProcessed, total: totalPages }), 600);
    if (totalPagesPerClub === 1) { pagesProcessedGlobal++; continue; }

    const requests: BatchRequestItem[] = [];
    for (let page = 2; page <= totalPagesPerClub; page++) {
      requests.push(buildClubPageRequest(c.Code(), viewState, viewStateGenerator, page));
    }

    // Processing synchrone par batch garanti à 100%
    // ✅ On retire l'incrémentation du header de la boucle
    for (let i = 0; i < requests.length; ) {

      const chunkSize = Math.min(dynamicChunkSize, requests.length - i);
      const chunk = requests.slice(i, i + chunkSize);

      let responses: FfeHttpResponse[];
      const batchStart = Date.now();

      if (FETCH_ANTI_BOT) {
        await sleep(NETWORK_CONFIG.REQUEST_DELAY_MS + Math.floor(Math.random() * 30));
        const result = await fetchAllWithBackoff(chunk, c.Code(), dynamicChunkSize);
        responses = result.responses;
        dynamicChunkSize = result.chunkSize;
      } else {
        responses = await fetchAllSafe(chunk, "club " + c.Code());
      }

      // Extraction immédiate du batch courant
      const seenPartial = new Set<string>();
      for (let resp of responses) {
        if (resp.getResponseCode() !== 200) continue;
        const parsed = parseFFEHtml(resp.getContentText());
        for (let j of parsed) {
          const id = j.NrFFE();
          if (id && !seenPartial.has(id)) {
            seenPartial.add(id);
            allPlayers.push(j);
          }
        }
      }

      pagesProcessed += chunk.length;

      // ✅ On avance 'i' strictement du nombre d'éléments traités
      i += chunk.length;

      if (taskId) putScriptCache(taskId, JSON.stringify({ current: pagesProcessedGlobal + pagesProcessed, total: totalPages }), 600);

      // Adaptation dynamique du chunk (APRÈS avoir avancé l'index)
      if (!FETCH_ANTI_BOT) {
        const duration = Date.now() - batchStart;
        if (duration < 5000 && dynamicChunkSize < NETWORK_CONFIG.MAX_CHUNK_SIZE) dynamicChunkSize++;
        else if (duration > 9000 && dynamicChunkSize > NETWORK_CONFIG.MIN_CHUNK_SIZE) dynamicChunkSize--;
      }

      if (DEBUG) console.log("page " + (pagesProcessedGlobal + pagesProcessed - 1) + " / " + totalPages + (FETCH_ANTI_BOT ? " | chunk=" + dynamicChunkSize : ""));
    }

    pagesProcessedGlobal += totalPagesPerClub;
  }

  return dedupeByFFE(allPlayers);
}

/*************************************************************
 * RESOLUTION CLUB INPUT → LISTE CLUBCODES XYYYYY
 *************************************************************/

/**
 * @function resolveClubCodesFromInput
 * @description Résout les codes clubs via requêtes batch (fetchAll).
 * @param {string} clubInput
 * @returns {Array<Club>}
 */
export async function resolveClubCodesFromInput(clubInput: string): Promise<ClubInstance[]> {

  const variantes = buildSearchVariantes(clubInput);

  let clubs: ClubInstance[] = [];

  for (let i = 0; i < variantes.length; i++) {

    try {

      clubs = await fetchClubRef(variantes[i]);

      if (clubs && clubs.length > 0) {
        break;
      }

    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (DEBUG) console.log(message);
    }
  }

  if (!clubs || clubs.length === 0) {
    throw new Error("Club introuvable : " + clubInput);
  }

  // 🔽 reste inchangé
  for (const c of clubs) {

    await sleep(10);

    const resp = await executeSingleHttp(
      "https://www.echecs.asso.fr/FicheClub.aspx?Ref=" + c.Ref(),
      { muteHttpExceptions: true }
    );

    if (resp.getResponseCode() !== 200) continue;

    const html = resp.getContentText();

    const match = html.match(
      /FicheComite\.aspx\?Ref=[^"]+">([A-Z][A-Z0-9]{5})/
    );

    if (match && typeof c.setCode === "function") {
      c.setCode(match[1]);
    }

  }

  return clubs;
}

/**
 * @function resolveClubCodesFromInputUltra
 * @description Optimized resolveClubCodesFromInput
 * @param {string} clubInput
 * @returns {Array<Club>}
 */
export async function resolveClubCodesFromInputUltra(clubInput: string): Promise<ClubInstance[]> {

  const variantes = buildSearchVariantes(clubInput);

  if (clubInput.includes(" ")) {
    variantes.push(clubInput.replace(/\s+/g, "-"));
  }

  let clubs: ClubInstance[] = [];

  for (let i = 0; i < variantes.length; i++) {

    try {

      clubs = await fetchClubRef(variantes[i]);

      if (clubs && clubs.length > 0) {
        break;
      }

    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      if (DEBUG) console.log(message);
    }
  }

  if (!clubs || clubs.length === 0) {
    throw new Error("Club introuvable : " + clubInput);
  }

  // --- batch résolution inchangée ---
  const requests: BatchRequestItem[] = clubs.map(c => ({
    url: "https://www.echecs.asso.fr/FicheClub.aspx?Ref=" + c.Ref(),
    method: "get",
    muteHttpExceptions: true
  }));

  const responses = await fetchAllSafe(requests, "resolve clubs");

  responses.forEach((resp, i) => {

    if (resp.getResponseCode() !== 200) return;

    const html = resp.getContentText();

    const match = html.match(
      /FicheComite\.aspx\?Ref=[^"]+">([A-Z][A-Z0-9]{5})/
    );

    if (match) {
      clubs[i].setCode(match[1]);
    }

  });

  return clubs;
}

/*************************************************************
 * FACTORISATION REQUETE CLUB
 *************************************************************/

/**
 * @function buildClubPageRequest
 * @description Construit une requête HTTP pour pagination des joueurs d'un club.
 * @param {string} codeClub
 * @param {string|null} viewState
 * @param {string|null} viewStateGenerator
 * @param {number} page
 * @returns {object} Requête compatible UrlFetchApp
 */
export function buildClubPageRequest(
  codeClub: string,
  viewState: string | null,
  viewStateGenerator: string | null,
  page: number
): BatchRequestItem {

   //if(DEBUG) { console.log(JSON.stringify(HTTP_CONFIG.OPTIONS_GET)); }
  const listUrl =
    "https://www.echecs.asso.fr/ListeJoueurs.aspx?Action=CLUBCODE&ClubCode=" +
    codeClub;

  if (page === 1) {
    return {
      ...HTTP_CONFIG.OPTIONS_GET,
      url: listUrl
    };
  }

  return {
    url: listUrl,
    method: "post",
    payload: {
      "__VIEWSTATE": viewState || "",
      "__VIEWSTATEGENERATOR": viewStateGenerator || "",
      "__EVENTTARGET": "ctl00$ContentPlaceHolderMain$PagerHeader",
      "__EVENTARGUMENT": page.toString()
    },
    muteHttpExceptions: true
  };
}

/*************************************************************
 * SUPRESSION DOUBLONS
 *************************************************************/

export function dedupeByFFE(joueurs: JoueurInstance[]): JoueurInstance[] {
  if (!OPTIMIZED) {
    const map: Record<string, JoueurInstance> = {};

    joueurs.forEach(j => {
      if (j.NrFFE()) {
        map[j.NrFFE()] = j;
      }
    });

    return Object.values(map);
  } else {
    const seen = new Set<string>();
    const result: JoueurInstance[] = [];

    for (let i = 0; i < joueurs.length; i++) {

      const id = joueurs[i].NrFFE();

      if (id && !seen.has(id)) {
        seen.add(id);
        result.push(joueurs[i]);
      }
    }

    return result;
  }
}

/*************************************************************
 * ENRICHISSEMENT FIDE
 *************************************************************/
export async function enrichWithFideIds(joueurs: JoueurInstance[]): Promise<void> {
  if (!WITH_FIDE) return;
  for (const j of joueurs) {
    try {
      const ffeId = await getFFEId(j);
      if (!ffeId) {
        j.m_idFIDE = "?";
        continue;
      }

      const ficheResp = await executeSingleHttp(`https://www.echecs.asso.fr/FicheJoueur.aspx?Id=${ffeId}`);
      const ficheHtml = ficheResp.getContentText();
      const fideMatch = ficheHtml.match(/ratings\.fide\.com\/profile\/(\d+)/);
      j.m_idFIDE = fideMatch ? fideMatch[1] : "?";

    } catch (e: unknown) {
      console.log(`Erreur pour ${j.NP()}: ${e}`);
      j.m_idFIDE = "?";
    }
  }
}

export async function getFFEId(joueur: JoueurInstance): Promise<string | null> {
  const searchUrl = `https://www.echecs.asso.fr/ListeJoueurs.aspx?Action=FFE&JrNom=${encodeURIComponent(joueur.NP().split(" ")[0])}&JrPrenom=${encodeURIComponent(joueur.NP().split(" ")[1] || "")}`;
  const resp = await executeSingleHttp(searchUrl);
  const html = decodeHTMLEntities(resp.getContentText());

  // On récupère le vrai Id depuis le lien "FicheJoueur.aspx?Id=..."
  const match = html.match(/FicheJoueur\.aspx\?Id=(\d+)/);
  if (match) return match[1];
  return null;
}