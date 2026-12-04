/**
 * Dépôt de données pour le module Inventaire & Équipements (Saisons, Polo/Veste/Divers, Membres)
 * Avec adaptateur de repli en mémoire pour tests isolés et CI.
 * Auteur : Sergey CHUKHNO
 */

import { getDbPool } from "./client";
import {
  EquipmentCategory,
  EquipmentItemRecord,
  EquipmentMemberRecord,
  InventorySeasonRecord,
} from "./schema";

export const EQUIPMENT_CATEGORIES: readonly EquipmentCategory[] = [
  "POLO",
  "VESTE",
  "SOFTSHELL",
  "DIVERS",
] as const;

export class InventoryError extends Error {
  code: "ITEM_IN_USE" | "DUPLICATE_ITEM" | "SEASON_EXISTS" | "NOT_FOUND" | "INVALID_INPUT";

  constructor(
    code: "ITEM_IN_USE" | "DUPLICATE_ITEM" | "SEASON_EXISTS" | "NOT_FOUND" | "INVALID_INPUT",
    message: string
  ) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
  }
}

// --- État en mémoire (fallback pour CI & tests unitaires sans PostgreSQL) ---

interface MemoryEquipmentItem {
  id: number;
  category: EquipmentCategory;
  type: string;
  quantitySinceLastInventory: number;
  quantityIn: number;
  threshold: number;
  lastInventoryAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

let memorySeasons: InventorySeasonRecord[] = [];
let memoryItems: MemoryEquipmentItem[] = [];
let memoryMembers: EquipmentMemberRecord[] = [];
let memorySeasonStocks = new Map<string, { stockInitial: number; quantityIn: number }>();
let nextItemId = 1;
let nextMemberId = 1;

function seasonStockKey(seasonYear: number, itemId: number): string {
  return `${seasonYear}:${itemId}`;
}

function seedDefaultMemoryState(): void {
  const now = new Date();
  memorySeasons = [
    { year: 2026, label: "Saison 2025-2026", createdAt: now },
    { year: 2027, label: "Saison 2026-2027", createdAt: now },
  ];
  memoryItems = [
    {
      id: 1,
      category: "POLO",
      type: "5-6 ans",
      quantitySinceLastInventory: 47,
      quantityIn: 20,
      threshold: 5,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 2,
      category: "POLO",
      type: "7-8 ans",
      quantitySinceLastInventory: 68,
      quantityIn: 0,
      threshold: 5,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 3,
      category: "VESTE",
      type: "7-8 ans",
      quantitySinceLastInventory: 50,
      quantityIn: 0,
      threshold: 5,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 4,
      category: "SOFTSHELL",
      type: "Softshell 6 ans",
      quantitySinceLastInventory: 1, // En alerte stock bas (1 <= 3)
      quantityIn: 0,
      threshold: 3,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 5,
      category: "DIVERS",
      type: "Sac à dos",
      quantitySinceLastInventory: 248,
      quantityIn: 0,
      threshold: 10,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    },
  ];
  memoryMembers = [];
  memorySeasonStocks = new Map();
  nextItemId = 6;
  nextMemberId = 1;
}

seedDefaultMemoryState();

export function resetMemoryInventory(empty = false): void {
  if (empty) {
    memorySeasons = [];
    memoryItems = [];
    memoryMembers = [];
    memorySeasonStocks = new Map();
    nextItemId = 1;
    nextMemberId = 1;
  } else {
    seedDefaultMemoryState();
  }
}

function hydrateMemoryItem(
  item: MemoryEquipmentItem,
  seasonYear?: number
): EquipmentItemRecord {
  let nbDistributed = 0;
  let usageCount = 0;

  for (const m of memoryMembers) {
    const inSeason = seasonYear === undefined || m.seasonYear === seasonYear;
    if (m.poloItemId === item.id) {
      usageCount++;
      if (inSeason) nbDistributed++;
    }
    if (m.vesteItemId === item.id) {
      usageCount++;
      if (inSeason) nbDistributed++;
    }
    if (m.softshellItemId === item.id) {
      usageCount++;
      if (inSeason) nbDistributed++;
    }
    if (m.diversItemId === item.id) {
      usageCount++;
      if (inSeason) nbDistributed++;
    }
  }

  let stockInitial = item.quantitySinceLastInventory;
  let quantityIn = item.quantityIn;

  if (seasonYear !== undefined) {
    const seasonEntry = memorySeasonStocks.get(seasonStockKey(seasonYear, item.id));
    if (seasonEntry) {
      stockInitial = seasonEntry.stockInitial;
      quantityIn = seasonEntry.quantityIn;
    } else {
      // Une saison sans entrée propre démarre à Entrée = 0 (évite toute fuite inter-saisons)
      stockInitial = item.quantitySinceLastInventory;
      quantityIn = 0;
    }
  }

  const stockRemaining = stockInitial + quantityIn - nbDistributed;

  return {
    id: item.id,
    category: item.category,
    type: item.type,
    quantitySinceLastInventory: stockInitial,
    quantityIn,
    nbDistributed,
    stockRemaining,
    threshold: item.threshold,
    isLowStock: stockRemaining <= item.threshold,
    usageCount,
    canDelete: usageCount === 0,
    lastInventoryAt: item.lastInventoryAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function mapSqlItemRow(r: Record<string, unknown>): EquipmentItemRecord {
  const quantitySinceLastInventory = Number(r.quantity_since_last_inventory ?? 0);
  const quantityIn = Number(r.quantity_in ?? 0);
  const nbDistributed = Number(r.nb_distributed ?? 0);
  const usageCount = Number(r.usage_count ?? 0);
  const threshold = Number(r.threshold ?? 0);
  const stockRemaining = quantitySinceLastInventory + quantityIn - nbDistributed;

  return {
    id: Number(r.id),
    category: r.category as EquipmentCategory,
    type: String(r.type),
    quantitySinceLastInventory,
    quantityIn,
    nbDistributed,
    stockRemaining,
    threshold,
    isLowStock: stockRemaining <= threshold,
    usageCount,
    canDelete: usageCount === 0,
    lastInventoryAt: r.last_inventory_at as Date,
    createdAt: r.created_at as Date,
    updatedAt: r.updated_at as Date,
  };
}

function mapSqlMemberRow(r: Record<string, unknown>): EquipmentMemberRecord {
  const poloItemId = r.polo_item_id !== null && r.polo_item_id !== undefined ? Number(r.polo_item_id) : null;
  const vesteItemId = r.veste_item_id !== null && r.veste_item_id !== undefined ? Number(r.veste_item_id) : null;
  const softshellItemId =
    r.softshell_item_id !== null && r.softshell_item_id !== undefined ? Number(r.softshell_item_id) : null;
  const diversItemId = r.divers_item_id !== null && r.divers_item_id !== undefined ? Number(r.divers_item_id) : null;

  return {
    id: Number(r.id),
    seasonYear: Number(r.season_year),
    firstname: String(r.firstname || ""),
    lastname: String(r.lastname || ""),
    birthDate: String(r.birth_date || ""),
    poloItemId,
    poloDistributed: Boolean(poloItemId),
    vesteItemId,
    vesteDistributed: Boolean(vesteItemId),
    softshellItemId,
    softshellDistributed: Boolean(softshellItemId),
    diversItemId,
    diversDistributed: Boolean(diversItemId),
    paymentOk: Boolean(r.payment_ok),
    createdAt: r.created_at as Date,
    updatedAt: r.updated_at as Date,
  };
}

// ============================================================================
// 1. SAISONS / ANNÉES D'INVENTAIRE
// ============================================================================

export async function getInventorySeasons(): Promise<InventorySeasonRecord[]> {
  const pool = getDbPool();
  if (!pool) {
    return [...memorySeasons].sort((a, b) => b.year - a.year);
  }

  const res = await pool.query(
    `SELECT year, label, created_at FROM inventory_seasons ORDER BY year DESC;`
  );

  return res.rows.map((r) => ({
    year: Number(r.year),
    label: String(r.label),
    createdAt: r.created_at as Date,
  }));
}

export async function createInventorySeason(
  year: number,
  label?: string
): Promise<InventorySeasonRecord> {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new InventoryError("INVALID_INPUT", "Année invalide (attendue entre 2000 et 2100).");
  }

  const cleanLabel = (label || `Saison ${year - 1}-${year}`).trim();
  const pool = getDbPool();

  if (!pool) {
    if (memorySeasons.some((s) => s.year === year)) {
      throw new InventoryError("SEASON_EXISTS", `L'année ${year} existe déjà.`);
    }

    // Report automatique : reprendre le Nouveau stock de la saison précédente la plus récente
    const previousSeasons = memorySeasons.filter((s) => s.year < year).sort((a, b) => b.year - a.year);
    const prevYear = previousSeasons[0]?.year;
    const prevItems = prevYear !== undefined ? await getAllEquipmentItems(undefined, prevYear) : [];

    const season: InventorySeasonRecord = {
      year,
      label: cleanLabel,
      createdAt: new Date(),
    };
    memorySeasons.push(season);

    for (const prev of prevItems) {
      memorySeasonStocks.set(seasonStockKey(year, prev.id), {
        stockInitial: prev.stockRemaining,
        quantityIn: 0,
      });
    }

    return season;
  }

  try {
    // Récupérer la saison précédente avant création pour reporter son Nouveau stock
    const prevRes = await pool.query(
      `SELECT year FROM inventory_seasons WHERE year < $1 ORDER BY year DESC LIMIT 1;`,
      [year]
    );
    const prevYear = prevRes.rows.length > 0 ? Number(prevRes.rows[0].year) : undefined;
    const prevItems = prevYear !== undefined ? await getAllEquipmentItems(undefined, prevYear) : [];

    const res = await pool.query(
      `INSERT INTO inventory_seasons (year, label)
       VALUES ($1, $2)
       RETURNING year, label, created_at;`,
      [year, cleanLabel]
    );

    // Initialiser les stocks de la nouvelle saison à partir du Nouveau stock précédent (Entrée = 0)
    for (const prev of prevItems) {
      await pool.query(
        `INSERT INTO equipment_season_stocks (season_year, item_id, stock_initial, quantity_in)
         VALUES ($1, $2, $3, 0)
         ON CONFLICT (season_year, item_id) DO NOTHING;`,
        [year, prev.id, prev.stockRemaining]
      );
    }

    const r = res.rows[0];
    return {
      year: Number(r.year),
      label: String(r.label),
      createdAt: r.created_at as Date,
    };
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      throw new InventoryError("SEASON_EXISTS", `L'année ${year} existe déjà.`);
    }
    throw err;
  }
}

// ============================================================================
// 2. CATALOGUE D'ÉQUIPEMENTS (POLO, VESTE, SOFTSHELL, DIVERS)
// ============================================================================

function buildSelectItemsSql(seasonParamIndex?: number): string {
  const hasSeason = seasonParamIndex !== undefined;
  const seasonFilter = hasSeason ? `m.season_year = $${seasonParamIndex} AND ` : "";
  const seasonJoin = hasSeason
    ? `LEFT JOIN equipment_season_stocks ss ON ss.item_id = i.id AND ss.season_year = $${seasonParamIndex}`
    : "";
  const stockCol = hasSeason
    ? `COALESCE(ss.stock_initial, i.quantity_since_last_inventory) AS quantity_since_last_inventory`
    : `i.quantity_since_last_inventory`;
  const qtyInCol = hasSeason
    ? `COALESCE(ss.quantity_in, 0) AS quantity_in`
    : `i.quantity_in`;

  return `
    SELECT
      i.id,
      i.category,
      i.type,
      ${stockCol},
      ${qtyInCol},
      i.threshold,
      i.last_inventory_at,
      i.created_at,
      i.updated_at,
      (
        SELECT COUNT(*)::int FROM equipment_members m
        WHERE ${seasonFilter}(
             m.polo_item_id = i.id
          OR m.veste_item_id = i.id
          OR m.softshell_item_id = i.id
          OR m.divers_item_id = i.id
        )
      ) AS nb_distributed,
      (
        SELECT COUNT(*)::int FROM equipment_members m
        WHERE m.polo_item_id = i.id
           OR m.veste_item_id = i.id
           OR m.softshell_item_id = i.id
           OR m.divers_item_id = i.id
      ) AS usage_count
    FROM equipment_items i
    ${seasonJoin}
  `;
}

export async function getAllEquipmentItems(
  category?: EquipmentCategory,
  seasonYear?: number
): Promise<EquipmentItemRecord[]> {
  const pool = getDbPool();
  if (!pool) {
    const filtered = category
      ? memoryItems.filter((i) => i.category === category)
      : memoryItems;
    return filtered
      .map((item) => hydrateMemoryItem(item, seasonYear))
      .sort((a, b) => a.category.localeCompare(b.category) || a.id - b.id);
  }

  if (category && seasonYear !== undefined) {
    const res = await pool.query(
      `${buildSelectItemsSql(2)} WHERE i.category = $1 ORDER BY i.id ASC;`,
      [category, seasonYear]
    );
    return res.rows.map(mapSqlItemRow);
  }

  if (category) {
    const res = await pool.query(
      `${buildSelectItemsSql()} WHERE i.category = $1 ORDER BY i.id ASC;`,
      [category]
    );
    return res.rows.map(mapSqlItemRow);
  }

  if (seasonYear !== undefined) {
    const res = await pool.query(
      `${buildSelectItemsSql(1)} ORDER BY i.category ASC, i.id ASC;`,
      [seasonYear]
    );
    return res.rows.map(mapSqlItemRow);
  }

  const res = await pool.query(
    `${buildSelectItemsSql()} ORDER BY i.category ASC, i.id ASC;`
  );
  return res.rows.map(mapSqlItemRow);
}

export async function getEquipmentItemById(
  id: number,
  seasonYear?: number
): Promise<EquipmentItemRecord | null> {
  const pool = getDbPool();
  if (!pool) {
    const found = memoryItems.find((i) => i.id === id);
    return found ? hydrateMemoryItem(found, seasonYear) : null;
  }

  const res =
    seasonYear !== undefined
      ? await pool.query(`${buildSelectItemsSql(2)} WHERE i.id = $1;`, [id, seasonYear])
      : await pool.query(`${buildSelectItemsSql()} WHERE i.id = $1;`, [id]);

  if (res.rows.length === 0) return null;
  return mapSqlItemRow(res.rows[0]);
}

export async function createEquipmentItem(
  data: {
    category: EquipmentCategory;
    type: string;
    quantitySinceLastInventory: number;
    quantityIn?: number;
    threshold?: number;
  },
  seasonYear?: number
): Promise<EquipmentItemRecord> {
  const cleanType = data.type.trim();
  if (!EQUIPMENT_CATEGORIES.includes(data.category)) {
    throw new InventoryError(
      "INVALID_INPUT",
      "Catégorie invalide (POLO, VESTE, SOFTSHELL ou DIVERS)."
    );
  }
  if (!cleanType) {
    throw new InventoryError("INVALID_INPUT", "Le type/nom de l'article est obligatoire.");
  }

  const quantity = Math.max(0, Math.floor(data.quantitySinceLastInventory));
  const quantityIn = Math.max(0, Math.floor(data.quantityIn ?? 0));
  const threshold = Math.max(0, Math.floor(data.threshold ?? 5));
  const pool = getDbPool();

  if (!pool) {
    const duplicate = memoryItems.some(
      (i) => i.category === data.category && i.type.toLowerCase() === cleanType.toLowerCase()
    );
    if (duplicate) {
      throw new InventoryError(
        "DUPLICATE_ITEM",
        `L'article "${cleanType}" existe déjà dans la catégorie ${data.category}.`
      );
    }
    const now = new Date();
    const item: MemoryEquipmentItem = {
      id: nextItemId++,
      category: data.category,
      type: cleanType,
      quantitySinceLastInventory: quantity,
      quantityIn,
      threshold,
      lastInventoryAt: now,
      createdAt: now,
      updatedAt: now,
    };
    memoryItems.push(item);
    if (seasonYear !== undefined) {
      memorySeasonStocks.set(seasonStockKey(seasonYear, item.id), {
        stockInitial: quantity,
        quantityIn,
      });
    }
    return hydrateMemoryItem(item, seasonYear);
  }

  try {
    const res = await pool.query(
      `INSERT INTO equipment_items (category, type, quantity_since_last_inventory, quantity_in, threshold)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id;`,
      [data.category, cleanType, quantity, quantityIn, threshold]
    );
    const createdId = Number(res.rows[0].id);
    if (seasonYear !== undefined) {
      await pool.query(
        `INSERT INTO equipment_season_stocks (season_year, item_id, stock_initial, quantity_in, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (season_year, item_id)
         DO UPDATE SET stock_initial = EXCLUDED.stock_initial, quantity_in = EXCLUDED.quantity_in, updated_at = NOW();`,
        [seasonYear, createdId, quantity, quantityIn]
      );
    }
    const created = await getEquipmentItemById(createdId, seasonYear);
    if (!created) throw new Error("Échec de relecture après création d'article.");
    return created;
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      throw new InventoryError(
        "DUPLICATE_ITEM",
        `L'article "${cleanType}" existe déjà dans la catégorie ${data.category}.`
      );
    }
    throw err;
  }
}

export async function updateEquipmentItem(
  id: number,
  data: {
    type?: string;
    quantitySinceLastInventory?: number;
    quantityIn?: number;
    threshold?: number;
    resetLastInventoryAt?: boolean;
  },
  seasonYear?: number
): Promise<EquipmentItemRecord | null> {
  const pool = getDbPool();

  if (!pool) {
    const item = memoryItems.find((i) => i.id === id);
    if (!item) return null;

    if (data.type !== undefined) {
      const cleanType = data.type.trim();
      if (!cleanType) {
        throw new InventoryError("INVALID_INPUT", "Le type/nom de l'article ne peut pas être vide.");
      }
      const duplicate = memoryItems.some(
        (i) => i.id !== id && i.category === item.category && i.type.toLowerCase() === cleanType.toLowerCase()
      );
      if (duplicate) {
        throw new InventoryError("DUPLICATE_ITEM", `L'article "${cleanType}" existe déjà.`);
      }
      item.type = cleanType;
    }

    if (seasonYear !== undefined) {
      if (data.quantitySinceLastInventory !== undefined || data.quantityIn !== undefined) {
        const currentSeason = hydrateMemoryItem(item, seasonYear);
        const nextStockInitial =
          data.quantitySinceLastInventory !== undefined
            ? Math.max(0, Math.floor(data.quantitySinceLastInventory))
            : currentSeason.quantitySinceLastInventory;
        const nextQtyIn =
          data.quantityIn !== undefined
            ? Math.max(0, Math.floor(data.quantityIn))
            : currentSeason.quantityIn;
        memorySeasonStocks.set(seasonStockKey(seasonYear, id), {
          stockInitial: nextStockInitial,
          quantityIn: nextQtyIn,
        });
      }
    } else {
      if (data.quantitySinceLastInventory !== undefined) {
        item.quantitySinceLastInventory = Math.max(0, Math.floor(data.quantitySinceLastInventory));
      }
      if (data.quantityIn !== undefined) {
        item.quantityIn = Math.max(0, Math.floor(data.quantityIn));
      }
    }

    if (data.threshold !== undefined) {
      item.threshold = Math.max(0, Math.floor(data.threshold));
    }
    if (data.resetLastInventoryAt) {
      item.lastInventoryAt = new Date();
    }
    item.updatedAt = new Date();
    return hydrateMemoryItem(item, seasonYear);
  }

  const existing = await getEquipmentItemById(id, seasonYear);
  if (!existing) return null;

  const nextType = data.type !== undefined ? data.type.trim() : existing.type;
  if (!nextType) {
    throw new InventoryError("INVALID_INPUT", "Le type/nom de l'article ne peut pas être vide.");
  }
  const nextQty =
    data.quantitySinceLastInventory !== undefined
      ? Math.max(0, Math.floor(data.quantitySinceLastInventory))
      : existing.quantitySinceLastInventory;
  const nextQtyIn =
    data.quantityIn !== undefined
      ? Math.max(0, Math.floor(data.quantityIn))
      : existing.quantityIn;
  const nextThreshold =
    data.threshold !== undefined
      ? Math.max(0, Math.floor(data.threshold))
      : existing.threshold;

  try {
    if (seasonYear !== undefined) {
      await pool.query(
        `UPDATE equipment_items
         SET type = $1,
             threshold = $2,
             last_inventory_at = CASE WHEN $3 THEN NOW() ELSE last_inventory_at END,
             updated_at = NOW()
         WHERE id = $4;`,
        [nextType, nextThreshold, Boolean(data.resetLastInventoryAt), id]
      );
      if (data.quantitySinceLastInventory !== undefined || data.quantityIn !== undefined) {
        await pool.query(
          `INSERT INTO equipment_season_stocks (season_year, item_id, stock_initial, quantity_in, updated_at)
           VALUES ($1, $2, $3, $4, NOW())
           ON CONFLICT (season_year, item_id)
           DO UPDATE SET stock_initial = EXCLUDED.stock_initial, quantity_in = EXCLUDED.quantity_in, updated_at = NOW();`,
          [seasonYear, id, nextQty, nextQtyIn]
        );
      }
    } else {
      await pool.query(
        `UPDATE equipment_items
         SET type = $1,
             quantity_since_last_inventory = $2,
             quantity_in = $3,
             threshold = $4,
             last_inventory_at = CASE WHEN $5 THEN NOW() ELSE last_inventory_at END,
             updated_at = NOW()
         WHERE id = $6;`,
        [nextType, nextQty, nextQtyIn, nextThreshold, Boolean(data.resetLastInventoryAt), id]
      );
    }
    return getEquipmentItemById(id, seasonYear);
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23505") {
      throw new InventoryError("DUPLICATE_ITEM", `L'article "${nextType}" existe déjà.`);
    }
    throw err;
  }
}

/**
 * Supprime un article UNIQUEMENT s'il n'a jamais été utilisé par un membre
 * (règle métier : DELETE ITEM IF NEVER USED).
 */
export async function deleteEquipmentItem(id: number): Promise<boolean> {
  const item = await getEquipmentItemById(id);
  if (!item) return false;

  if (!item.canDelete || item.usageCount > 0) {
    throw new InventoryError(
      "ITEM_IN_USE",
      `Impossible de supprimer "${item.type}" : cet article est référencé par ${item.usageCount} fiche(s) membre.`
    );
  }

  const pool = getDbPool();
  if (!pool) {
    const idx = memoryItems.findIndex((i) => i.id === id);
    if (idx === -1) return false;
    memoryItems.splice(idx, 1);
    return true;
  }

  try {
    const res = await pool.query(`DELETE FROM equipment_items WHERE id = $1;`, [id]);
    return (res.rowCount ?? 0) > 0;
  } catch (err: unknown) {
    if ((err as { code?: string })?.code === "23503") {
      throw new InventoryError(
        "ITEM_IN_USE",
        `Impossible de supprimer "${item.type}" : cet article est déjà utilisé.`
      );
    }
    throw err;
  }
}

export async function getLowStockEquipmentAlerts(
  seasonYear?: number
): Promise<EquipmentItemRecord[]> {
  const items = await getAllEquipmentItems(undefined, seasonYear);
  return items.filter((i) => i.isLowStock);
}

// ============================================================================
// 3. MEMBRES & DISTRIBUTIONS PAR ANNÉE
// ============================================================================

export interface CreateEquipmentMemberInput {
  seasonYear: number;
  firstname: string;
  lastname: string;
  birthDate?: string;
  poloItemId?: number | null;
  poloDistributed?: boolean;
  vesteItemId?: number | null;
  vesteDistributed?: boolean;
  softshellItemId?: number | null;
  softshellDistributed?: boolean;
  diversItemId?: number | null;
  diversDistributed?: boolean;
  paymentOk?: boolean;
}

export interface UpdateEquipmentMemberInput {
  firstname?: string;
  lastname?: string;
  birthDate?: string;
  poloItemId?: number | null;
  poloDistributed?: boolean;
  vesteItemId?: number | null;
  vesteDistributed?: boolean;
  softshellItemId?: number | null;
  softshellDistributed?: boolean;
  diversItemId?: number | null;
  diversDistributed?: boolean;
  paymentOk?: boolean;
}

export async function getEquipmentMembersByYear(
  seasonYear: number
): Promise<EquipmentMemberRecord[]> {
  const pool = getDbPool();
  if (!pool) {
    return memoryMembers
      .filter((m) => m.seasonYear === seasonYear)
      .sort((a, b) => a.lastname.localeCompare(b.lastname) || a.firstname.localeCompare(b.firstname));
  }

  const res = await pool.query(
    `SELECT id, season_year, firstname, lastname, birth_date,
            polo_item_id, polo_distributed,
            veste_item_id, veste_distributed,
            softshell_item_id, softshell_distributed,
            divers_item_id, divers_distributed,
            payment_ok, created_at, updated_at
     FROM equipment_members
     WHERE season_year = $1
     ORDER BY lastname ASC, firstname ASC;`,
    [seasonYear]
  );

  return res.rows.map(mapSqlMemberRow);
}

export async function getEquipmentMemberById(
  id: number
): Promise<EquipmentMemberRecord | null> {
  const pool = getDbPool();
  if (!pool) {
    return memoryMembers.find((m) => m.id === id) || null;
  }

  const res = await pool.query(
    `SELECT id, season_year, firstname, lastname, birth_date,
            polo_item_id, polo_distributed,
            veste_item_id, veste_distributed,
            softshell_item_id, softshell_distributed,
            divers_item_id, divers_distributed,
            payment_ok, created_at, updated_at
     FROM equipment_members
     WHERE id = $1;`,
    [id]
  );
  if (res.rows.length === 0) return null;
  return mapSqlMemberRow(res.rows[0]);
}

export async function createEquipmentMember(
  data: CreateEquipmentMemberInput
): Promise<EquipmentMemberRecord> {
  const firstname = data.firstname.trim();
  const lastname = data.lastname.trim().toUpperCase();
  const birthDate = (data.birthDate || "").trim();

  if (!firstname && !lastname) {
    throw new InventoryError("INVALID_INPUT", "Le nom ou le prénom du membre est obligatoire.");
  }

  // Attribution directe (modèle Excel) : sélectionner un équipement = immédiatement distribué
  const poloItemId = data.poloItemId ?? null;
  const poloDistributed = Boolean(poloItemId);
  const vesteItemId = data.vesteItemId ?? null;
  const vesteDistributed = Boolean(vesteItemId);
  const softshellItemId = data.softshellItemId ?? null;
  const softshellDistributed = Boolean(softshellItemId);
  const diversItemId = data.diversItemId ?? null;
  const diversDistributed = Boolean(diversItemId);
  const paymentOk = Boolean(data.paymentOk);

  const pool = getDbPool();
  if (!pool) {
    if (!memorySeasons.some((s) => s.year === data.seasonYear)) {
      memorySeasons.push({
        year: data.seasonYear,
        label: `Saison ${data.seasonYear - 1}-${data.seasonYear}`,
        createdAt: new Date(),
      });
    }
    const now = new Date();
    const record: EquipmentMemberRecord = {
      id: nextMemberId++,
      seasonYear: data.seasonYear,
      firstname,
      lastname,
      birthDate,
      poloItemId,
      poloDistributed,
      vesteItemId,
      vesteDistributed,
      softshellItemId,
      softshellDistributed,
      diversItemId,
      diversDistributed,
      paymentOk,
      createdAt: now,
      updatedAt: now,
    };
    memoryMembers.push(record);
    return record;
  }

  const res = await pool.query(
    `INSERT INTO equipment_members (
       season_year, firstname, lastname, birth_date,
       polo_item_id, polo_distributed,
       veste_item_id, veste_distributed,
       softshell_item_id, softshell_distributed,
       divers_item_id, divers_distributed,
       payment_ok
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id, season_year, firstname, lastname, birth_date,
               polo_item_id, polo_distributed,
               veste_item_id, veste_distributed,
               softshell_item_id, softshell_distributed,
               divers_item_id, divers_distributed,
               payment_ok, created_at, updated_at;`,
    [
      data.seasonYear,
      firstname,
      lastname,
      birthDate,
      poloItemId,
      poloDistributed,
      vesteItemId,
      vesteDistributed,
      softshellItemId,
      softshellDistributed,
      diversItemId,
      diversDistributed,
      paymentOk,
    ]
  );

  return mapSqlMemberRow(res.rows[0]);
}

export async function updateEquipmentMember(
  id: number,
  data: UpdateEquipmentMemberInput
): Promise<EquipmentMemberRecord | null> {
  const existing = await getEquipmentMemberById(id);
  if (!existing) return null;

  const firstname = data.firstname !== undefined ? data.firstname.trim() : existing.firstname;
  const lastname = data.lastname !== undefined ? data.lastname.trim().toUpperCase() : existing.lastname;
  const birthDate = data.birthDate !== undefined ? data.birthDate.trim() : existing.birthDate;

  if (!firstname && !lastname) {
    throw new InventoryError("INVALID_INPUT", "Le nom ou le prénom ne peuvent pas être tous les deux vides.");
  }

  const poloItemId = data.poloItemId !== undefined ? data.poloItemId : existing.poloItemId;
  const poloDistributed = Boolean(poloItemId);

  const vesteItemId = data.vesteItemId !== undefined ? data.vesteItemId : existing.vesteItemId;
  const vesteDistributed = Boolean(vesteItemId);

  const softshellItemId =
    data.softshellItemId !== undefined ? data.softshellItemId : existing.softshellItemId;
  const softshellDistributed = Boolean(softshellItemId);

  const diversItemId = data.diversItemId !== undefined ? data.diversItemId : existing.diversItemId;
  const diversDistributed = Boolean(diversItemId);

  const paymentOk = data.paymentOk !== undefined ? Boolean(data.paymentOk) : existing.paymentOk;

  const pool = getDbPool();
  if (!pool) {
    existing.firstname = firstname;
    existing.lastname = lastname;
    existing.birthDate = birthDate;
    existing.poloItemId = poloItemId;
    existing.poloDistributed = poloDistributed;
    existing.vesteItemId = vesteItemId;
    existing.vesteDistributed = vesteDistributed;
    existing.softshellItemId = softshellItemId;
    existing.softshellDistributed = softshellDistributed;
    existing.diversItemId = diversItemId;
    existing.diversDistributed = diversDistributed;
    existing.paymentOk = paymentOk;
    existing.updatedAt = new Date();
    return { ...existing };
  }

  const res = await pool.query(
    `UPDATE equipment_members
     SET firstname = $1,
         lastname = $2,
         birth_date = $3,
         polo_item_id = $4,
         polo_distributed = $5,
         veste_item_id = $6,
         veste_distributed = $7,
         softshell_item_id = $8,
         softshell_distributed = $9,
         divers_item_id = $10,
         divers_distributed = $11,
         payment_ok = $12,
         updated_at = NOW()
     WHERE id = $13
     RETURNING id, season_year, firstname, lastname, birth_date,
               polo_item_id, polo_distributed,
               veste_item_id, veste_distributed,
               softshell_item_id, softshell_distributed,
               divers_item_id, divers_distributed,
               payment_ok, created_at, updated_at;`,
    [
      firstname,
      lastname,
      birthDate,
      poloItemId,
      poloDistributed,
      vesteItemId,
      vesteDistributed,
      softshellItemId,
      softshellDistributed,
      diversItemId,
      diversDistributed,
      paymentOk,
      id,
    ]
  );

  if (res.rows.length === 0) return null;
  return mapSqlMemberRow(res.rows[0]);
}

export async function deleteEquipmentMember(id: number): Promise<boolean> {
  const pool = getDbPool();
  if (!pool) {
    const idx = memoryMembers.findIndex((m) => m.id === id);
    if (idx === -1) return false;
    memoryMembers.splice(idx, 1);
    return true;
  }

  const res = await pool.query(`DELETE FROM equipment_members WHERE id = $1;`, [id]);
  return (res.rowCount ?? 0) > 0;
}

/**
 * Import en lot pour une année donnée (utilisé par l'upload Excel de début de saison).
 * Met à jour un membre existant si (seasonYear, firstname, lastname, birthDate) correspond,
 * sinon crée une nouvelle fiche.
 */
export async function bulkUpsertEquipmentMembers(
  seasonYear: number,
  members: Omit<CreateEquipmentMemberInput, "seasonYear">[]
): Promise<{ created: number; updated: number }> {
  const existingMembers = await getEquipmentMembersByYear(seasonYear);
  const keyOf = (firstname: string, lastname: string, birthDate: string) =>
    `${firstname.trim().toLowerCase()}|${lastname.trim().toLowerCase()}|${birthDate.trim()}`;

  const existingByKey = new Map<string, EquipmentMemberRecord>();
  for (const m of existingMembers) {
    existingByKey.set(keyOf(m.firstname, m.lastname, m.birthDate), m);
  }

  let created = 0;
  let updated = 0;

  for (const input of members) {
    const k = keyOf(input.firstname, input.lastname, input.birthDate || "");
    const existing = existingByKey.get(k);

    if (existing) {
      await updateEquipmentMember(existing.id, {
        poloItemId: input.poloItemId !== undefined ? input.poloItemId : existing.poloItemId,
        vesteItemId: input.vesteItemId !== undefined ? input.vesteItemId : existing.vesteItemId,
        softshellItemId:
          input.softshellItemId !== undefined ? input.softshellItemId : existing.softshellItemId,
        diversItemId: input.diversItemId !== undefined ? input.diversItemId : existing.diversItemId,
        paymentOk: input.paymentOk !== undefined ? input.paymentOk : existing.paymentOk,
      });
      updated++;
    } else {
      const createdRecord = await createEquipmentMember({
        ...input,
        seasonYear,
      });
      existingByKey.set(k, createdRecord);
      created++;
    }
  }

  return { created, updated };
}

/**
 * Import ou mise à jour en lot du catalogue de stocks (bloc "Stocks des équipements" Excel).
 */
export async function bulkUpsertEquipmentItems(
  items: {
    category: EquipmentCategory;
    type: string;
    quantitySinceLastInventory: number;
    quantityIn?: number;
    threshold?: number;
  }[],
  seasonYear?: number
): Promise<{ created: number; updated: number }> {
  const existing = await getAllEquipmentItems(undefined, seasonYear);
  const byKey = new Map<string, EquipmentItemRecord>();
  for (const item of existing) {
    byKey.set(`${item.category}|${item.type.trim().toLowerCase()}`, item);
  }

  let created = 0;
  let updated = 0;

  for (const input of items) {
    const cleanType = input.type.trim();
    if (!cleanType) continue;
    const key = `${input.category}|${cleanType.toLowerCase()}`;
    const match = byKey.get(key);

    if (match) {
      await updateEquipmentItem(
        match.id,
        {
          quantitySinceLastInventory: input.quantitySinceLastInventory,
          quantityIn: input.quantityIn ?? 0,
          threshold: input.threshold ?? match.threshold,
        },
        seasonYear
      );
      updated++;
    } else {
      const createdItem = await createEquipmentItem(
        {
          category: input.category,
          type: cleanType,
          quantitySinceLastInventory: input.quantitySinceLastInventory,
          quantityIn: input.quantityIn ?? 0,
          threshold: input.threshold ?? 5,
        },
        seasonYear
      );
      byKey.set(key, createdItem);
      created++;
    }
  }

  return { created, updated };
}
