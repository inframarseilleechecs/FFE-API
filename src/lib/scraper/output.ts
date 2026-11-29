import {
  ffeRechercheClubJoueurs,
  ffeRechercheClubRef,
  ffeRechercheNominal,
  ffeRechercheNominalClub
} from "./business";
import { getScriptCacheValue } from "./fetcher";
import { ClubJSON, ClubInstance, JoueurJSON, JoueurInstance } from "./model";

export interface SearchProgressData {
  current: number;
  total: number;
}

export interface JoueursJsonResponse {
  count?: number;
  joueurs?: JoueurJSON[];
  error?: string;
}

export interface ClubsJsonResponse {
  count?: number;
  clubs?: ClubJSON[];
  error?: string;
}

/*************************************************************
 * COUCHE JSON
 *************************************************************/
export async function RECHERCHE_FFE_NOMINAL_JSON(
  nom: string,
  prenom: string
): Promise<JoueursJsonResponse> {
  const result = await ffeRechercheNominal(nom, prenom);
  if (result.error) return { error: result.error };

  const joueurs = result.joueurs || [];
  return {
    count: joueurs.length,
    joueurs: joueurs.map(j => j.toJSON())
  };
}

export async function RECHERCHE_FFE_NOMINAL_CLUB_JSON(
  nom: string,
  prenom: string,
  club: string
): Promise<JoueursJsonResponse> {
  const result = await ffeRechercheNominalClub(nom, prenom, club);
  if (result.error) return { error: result.error };

  const joueurs = result.joueurs || [];
  return {
    count: joueurs.length,
    joueurs: joueurs.map(j => j.toJSON())
  };
}

export async function RECHERCHE_FFE_CLUB_REF_JSON(club: string): Promise<ClubsJsonResponse> {
  const result = await ffeRechercheClubRef(club);

  if (result.error) {
    return { error: result.error, count: 0, clubs: [] };
  }

  const clubs = result.clubs || [];
  return {
    count: clubs.length,
    clubs: clubs.map(c => c.toJSON())
  };
}

export async function RECHERCHE_FFE_CLUB_JOUEURS_JSON(
  club: string,
  taskId?: string
): Promise<JoueursJsonResponse> {
  const result = await ffeRechercheClubJoueurs(club, taskId); // Propagation

  if (result.error) {
    return { error: result.error, count: 0, joueurs: [] };
  }

  const joueurs = result.joueurs || [];
  return {
    count: joueurs.length,
    joueurs: joueurs.map(j => j.toJSON())
  };
}

/*************************************************************
 * POLLING VIA CACHE SERVICE
 *************************************************************/
export function getSearchProgress(taskId: string): SearchProgressData | null {

  const progressStr = getScriptCacheValue(taskId);

  console.log("PROGRESS READ → " + progressStr);

  if (progressStr) {
    return JSON.parse(progressStr) as SearchProgressData;
  }

  return null;
}

/**************************************
 * API EXPOSEE AUX TESTS
 **************************************/

export async function RECHERCHE_FFE_NOMINAL(nom: string, prenom: string): Promise<string> {
  const result = await ffeRechercheNominal(nom, prenom);
  if (result.error) return result.error;

  const joueurs = result.joueurs || [];
  if (joueurs.length === 1)
    return joueurs[0].toString();

  return formatHomonymes(joueurs);
}


export async function RECHERCHE_FFE_NOMINAL_CLUB(
  nom: string,
  prenom: string,
  club: string
): Promise<string> {
  const result = await ffeRechercheNominalClub(nom, prenom, club);
  if (result.error) return result.error;

  const joueurs = result.joueurs || [];
  if (joueurs.length === 1)
    return joueurs[0].toString();

  return formatHomonymes(joueurs);
}

export async function RECHERCHE_FFE_CLUB_REF(club: string): Promise<string> {
  const result = await ffeRechercheClubRef(club);
  if (result.error) return result.error;

  const clubs = result.clubs || [];
  if (clubs.length === 1)
    return clubs[0].toString();

  return formatListeClubs(clubs);
}


export async function RECHERCHE_FFE_CLUB_JOUEURS(club: string): Promise<string> {
  const result = await ffeRechercheClubJoueurs(club);
  if (result.error) return result.error;

  const joueurs = result.joueurs || [];
  if (joueurs.length === 1)
    return joueurs[0].toString();

  return formatHomonymes(joueurs);
}

export async function RECHERCHE_FFE_JOUEURS_MARSEILLE(): Promise<string> {
  const joueurs = await RECHERCHE_FFE_CLUB_JOUEURS("Marseille-Echecs");
  return joueurs;
}

/*************************************************************
 * UTILITAIRES AFFICHAGE STRING
 *************************************************************/
export function formatListeJoueurs(joueurs: JoueurInstance[]): string {
  return joueurs.map((j, i) => (i + 1) + ") " + j.toString()).join("\n");
}

// Format pour homonymes : "Attention : Homonymes (n)" + liste
export function formatHomonymes(joueurs: JoueurInstance[]): string {

  if (!joueurs || !joueurs.length) return "";

  const count = joueurs.length;

  const lignes = joueurs.map((j, i) =>
    `   ${i + 1}) ${j.toString()}`
  );

  return `Homonymes (${count})\n${lignes.join("\n")}`;
}

export function formatListeClubs(clubs: ClubInstance[]): string {
  if (!clubs || !clubs.length) return "";
  const count = clubs.length;
  const lines = clubs.map((c, i) => (i + 1) + ") " + c.toString());
  return `Attention : Plusieurs clubs (${count})\n` + lines.join("\n");
}