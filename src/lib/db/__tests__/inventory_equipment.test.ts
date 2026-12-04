/**
 * Suite de tests unitaires — Étape 1 : Dépôt Inventaire & Équipements
 * Valide : saisons, catalogue Polo/Veste/Divers, règle DELETE IF NEVER USED,
 * logique Option 2 (Dû vs Distribué), calcul stockRemaining/threshold et bulkUpsert.
 */

import { describe, it, expect, beforeEach } from "vitest";
import {
  resetMemoryInventory,
  getInventorySeasons,
  createInventorySeason,
  getAllEquipmentItems,
  createEquipmentItem,
  updateEquipmentItem,
  deleteEquipmentItem,
  getLowStockEquipmentAlerts,
  getEquipmentMembersByYear,
  createEquipmentMember,
  updateEquipmentMember,
  deleteEquipmentMember,
  bulkUpsertEquipmentMembers,
  InventoryError,
} from "../inventory";

describe("Inventory & Equipment Repository (Étape 1)", () => {
  beforeEach(() => {
    resetMemoryInventory(true);
  });

  it("gère la création et la liste des saisons (bouton + et sélecteur ANNÉE)", async () => {
    await createInventorySeason(2026, "Saison 2025-2026");
    await createInventorySeason(2027, "Saison 2026-2027");

    const seasons = await getInventorySeasons();
    expect(seasons.map((s) => s.year)).toEqual([2027, 2026]);

    await expect(createInventorySeason(2027)).rejects.toThrow(InventoryError);
  });

  it("crée, filtre et met à jour les équipements sur les 4 catégories POLO, VESTE, SOFTSHELL, DIVERS avec Quantité entrée", async () => {
    const polo = await createEquipmentItem({
      category: "POLO",
      type: "5-6 ans",
      quantitySinceLastInventory: 47,
      quantityIn: 20,
      threshold: 5,
    });
    const veste = await createEquipmentItem({
      category: "VESTE",
      type: "7-8 ans",
      quantitySinceLastInventory: 5,
      threshold: 2,
    });
    const softshell = await createEquipmentItem({
      category: "SOFTSHELL",
      type: "Softshell 8 ans",
      quantitySinceLastInventory: 15,
      threshold: 3,
    });
    const divers = await createEquipmentItem({
      category: "DIVERS",
      type: "Sac à dos",
      quantitySinceLastInventory: 30,
      threshold: 5,
    });

    expect(polo.nbDistributed).toBe(0);
    expect(polo.quantityIn).toBe(20);
    expect(polo.stockRemaining).toBe(67); // 47 + 20 - 0
    expect(polo.canDelete).toBe(true);
    expect(polo.isLowStock).toBe(false);

    expect((await getAllEquipmentItems("POLO")).map((i) => i.id)).toEqual([polo.id]);
    expect((await getAllEquipmentItems("VESTE")).map((i) => i.id)).toEqual([veste.id]);
    expect((await getAllEquipmentItems("SOFTSHELL")).map((i) => i.id)).toEqual([softshell.id]);
    expect((await getAllEquipmentItems("DIVERS")).map((i) => i.id)).toEqual([divers.id]);

    // Mise à jour du stock actuel et de la quantité entrée
    const updated = await updateEquipmentItem(veste.id, {
      quantitySinceLastInventory: 2,
      quantityIn: 0,
      resetLastInventoryAt: true,
    });
    expect(updated?.stockRemaining).toBe(2);
    expect(updated?.isLowStock).toBe(true);

    // Empêche les doublons dans la même catégorie
    await expect(
      createEquipmentItem({
        category: "POLO",
        type: "5-6 ANS",
        quantitySinceLastInventory: 5,
      })
    ).rejects.toThrow(InventoryError);
  });

  it("applique l'attribution directe (Excel : sélection = Quantité sortie +1) isolée par saison", async () => {
    await createInventorySeason(2026);
    await createInventorySeason(2027);
    const polo = await createEquipmentItem({
      category: "POLO",
      type: "Polo S",
      quantitySinceLastInventory: 3,
      quantityIn: 1,
      threshold: 3,
    });

    // Attribution sur 2027 : immédiatement comptée en sortie sur 2027 (mais pas sur 2026)
    await updateEquipmentItem(polo.id, { quantityIn: 1 }, 2027);
    const m1 = await createEquipmentMember({
      seasonYear: 2027,
      firstname: "Alice",
      lastname: "Martin",
      poloItemId: polo.id,
    });

    expect(m1.poloDistributed).toBe(true);

    let items2027 = await getAllEquipmentItems("POLO", 2027);
    expect(items2027[0].nbDistributed).toBe(1);
    expect(items2027[0].quantityIn).toBe(1);
    expect(items2027[0].stockRemaining).toBe(3); // 3 + 1 - 1 = 3 <= threshold (3) -> alerte !
    expect(items2027[0].isLowStock).toBe(true);
    expect(items2027[0].usageCount).toBe(1);
    expect(items2027[0].canDelete).toBe(false);

    // Sur 2026 : 0 entrée (isolée par saison) et 0 sortie, mais toujours protégé contre la suppression
    const items2026 = await getAllEquipmentItems("POLO", 2026);
    expect(items2026[0].quantityIn).toBe(0);
    expect(items2026[0].nbDistributed).toBe(0);
    expect(items2026[0].stockRemaining).toBe(3); // 3 + 0 - 0
    expect(items2026[0].canDelete).toBe(false);

    // Création de la saison suivante (2028) : report automatique du Nouveau stock 2027 (= 3) avec Entrée = 0
    await createInventorySeason(2028);
    const items2028 = await getAllEquipmentItems("POLO", 2028);
    expect(items2028[0].quantitySinceLastInventory).toBe(3);
    expect(items2028[0].quantityIn).toBe(0);
    expect(items2028[0].nbDistributed).toBe(0);
    expect(items2028[0].stockRemaining).toBe(3);

    const alerts2027 = await getLowStockEquipmentAlerts(2027);
    expect(alerts2027.map((a) => a.id)).toEqual([polo.id]);

    // Si on retire l'article du membre, nbDistributed repasse à 0 et l'article redevient supprimable
    const cleared = await updateEquipmentMember(m1.id, { poloItemId: null });
    expect(cleared?.poloDistributed).toBe(false);

    items2027 = await getAllEquipmentItems("POLO", 2027);
    expect(items2027[0].nbDistributed).toBe(0);
    expect(items2027[0].canDelete).toBe(true);
  });

  it("applique strictement la règle DELETE ITEM (IF NEVER USED)", async () => {
    await createInventorySeason(2026);
    const unusedItem = await createEquipmentItem({
      category: "DIVERS",
      type: "Porte-clés",
      quantitySinceLastInventory: 10,
    });
    const usedItem = await createEquipmentItem({
      category: "VESTE",
      type: "Veste S",
      quantitySinceLastInventory: 8,
    });

    const m = await createEquipmentMember({
      seasonYear: 2026,
      firstname: "Maxime",
      lastname: "Chukhno",
      birthDate: "01-01-2015",
      vesteItemId: usedItem.id,
      vesteDistributed: false, // Même non encore distribué, il est référencé !
    });

    // Suppression autorisée sur un article jamais utilisé
    expect(await deleteEquipmentItem(unusedItem.id)).toBe(true);

    // Suppression refusée sur un article référencé
    await expect(deleteEquipmentItem(usedItem.id)).rejects.toMatchObject({
      code: "ITEM_IN_USE",
    });

    // Une fois le membre supprimé, l'article redevient supprimable
    expect(await deleteEquipmentMember(m.id)).toBe(true);
    expect(await deleteEquipmentItem(usedItem.id)).toBe(true);
  });

  it("isole strictement les membres par année et déduplique lors d'un import en lot", async () => {
    await createInventorySeason(2026);
    await createInventorySeason(2027);
    const polo = await createEquipmentItem({
      category: "POLO",
      type: "Polo L",
      quantitySinceLastInventory: 20,
    });

    const firstImport = await bulkUpsertEquipmentMembers(2027, [
      {
        firstname: "Jean",
        lastname: "Dupont",
        birthDate: "10-04-2010",
        poloItemId: polo.id,
        poloDistributed: false,
        paymentOk: false,
      },
      {
        firstname: "Emma",
        lastname: "Durand",
        birthDate: "22-09-2011",
        poloItemId: polo.id,
        poloDistributed: false,
        paymentOk: true,
      },
    ]);

    expect(firstImport).toEqual({ created: 2, updated: 0 });
    expect(await getEquipmentMembersByYear(2026)).toHaveLength(0);
    expect(await getEquipmentMembersByYear(2027)).toHaveLength(2);

    // Ré-import de Jean Dupont avec paymentOk = true : mise à jour sans doublon
    const secondImport = await bulkUpsertEquipmentMembers(2027, [
      {
        firstname: "jean",
        lastname: "DUPONT",
        birthDate: "10-04-2010",
        paymentOk: true,
      },
    ]);

    expect(secondImport).toEqual({ created: 0, updated: 1 });
    const members2027 = await getEquipmentMembersByYear(2027);
    expect(members2027).toHaveLength(2);
    const jean = members2027.find((m) => m.lastname === "DUPONT");
    expect(jean?.paymentOk).toBe(true);
    expect(jean?.poloItemId).toBe(polo.id); // Conservé
  });
});
