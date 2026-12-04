/**
 * Fonctions pures de logique UI pour le module Inventaire & Équipements (v1.3 — modèle Excel).
 * Extraites pour être testées unitairement de manière déterministe.
 */

import {
  EquipmentCategory,
  EquipmentItemRecord,
  EquipmentMemberRecord,
} from "@/lib/db/schema";
import {
  ImportRowStatus,
  InventoryImportPreview,
  InventoryPreviewRow,
} from "@/lib/parser/inventory_excel";

export type PreviewStatusFilter = "ALL" | ImportRowStatus;

export interface InventoryUiSummary {
  totalMembers: number;
  totalDistributed: number;
  lowStockCount: number;
}

/**
 * Calcule les compteurs compacts affichés dans la barre d'outils (zéro finance).
 */
export function computeInventorySummary(
  members: EquipmentMemberRecord[],
  items: EquipmentItemRecord[]
): InventoryUiSummary {
  let totalDistributed = 0;

  for (const m of members) {
    if (m.poloItemId) totalDistributed++;
    if (m.vesteItemId) totalDistributed++;
    if (m.softshellItemId) totalDistributed++;
    if (m.diversItemId) totalDistributed++;
  }

  return {
    totalMembers: members.length,
    totalDistributed,
    lowStockCount: items.filter((i) => i.isLowStock).length,
  };
}

/**
 * Filtre les adhérents par recherche textuelle (nom ou prénom).
 */
export function filterInventoryMembers(
  members: EquipmentMemberRecord[],
  searchQuery: string
): EquipmentMemberRecord[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return members;

  return members.filter((m) => {
    const full = `${m.lastname} ${m.firstname} ${m.lastname}`.toLowerCase();
    return full.includes(q);
  });
}

/**
 * Construit le patch PATCH /api/inventory/members/[id] lors d'un changement direct
 * dans un menu déroulant (modèle Excel : sélection = immédiatement distribué).
 */
export function buildDirectEquipmentPatch(
  fieldItem: "poloItemId" | "vesteItemId" | "softshellItemId" | "diversItemId",
  rawValue: string
): Record<string, number | null> {
  const nextId = rawValue ? Number(rawValue) : null;
  return { [fieldItem]: nextId };
}

/**
 * Regroupe les articles du catalogue en 4 catégories (POLO, VESTE, SOFTSHELL, DIVERS).
 */
export function groupEquipmentByCategory(
  items: EquipmentItemRecord[]
): Record<EquipmentCategory, EquipmentItemRecord[]> {
  return {
    POLO: items.filter((i) => i.category === "POLO"),
    VESTE: items.filter((i) => i.category === "VESTE"),
    SOFTSHELL: items.filter((i) => i.category === "SOFTSHELL"),
    DIVERS: items.filter((i) => i.category === "DIVERS"),
  };
}

/**
 * Retourne les classes Tailwind de la pastille colorée (fidèle aux couleurs du Google Sheet club).
 */
export function getEquipmentPillClass(
  category: EquipmentCategory,
  itemLabel: string | null | undefined
): string {
  if (!itemLabel) {
    return "bg-slate-100/80 text-slate-400 border-slate-200/70 dark:bg-slate-800/50 dark:text-slate-500 dark:border-slate-700/60";
  }

  const label = itemLabel.trim().toLowerCase();

  if (category === "DIVERS") {
    return "bg-emerald-700 text-white border-emerald-800 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 font-semibold";
  }

  if (/\b(5-6|5\/6|6\s*ans)\b/.test(label)) {
    return "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/30 font-semibold";
  }
  if (/\b(7-8|7\/8|8\s*ans)\b/.test(label)) {
    return "bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/30 font-semibold";
  }
  if (/\b(9-10|9-11|9\/10|9\/11|10\s*ans)\b/.test(label)) {
    return "bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/30 font-semibold";
  }
  if (/\b(11-13|12-14|11\/13|12\/14|12\s*ans)\b/.test(label)) {
    return "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30 font-semibold";
  }

  // Tailles adultes (S, M, L, XL, XXL, Staff, Capitaine, Team)
  return "bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-500/20 dark:text-indigo-300 dark:border-indigo-500/30 font-semibold";
}

/**
 * Formate un libellé court d'onglet saison (ex: 2026 -> "2025/26").
 */
export function formatSeasonTabLabel(year: number): string {
  const prev = year - 1;
  const shortCurr = String(year).slice(-2);
  return `${prev}/${shortCurr}`;
}

/**
 * Filtre les lignes du Pre-Visualizer d'import Excel par statut (ALL / VALID / WARNING / ERROR).
 */
export function filterPreviewRows(
  rows: InventoryPreviewRow[],
  statusFilter: PreviewStatusFilter
): InventoryPreviewRow[] {
  if (statusFilter === "ALL") return rows;
  return rows.filter((r) => r.status === statusFilter);
}

/**
 * Détermine si le bouton "Confirmer et importer" doit être actif dans le Pre-Visualizer.
 */
export function canConfirmImport(preview: InventoryImportPreview | null): boolean {
  return Boolean(preview && preview.summary.importableCount > 0);
}
