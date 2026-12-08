import { WITH_FIDE } from "./config";

/*************************************************************
 * Classe Joueur
 *************************************************************/
export interface JoueurJSON {
  nrFFE: string;
  np: string;
  af: string;
  elo: string;
  rapide: string;
  blitz: string;
  cat: string;
  club: string;
  lienFFE: string | null;
  lienFIDE?: string | null;
}

export function Joueur(
  this: JoueurInstance,
  nrFFE?: string,
  np?: string,
  af?: string,
  elo?: string,
  rapide?: string,
  blitz?: string,
  cat?: string,
  M?: string,
  club?: string,
  idFFE?: string
): void {
  this.m_nrFFE  = nrFFE  || "";
  this.m_np     = np     || "";
  this.m_af     = af     || "";
  this.m_elo    = elo    || "0";
  this.m_rapide = rapide || "0";
  this.m_blitz  = blitz  || "0";
  this.m_cat    = cat    || "";
  this.m_M      = M      || "";
  this.m_club   = club   || "Sans club";
  this.m_idFFE  = idFFE  || "";
  this.m_idFIDE = "";
}

export interface JoueurInstance {
  m_nrFFE: string;
  m_np: string;
  m_af: string;
  m_elo: string;
  m_rapide: string;
  m_blitz: string;
  m_cat: string;
  m_M: string;
  m_club: string;
  m_idFFE: string;
  m_idFIDE: string;
  NrFFE(): string;
  NP(): string;
  Af(): string;
  Elo(): string;
  Rapide(): string;
  Blitz(): string;
  Cat(): string;
  M(): string;
  Club(): string;
  IdFFE(): string;
  IdFIDE(): string;
  toString(): string;
  toJSON(): JoueurJSON;
}

export type JoueurConstructor = new (
  nrFFE?: string,
  np?: string,
  af?: string,
  elo?: string,
  rapide?: string,
  blitz?: string,
  cat?: string,
  M?: string,
  club?: string,
  idFFE?: string
) => JoueurInstance;

const JoueurTyped = Joueur as unknown as JoueurConstructor;

JoueurTyped.prototype.NrFFE  = function (this: JoueurInstance) { return this.m_nrFFE; };
JoueurTyped.prototype.NP     = function (this: JoueurInstance) { return this.m_np; };
JoueurTyped.prototype.Af     = function (this: JoueurInstance) { return this.m_af; };
JoueurTyped.prototype.Elo    = function (this: JoueurInstance) { return this.m_elo; };
JoueurTyped.prototype.Rapide = function (this: JoueurInstance) { return this.m_rapide; };
JoueurTyped.prototype.Blitz  = function (this: JoueurInstance) { return this.m_blitz; };
JoueurTyped.prototype.Cat    = function (this: JoueurInstance) { return this.m_cat; };
JoueurTyped.prototype.M      = function (this: JoueurInstance) { return this.m_M; };
JoueurTyped.prototype.Club   = function (this: JoueurInstance) { return this.m_club; };
JoueurTyped.prototype.IdFFE  = function (this: JoueurInstance) { return this.m_idFFE; };
JoueurTyped.prototype.IdFIDE = function (this: JoueurInstance) { return this.m_idFIDE; };

JoueurTyped.prototype.toString = function (this: JoueurInstance) {
  return this.m_nrFFE + " | " + this.m_np +
         " | Af. " + this.m_af +
         " | Elo " + this.m_elo +
         " | Rap " + this.m_rapide +
         " | Blz " + this.m_blitz +
         " | " + this.m_cat + (this.m_M || "") +
         " | " + this.m_club +
         (WITH_FIDE ? " | Fide " + (this.m_idFIDE || "?") : "");
};

JoueurTyped.prototype.toJSON = function (this: JoueurInstance): JoueurJSON {
  const json: JoueurJSON = {
    nrFFE: this.m_nrFFE,
    np: this.m_np,
    af: this.m_af,
    elo: this.m_elo,
    rapide: this.m_rapide,
    blitz: this.m_blitz,
    cat: this.m_cat,
    club: this.m_club,
    lienFFE: this.m_idFFE
      ? "https://www.echecs.asso.fr/FicheJoueur.aspx?Id=" + this.m_idFFE
      : null
  };
  if (WITH_FIDE) {
    json.lienFIDE = this.m_idFIDE
      ? "https://ratings.fide.com/profile/" + this.m_idFIDE
      : null;
  }
  return json;
};

/*************************************************************
 * Classe Club
 *************************************************************/
export interface ClubJSON {
  nom: string;
  code: string;
}

export function Club(this: ClubInstance, nom?: string, ref?: string, code?: string): void {
  this.m_nom    = nom   || "";
  this.m_ref    = ref   || "";
  this.m_code   = code  || "";
}

export interface ClubInstance {
  m_nom: string;
  m_ref: string;
  m_code: string;
  setCode(code: string): void;
  Nom(): string;
  Ref(): string;
  Code(): string;
  toString(): string;
  toJSON(): ClubJSON;
}

export type ClubConstructor = new (nom?: string, ref?: string, code?: string) => ClubInstance;

const ClubTyped = Club as unknown as ClubConstructor;

ClubTyped.prototype.setCode = function (this: ClubInstance, code: string) { this.m_code = code; };
ClubTyped.prototype.Nom  = function (this: ClubInstance) { return this.m_nom; };
ClubTyped.prototype.Ref = function (this: ClubInstance) { return this.m_ref; };
ClubTyped.prototype.Code = function (this: ClubInstance) { return this.m_code; };
ClubTyped.prototype.toString = function (this: ClubInstance) {
  return this.m_nom  + 
      (this.m_code ? (" | " + this.m_code): null);
};
ClubTyped.prototype.toJSON = function (this: ClubInstance): ClubJSON {
  return { nom: this.m_nom, code: this.m_code};
};