/**
 * Tests unitaires de l'interface Inventaire & Équipements (v1.3 — Modèle Excel épuré)
 * Valide : renommage sans finances, RBAC lecture seule vs édition, compteurs, filtres,
 * attribution directe 6 colonnes, couleurs de pastilles et 4 catégories (POLO, VESTE, SOFTSHELL, DIVERS).
 */

import { describe, it, expect } from "vitest";
import { ALL_TABS } from "../TabNavigation";
import { hasPermission } from "@/lib/auth/permissions";
import {
  computeInventorySummary,
  filterInventoryMembers,
  buildDirectEquipmentPatch,
  groupEquipmentByCategory,
  getEquipmentPillClass,
  formatSeasonTabLabel,
  filterPreviewRows,
  canConfirmImport,
} from "../sections/inventory_ui_helpers";
import { EquipmentItemRecord, EquipmentMemberRecord } from "@/lib/db/schema";
import { parseInventoryRows } from "@/lib/parser/inventory_excel";

const now = new Date();

const SAMPLE_ITEMS: EquipmentItemRecord[] = [
  {
    id: 1,
    category: "POLO",
    type: "7-8 ans",
    quantitySinceLastInventory: 68,
    quantityIn: 0,
    nbDistributed: 2,
    stockRemaining: 66,
    threshold: 5,
    isLowStock: false,
    usageCount: 2,
    canDelete: false,
    lastInventoryAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 2,
    category: "VESTE",
    type: "7-8 ans",
    quantitySinceLastInventory: 3,
    quantityIn: 0,
    nbDistributed: 1,
    stockRemaining: 2,
    threshold: 3,
    isLowStock: true,
    usageCount: 1,
    canDelete: false,
    lastInventoryAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 3,
    category: "SOFTSHELL",
    type: "Softshell 8 ans",
    quantitySinceLastInventory: 15,
    quantityIn: 0,
    nbDistributed: 1,
    stockRemaining: 14,
    threshold: 3,
    isLowStock: false,
    usageCount: 1,
    canDelete: false,
    lastInventoryAt: now,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 4,
    category: "DIVERS",
    type: "Sac à dos",
    quantitySinceLastInventory: 248,
    quantityIn: 0,
    nbDistributed: 1,
    stockRemaining: 247,
    threshold: 10,
    isLowStock: false,
    usageCount: 1,
    canDelete: false,
    lastInventoryAt: now,
    createdAt: now,
    updatedAt: now,
  },
];

const SAMPLE_MEMBERS: EquipmentMemberRecord[] = [
  {
    id: 1,
    seasonYear: 2026,
    firstname: "Maxime",
    lastname: "CHUKHNO",
    birthDate: "",
    poloItemId: 1,
    poloDistributed: true,
    vesteItemId: 2,
    vesteDistributed: true,
    softshellItemId: 3,
    softshellDistributed: true,
    diversItemId: 4,
    diversDistributed: true,
    paymentOk: false,
    createdAt: now,
    updatedAt: now,
  },
  {
    id: 2,
    seasonYear: 2026,
    firstname: "Alice",
    lastname: "MARTIN",
    birthDate: "",
    poloItemId: 1,
    poloDistributed: true,
    vesteItemId: null,
    vesteDistributed: false,
    softshellItemId: null,
    softshellDistributed: false,
    diversItemId: null,
    diversDistributed: false,
    paymentOk: false,
    createdAt: now,
    updatedAt: now,
  },
];

describe("Inventory UI Logic & Navigation (v1.3 Excel)", () => {
  it("renomme l'onglet en 'Inventaire & Équipements' sans aucune mention de Finances", () => {
    const invTab = ALL_TABS.find((t) => t.key === "inventory");
    expect(invTab).toBeDefined();
    expect(invTab?.label).toBe("Inventaire & Équipements");
    expect(invTab?.label.toLowerCase()).not.toContain("finance");
  });

  it("applique la distinction lecture seule (director) vs gestion complète (secretary, superadmin)", () => {
    expect(hasPermission("superadmin", "inventory:manage")).toBe(true);
    expect(hasPermission("secretary", "inventory:manage")).toBe(true);
    expect(hasPermission("director", "inventory:view")).toBe(true);
    expect(hasPermission("director", "inventory:manage")).toBe(false);
    expect(hasPermission("coach", "inventory:view")).toBe(false);
  });

  it("calcule exactement les compteurs compacts (adhérents, sorties totales sur 4 catégories, alertes stock bas)", () => {
    const summary = computeInventorySummary(SAMPLE_MEMBERS, SAMPLE_ITEMS);
    expect(summary).toEqual({
      totalMembers: 2,
      totalDistributed: 5, // 4 pour Maxime + 1 pour Alice
      lowStockCount: 1,    // Veste 7-8 ans en alerte
    });
  });

  it("filtre correctement les adhérents par recherche nom/prénom", () => {
    expect(filterInventoryMembers(SAMPLE_MEMBERS, "")).toHaveLength(2);
    expect(filterInventoryMembers(SAMPLE_MEMBERS, "alice").map((m) => m.id)).toEqual([2]);
    expect(filterInventoryMembers(SAMPLE_MEMBERS, "chukhno").map((m) => m.id)).toEqual([1]);
    expect(filterInventoryMembers(SAMPLE_MEMBERS, "inexistant")).toHaveLength(0);
  });

  it("construit les patches d'attribution directe (sélection = distribué, vide = null)", () => {
    expect(buildDirectEquipmentPatch("poloItemId", "")).toEqual({ poloItemId: null });
    expect(buildDirectEquipmentPatch("softshellItemId", "3")).toEqual({ softshellItemId: 3 });
  });

  it("regroupe le catalogue en 4 catégories (POLO, VESTE, SOFTSHELL, DIVERS)", () => {
    const grouped = groupEquipmentByCategory(SAMPLE_ITEMS);
    expect(grouped.POLO).toHaveLength(1);
    expect(grouped.VESTE).toHaveLength(1);
    expect(grouped.SOFTSHELL).toHaveLength(1);
    expect(grouped.DIVERS).toHaveLength(1);
    expect(grouped.VESTE[0].isLowStock).toBe(true);
  });

  it("attribue des pastilles colorées fidèles au Google Sheet du club et formate les onglets saison", () => {
    expect(getEquipmentPillClass("POLO", "5-6 ans")).toContain("emerald-100");
    expect(getEquipmentPillClass("POLO", "7-8 ans")).toContain("sky-100");
    expect(getEquipmentPillClass("POLO", "9-10 ans")).toContain("orange-100");
    expect(getEquipmentPillClass("VESTE", "12-14 ans")).toContain("amber-100");
    expect(getEquipmentPillClass("DIVERS", "Sac à dos")).toContain("emerald-700");
    expect(getEquipmentPillClass("POLO", null)).toContain("slate-100");

    expect(formatSeasonTabLabel(2026)).toBe("2025/26");
    expect(formatSeasonTabLabel(2027)).toBe("2026/27");
  });

  it("filtre les lignes du Pre-Visualizer par statut et désactive le bouton d'import si 0 ligne importable", () => {
    const preview = parseInventoryRows(
      [
        { Prénom: "Maxime", Nom: "Chukhno", Polo: "7-8 ans" },
        { Prénom: "Sarah", Nom: "Benali", Polo: "Polo Inconnu" },
        { Prénom: "", Nom: "" },
      ],
      SAMPLE_ITEMS
    );

    expect(filterPreviewRows(preview.rows, "VALID")).toHaveLength(1);
    expect(filterPreviewRows(preview.rows, "WARNING")).toHaveLength(1);
    expect(canConfirmImport(preview)).toBe(true);
    expect(canConfirmImport(null)).toBe(false);
  });
});
