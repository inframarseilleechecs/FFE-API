import { WITH_FIDE } from "./config";
import {
  enrichWithFideIds,
  fetchPlayersList,
  fetchPlayersListClub,
  resolveClubCodesFromInput
} from "./fetcher";
import { ClubInstance, JoueurInstance } from "./model";
import { normalizeForMatch } from "./normalization";

export interface FfeRechercheJoueursResult {
  joueurs?: JoueurInstance[];
  count?: number;
  error?: string;
}

export interface FfeRechercheClubsResult {
  clubs?: ClubInstance[];
  count?: number;
  error?: string;
}

/*************************************************************
 * SERVICES METIER
 *************************************************************/
export async function ffeRechercheNominal(nom: string, prenom: string): Promise<FfeRechercheJoueursResult> {
  if (!nom) return { error: "Paramètre 'Nom' manquant" };

  let joueurs = await fetchPlayersList(nom, prenom);

  if (!joueurs.length) return { error: "Joueur Non trouvé" };

  if (WITH_FIDE) {
    await enrichWithFideIds(joueurs); // <-- ne pas réassigner
  }

  return { joueurs: joueurs };
}

export async function ffeRechercheNominalClub(
  nom: string,
  prenom: string,
  club: string
): Promise<FfeRechercheJoueursResult> {
  if (!nom) return { error: "Paramètre 'Nom' manquant" };
  if (!club) return { error: "Paramètre 'Club' manquant" };

  const clubCible = normalizeForMatch(club);
  let joueurs = await fetchPlayersList(nom, prenom);

  joueurs = joueurs.filter(j => normalizeForMatch(j.Club()).includes(clubCible));

  if (!joueurs.length) return { error: "Joueur non trouvé dans ce club" };

  if (WITH_FIDE) {
    await enrichWithFideIds(joueurs); // <-- ne pas réassigner
  }

  return { joueurs: joueurs };
}

export async function ffeRechercheClubRef(club: string): Promise<FfeRechercheClubsResult> {
  if (!club) return { error: "Paramètre 'Club' manquant" };

  try {
    //const clubs = fetchClubRef(club);
    const clubs = await resolveClubCodesFromInput(club);
    if (!clubs || clubs.length === 0) {
      return { error: "Aucun club trouvé", count: 0, clubs: [] };
    }

    return { clubs: clubs, count: clubs.length };

  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: message, count: 0, clubs: [] };
  }
}

export async function ffeRechercheClubJoueurs(
  club: string,
  taskId?: string
): Promise<FfeRechercheJoueursResult> {
  if (!club) return { error: "Paramètre 'Club' manquant" };

  try {
    //const joueurs = fetchPlayersListClub(club);
    const joueurs = await fetchPlayersListClub(club, taskId); // Propagation

    if (!joueurs || joueurs.length === 0) {
      return { error: "Aucun joueur trouvé pour ce club", count: 0, joueurs: [] };
    }

    if (WITH_FIDE) {
      await enrichWithFideIds(joueurs);
    }

    return { joueurs: joueurs, count: joueurs.length };

  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    return { error: message, count: 0, joueurs: [] };
  }
}