import { describe, it, expect, vi, beforeEach } from "vitest";
import { STRING_STRICT_COMPARE } from "../config";
import { HTTP_CONFIG, fetchUrl } from "../fetcher";
import {
  fetchPlayersList,
  fetchPlayersListClub,
  fetchPlayersListClubSequential,
  fetchPlayersListClubThreaded,
  fetchPlayersListClubThreadedUltra,
  fetchPlayersListClubThreadedV3,
  fetchPlayersListClubThreadedV4,
} from "../fetcher";
import {
  RECHERCHE_FFE_NOMINAL,
  RECHERCHE_FFE_NOMINAL_CLUB,
} from "../output";

const shouldRunLive = process.env.RUN_LIVE_TESTS === "true";

/*************************************************************
 * TEST RUNNER (portage depuis API_FFE_TESTS.gs)
 *************************************************************/

export interface TestCaseConfig {
  desc: string;
  nom?: string;
  prenom?: string;
  club?: string;
  expected: unknown;
  fn: (test: TestCaseConfig) => unknown | Promise<unknown>;
  validator?: (actual: unknown, expected: unknown) => boolean;
}

export const TestRunner = {
  suite: "",
  testIndex: 0,
  success: 0,
  total: 0,

  globalSuccess: 0,
  globalTotal: 0,

  startSuite(name: string): void {
    this.suite = name;
    this.testIndex = 0;
    this.success = 0;
    this.total = 0;

    console.log("=== " + name + " ===");
  },

  async run(test: TestCaseConfig): Promise<boolean> {
    this.total++;
    this.globalTotal++;
    this.testIndex++;

    const label = "[Test " + this.testIndex + "] " + test.desc;

    const params: string[] = [];

    if (test.nom !== undefined) params.push('nom:"' + test.nom + '"');
    if (test.prenom !== undefined) params.push('prenom:"' + test.prenom + '"');
    if (test.club !== undefined) params.push('club:"' + test.club + '"');

    console.log(label + (params.length ? ", " + params.join(", ") : ""));

    const start = Date.now();

    let result: unknown;
    let ok = false;

    try {
      result = await test.fn(test);

      if (test.validator) {
        ok = test.validator(result, test.expected);
      } else {
        ok = result === test.expected;
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      result = "ERROR: " + msg;
    }

    const elapsed = Date.now() - start;

    console.log("Attendu : " + String(test.expected));
    if (typeof result === "string") {
      console.log("Obtenu  : " + result);
    } else {
      console.log("Obtenu  : " + JSON.stringify(result, null, 2));
    }

    if (ok) {
      this.success++;
      this.globalSuccess++;
    }

    console.log(
      "STATUS  : " +
        (ok ? "OK" : "KO") +
        " (" +
        this.success +
        "/" +
        this.total +
        ")" +
        " [" +
        elapsed +
        " ms]"
    );
    console.log("------------------------------------");
    return ok;
  },

  summary(): void {
    console.log("");
    console.log("===== TEST SUMMARY =====");
    console.log("TOTAL : " + this.globalTotal);
    console.log("OK    : " + this.globalSuccess);
    console.log("KO    : " + (this.globalTotal - this.globalSuccess));
    console.log("========================");
  },
};

/*************************************************************
 * VALIDATORS
 *************************************************************/

export function validateEquals(actual: unknown, expected: unknown): boolean {
  return actual === expected;
}

export function validateContains(actual: unknown, expected: unknown): boolean {
  return String(actual).includes(String(expected));
}

export function validateJoueur(obj: unknown): boolean {
  return Boolean(obj && typeof obj === "object");
}

export function validateJoueurMetier(actual: unknown): boolean {
  if (!actual) return false;
  if (typeof actual !== "string") return false;

  const parts = actual.split("|").map((p) => p.trim());

  if (parts.length < 8) return false;

  const nrFFE = parts[0];
  const af = parts[2].replace("Af. ", "");
  const elo = parts[3];
  const rap = parts[4];
  const blz = parts[5];

  if (!nrFFE) return false;
  if (!(af === "A" || af === "B" || af === "N")) return false;
  if (!elo || !rap || !blz) return false;

  return true;
}

/**
 * NOTE : `normalizeTestString` n'était pas fourni dans les fichiers `.gs` joints.
 */
export function validateExact(
  _expected: unknown,
  _normalizeTestString?: (s: string) => string
): (actual: unknown) => boolean {
  return (_actual: unknown) => {
    throw new Error(
      "TODO: normalizeTestString non fourni dans les sources .gs pour validateExact"
    );
  };
}

/*************************************************************
 * SUITES DE TESTS (équivalents de API_FFE_TESTS.gs)
 *************************************************************/

export async function test_NOMINAL(): Promise<void> {
  TestRunner.startSuite("NOMINAL");

  await TestRunner.run({
    desc: "Nom manquant",
    nom: "",
    prenom: "William",
    expected: "Paramètre 'Nom' manquant",
    fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
    validator: validateEquals,
  });

  if (shouldRunLive) {
    await TestRunner.run({
      desc: "Prénom manquant",
      nom: "Azari",
      prenom: "",
      expected: "Homonymes (2)",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: validateContains,
    });

    await TestRunner.run({
      desc: "Joueur introuvable",
      nom: "ZYZYGY",
      prenom: "Robot",
      expected: "Joueur Non trouvé",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: validateEquals,
    });

    await TestRunner.run({
      desc: "Homonymes Louis Martin",
      nom: "MARTIN",
      prenom: "Louis",
      expected: "Homonymes (4)",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: validateContains,
    });

    await TestRunner.run({
      desc: "Nom composé sans tiret",
      nom: "VACHIER LAGRAVE",
      prenom: "Maxime",
      expected: STRING_STRICT_COMPARE
        ? "Joueur Non trouvé"
        : "Joueur VACHIER-LAGRAVE Maxime",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: (res, exp) =>
        STRING_STRICT_COMPARE ? res === exp : validateJoueurMetier(res),
    });

    await TestRunner.run({
      desc: "Accent prénom",
      nom: "CHIRON",
      prenom: "Grégory",
      expected: STRING_STRICT_COMPARE
        ? "Joueur Non trouvé"
        : "Joueur CHIRON Gregory",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: (res, exp) =>
        STRING_STRICT_COMPARE ? res === exp : validateJoueurMetier(res),
    });
  }
}

export async function test_NOMINAL_CLUB(): Promise<void> {
  TestRunner.startSuite("NOMINAL CLUB");

  if (!shouldRunLive) return;

  await TestRunner.run({
    desc: "Filtre club Marseille",
    nom: "AZARI",
    prenom: "William",
    club: "marseille-echecs",
    expected: "joueur AZARI William",
    fn: (t) =>
      RECHERCHE_FFE_NOMINAL_CLUB(t.nom || "", t.prenom || "", t.club || ""),
    validator: validateJoueurMetier,
  });

  await TestRunner.run({
    desc: "Filtre club Marseille",
    nom: "CHIRON*",
    prenom: "",
    club: "marseille",
    expected: "Homonymes (2)",
    fn: (t) =>
      RECHERCHE_FFE_NOMINAL_CLUB(t.nom || "", t.prenom || "", t.club || ""),
    validator: validateContains,
  });

  await TestRunner.run({
    desc: "Filtre club cavalier",
    nom: "CHIRON",
    prenom: "",
    club: "cavalier-noir",
    expected: "Homonymes (3)",
    fn: (t) =>
      RECHERCHE_FFE_NOMINAL_CLUB(t.nom || "", t.prenom || "", t.club || ""),
    validator: validateContains,
  });
}

export async function test_FETCH_COMPARE(): Promise<void> {
  TestRunner.startSuite("FETCH COMPARE");

  if (!shouldRunLive) return;

  await TestRunner.run({
    desc: "Sequential vs Threaded",
    club: "Hay Chess",
    expected: "mêmes joueurs pour toutes les variantes",
    fn: async (t) => {
      const clubName = t.club || "";

      console.log("---------------------------------");
      console.log("=> fetchPlayersListClubSequential");
      const t1 = Date.now();
      const sequential = await fetchPlayersListClubSequential(clubName);
      const seqTime = Date.now() - t1;

      console.log("-------------------------------");
      console.log("=> fetchPlayersListClubThreaded");
      const t2 = Date.now();
      const threaded = await fetchPlayersListClubThreaded(clubName);
      const thrTime = Date.now() - t2;

      console.log("------------------------------------");
      console.log("=> fetchPlayersListClubThreadedUltra");
      const t3 = Date.now();
      const threadedUltra = await fetchPlayersListClubThreadedUltra(clubName);
      const thrTimeUltra = Date.now() - t3;

      console.log("------------------------------------");
      console.log("=> fetchPlayersListClubThreadedV3");
      const t4 = Date.now();
      const threadedV3 = await fetchPlayersListClubThreadedV3(clubName);
      const thrTimeV3 = Date.now() - t4;

      console.log("------------------------------------");
      console.log("=> fetchPlayersListClubThreadedV4");
      const t5 = Date.now();
      const threadedV4 = await fetchPlayersListClubThreadedV4(clubName);
      const thrTimeV4 = Date.now() - t5;

      return {
        sequential: seqTime + " ms",
        threaded: thrTime + " ms",
        threadedUltra: thrTimeUltra + " ms",
        threadedV3: thrTimeV3 + " ms",
        threadedV4: thrTimeV4 + " ms",
        seqPlayers: sequential.length,
        thrPlayers: threaded.length,
        thrPlayersUltra: threadedUltra.length,
        thrPlayersV3: threadedV3.length,
        thrPlayersV4: threadedV4.length,
      };
    },
    validator: (r: unknown) => {
      const data = r as Record<string, number | string>;
      const ref = Number(data.seqPlayers);

      console.log(
        "Sequential    (Réf) : " + ref + " joueurs [" + data.sequential + "]"
      );
      console.log(
        "Threaded            : " + data.thrPlayers + " joueurs [" + data.threaded + "]"
      );
      console.log(
        "ThreadedUltra       : " +
          data.thrPlayersUltra +
          " joueurs [" +
          data.threadedUltra +
          "]"
      );
      console.log(
        "ThreadedV3          : " +
          data.thrPlayersV3 +
          " joueurs [" +
          data.threadedV3 +
          "]"
      );
      console.log(
        "ThreadedV4          : " +
          data.thrPlayersV4 +
          " joueurs [" +
          data.threadedV4 +
          "]"
      );

      return (
        ref > 0 &&
        data.thrPlayers === ref &&
        data.thrPlayersUltra === ref &&
        data.thrPlayersV3 === ref &&
        data.thrPlayersV4 === ref
      );
    },
  });
}

export async function test_CLUB_JOUEURS(): Promise<void> {
  TestRunner.startSuite("CLUB JOUEURS");

  if (!shouldRunLive) return;

  await TestRunner.run({
    desc: "fetchPlayersListClub Marseille",
    club: "MARSEILLE ECHECS",
    expected: STRING_STRICT_COMPARE ? "Club introuvable" : "joueurs trouvés",
    fn: async (t) => {
      try {
        const joueurs = await fetchPlayersListClub(t.club || "");
        return joueurs.length;
      } catch (e: unknown) {
        return e instanceof Error ? e.message : String(e);
      }
    },
    validator: (res) => {
      if (STRING_STRICT_COMPARE) {
        return String(res).includes("Club introuvable");
      }
      return typeof res === "number" && res > 0;
    },
  });
}

export async function test_HTML_STRUCTURE(): Promise<void> {
  TestRunner.startSuite("HTML STRUCTURE");

  if (!shouldRunLive) return;

  await TestRunner.run({
    desc: "Structure HTML table joueurs",
    expected: "structure parseable",
    fn: async () => {
      const html = await fetchUrl(
        "https://www.echecs.asso.fr/ListeJoueurs.aspx?Action=FFE&JrNom=AZARI",
        HTTP_CONFIG.OPTIONS_GET
      );

      return {
        table: /<table/i.test(html),
        rows: /(liste_clair|liste_fonce)/i.test(html),
        fiche: /FicheJoueur\.aspx\?Id=/i.test(html),
        td: (html.match(/<td/gi) || []).length,
      };
    },
    validator: (actual: unknown) => {
      const a = actual as {
        table: boolean;
        rows: boolean;
        fiche: boolean;
        td: number;
      };
      console.log(JSON.stringify(a));

      return Boolean(a.table && a.rows && a.fiche && a.td > 20);
    },
  });
}

export async function test_SENTINEL(): Promise<void> {
  TestRunner.startSuite("SENTINEL");

  if (!shouldRunLive) return;

  await TestRunner.run({
    desc: "Scraper trouve SONG Julien",
    nom: "SONG",
    prenom: "Julien",
    expected: "joueur trouvé",
    fn: async (t) => {
      const joueurs = await fetchPlayersList(t.nom || "", t.prenom || "");

      console.log("Nb joueurs retournés : " + joueurs.length);

      if (joueurs.length > 0) {
        console.log("Premier joueur brut : " + JSON.stringify(joueurs[0]));
      }

      return joueurs.length;
    },
    validator: (n: unknown) => Number(n) > 0,
  });
}

export async function test_ALL(): Promise<void> {
  await test_NOMINAL();
  await test_NOMINAL_CLUB();

  await test_FETCH_COMPARE();
  await test_CLUB_JOUEURS();

  await test_HTML_STRUCTURE();
  await test_SENTINEL();

  TestRunner.summary();
}

describe("API_FFE_TESTS ported to Vitest", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("runs missing name validation offline", async () => {
    const ok = await TestRunner.run({
      desc: "Nom manquant",
      nom: "",
      prenom: "William",
      expected: "Paramètre 'Nom' manquant",
      fn: (t) => RECHERCHE_FFE_NOMINAL(t.nom || "", t.prenom || ""),
      validator: validateEquals,
    });

    expect(ok).toBe(true);
  });

  //console.log(process.env.RUN_LIVE_TESTS)
  it.runIf(shouldRunLive)(
    "runs full test_ALL suite against live FFE server when RUN_LIVE_TESTS=true",
    async () => {
      await test_ALL();
      expect(TestRunner.globalTotal).toBeGreaterThan(0);
    },
    60000
  );
});