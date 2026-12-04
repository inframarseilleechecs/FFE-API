/**
 * Script de Seeding pour RecupFFE v1.2 (Marseille-Échecs)
 * Initialise les 4 comptes de test, 2 cours et 5 articles d'inventaire avec alerte de réassort.
 * Usage : npx tsx scripts/seed-v1.2.ts
 * Auteur : Sergey CHUKHNO
 */

import { auth } from "../src/lib/auth/auth";
import { getDbPool, closeDbPool } from "../src/lib/db/client";
import { initDatabase } from "../src/lib/db/repository";
import { getUserByEmail } from "../src/lib/db/users";
import { createClass, getAllClasses } from "../src/lib/db/classes";
import {
  createEquipmentItem,
  createInventorySeason,
  getAllEquipmentItems,
  getInventorySeasons,
} from "../src/lib/db/inventory";

async function seed() {
  console.log("🌱 Démarrage du Seeding Marseille-Échecs v1.2...");

  // 1. Initialisation des tables DDL
  await initDatabase();
  const pool = getDbPool();
  if (!pool) {
    console.error("❌ Impossible de se connecter à PostgreSQL.");
    process.exit(1);
  }

  // 2. Création des 4 comptes officiels
  const demoUsers = [
    {
      email: "admin@marseille-echecs.com",
      password: "MarseilleAdmin2026!",
      name: "Sergey Superadmin",
      role: "superadmin" as const,
      phone: "06 00 00 00 01",
    },
    {
      email: "directeur@marseille-echecs.com",
      password: "Directeur2026!",
      name: "Directeur Sportif Marseille-Échecs",
      role: "director" as const,
      phone: "06 00 00 00 02",
    },
    {
      email: "coach@marseille-echecs.com",
      password: "Coach2026!",
      name: "Entraîneur Principal",
      role: "coach" as const,
      phone: "06 00 00 00 03",
    },
    {
      email: "secretaire@marseille-echecs.com",
      password: "Secretaire2026!",
      name: "Secrétariat Marseille-Échecs",
      role: "secretary" as const,
      phone: "06 00 00 00 04",
    },
  ];

  for (const u of demoUsers) {
    const existing = await getUserByEmail(u.email);
    if (!existing) {
      try {
        await auth.api.signUpEmail({
          body: {
            email: u.email,
            password: u.password,
            name: u.name,
            role: u.role,
            phone: u.phone,
          },
        });
        console.log(`✅ Compte créé : ${u.email} [${u.role}]`);
      } catch (err) {
        console.error(`Erreur création compte ${u.email}:`, err);
      }
    } else {
      console.log(`ℹ️ Compte existant : ${u.email} [${existing.role}]`);
    }
  }

  // 3. Récupération du coach pour assignation des cours
  const coachUser = await getUserByEmail("coach@marseille-echecs.com");
  const coachId = coachUser?.id || null;

  // 4. Seeding des Classes
  const existingClasses = await getAllClasses();
  if (existingClasses.length === 0) {
    await createClass({
      name: "Poussins Débutants",
      dayOfWeek: "Mercredi",
      startTime: "14:00",
      endTime: "15:30",
      level: "Débutants",
      coachId: coachId,
    });
    await createClass({
      name: "Perfectionnement Jeunes",
      dayOfWeek: "Samedi",
      startTime: "10:00",
      endTime: "12:00",
      level: "Initiés",
      coachId: coachId,
    });
    console.log("✅ 2 cours de démonstration créés pour le coach.");
  } else {
    console.log(`ℹ️ ${existingClasses.length} cours déjà présents.`);
  }

  // 5. Seeding des Saisons & Équipements d'Inventaire (Polo, Veste, Divers)
  const existingSeasons = await getInventorySeasons();
  if (existingSeasons.length === 0) {
    await createInventorySeason(2026, "Saison 2025-2026");
    await createInventorySeason(2027, "Saison 2026-2027");
    console.log("✅ 2 saisons d'inventaire créées (2026 et 2027).");
  } else {
    console.log(`ℹ️ ${existingSeasons.length} saisons d'inventaire déjà présentes.`);
  }

  const existingItems = await getAllEquipmentItems();
  if (existingItems.length === 0) {
    const items = [
      // POLO (catalogue réel Marseille-Échecs 2025/26)
      { category: "POLO" as const, type: "5-6 ans", quantitySinceLastInventory: 47, quantityIn: 20, threshold: 5 },
      { category: "POLO" as const, type: "7-8 ans", quantitySinceLastInventory: 68, quantityIn: 0, threshold: 5 },
      { category: "POLO" as const, type: "9-10 ans", quantitySinceLastInventory: 69, quantityIn: 0, threshold: 5 },
      { category: "POLO" as const, type: "11-13 ans", quantitySinceLastInventory: 57, quantityIn: 10, threshold: 5 },
      { category: "POLO" as const, type: "S", quantitySinceLastInventory: 34, quantityIn: 0, threshold: 5 },
      { category: "POLO" as const, type: "M", quantitySinceLastInventory: 12, quantityIn: 0, threshold: 5 },
      { category: "POLO" as const, type: "L", quantitySinceLastInventory: 20, quantityIn: 0, threshold: 5 },
      { category: "POLO" as const, type: "XL", quantitySinceLastInventory: 9, quantityIn: 0, threshold: 3 },
      { category: "POLO" as const, type: "XXL", quantitySinceLastInventory: 15, quantityIn: 0, threshold: 3 },
      { category: "POLO" as const, type: "Staff S", quantitySinceLastInventory: 5, quantityIn: 0, threshold: 2 },
      { category: "POLO" as const, type: "Capitaine S", quantitySinceLastInventory: 1, quantityIn: 0, threshold: 2 },
      { category: "POLO" as const, type: "Team SNEF", quantitySinceLastInventory: 1, quantityIn: 0, threshold: 2 },
      // VESTE
      { category: "VESTE" as const, type: "5-6 ans", quantitySinceLastInventory: 53, quantityIn: 0, threshold: 5 },
      { category: "VESTE" as const, type: "7-8 ans", quantitySinceLastInventory: 50, quantityIn: 0, threshold: 5 },
      { category: "VESTE" as const, type: "9-11 ans", quantitySinceLastInventory: 56, quantityIn: 7, threshold: 5 },
      { category: "VESTE" as const, type: "12-14 ans", quantitySinceLastInventory: 63, quantityIn: 7, threshold: 5 },
      { category: "VESTE" as const, type: "S", quantitySinceLastInventory: 30, quantityIn: 8, threshold: 5 },
      { category: "VESTE" as const, type: "M", quantitySinceLastInventory: 20, quantityIn: 4, threshold: 5 },
      { category: "VESTE" as const, type: "L", quantitySinceLastInventory: 12, quantityIn: 0, threshold: 5 },
      { category: "VESTE" as const, type: "XL", quantitySinceLastInventory: 9, quantityIn: 0, threshold: 3 },
      { category: "VESTE" as const, type: "XXL", quantitySinceLastInventory: 11, quantityIn: 0, threshold: 3 },
      // SOFTSHELL
      { category: "SOFTSHELL" as const, type: "Softshell 6 ans", quantitySinceLastInventory: 1, quantityIn: 0, threshold: 2 },
      { category: "SOFTSHELL" as const, type: "Softshell 8 ans", quantitySinceLastInventory: 15, quantityIn: 0, threshold: 3 },
      { category: "SOFTSHELL" as const, type: "Softshell 10 ans", quantitySinceLastInventory: 0, quantityIn: 0, threshold: 2 },
      { category: "SOFTSHELL" as const, type: "Softshell 12 ans", quantitySinceLastInventory: 3, quantityIn: 0, threshold: 2 },
      { category: "SOFTSHELL" as const, type: "Softshell S", quantitySinceLastInventory: 11, quantityIn: 0, threshold: 3 },
      { category: "SOFTSHELL" as const, type: "Softshell M", quantitySinceLastInventory: 5, quantityIn: 0, threshold: 3 },
      { category: "SOFTSHELL" as const, type: "Softshell L", quantitySinceLastInventory: 9, quantityIn: 0, threshold: 3 },
      { category: "SOFTSHELL" as const, type: "Capitaine XL", quantitySinceLastInventory: 3, quantityIn: 0, threshold: 2 },
      { category: "SOFTSHELL" as const, type: "Softshell XXL", quantitySinceLastInventory: 4, quantityIn: 0, threshold: 2 },
      // DIVERS
      { category: "DIVERS" as const, type: "Sac à dos", quantitySinceLastInventory: 248, quantityIn: 0, threshold: 10 },
      { category: "DIVERS" as const, type: "Sac bandoulière", quantitySinceLastInventory: 126, quantityIn: 0, threshold: 10 },
      { category: "DIVERS" as const, type: "Casquettes", quantitySinceLastInventory: 86, quantityIn: 0, threshold: 5 },
      { category: "DIVERS" as const, type: "Bonnets", quantitySinceLastInventory: 15, quantityIn: 0, threshold: 5 },
      { category: "DIVERS" as const, type: "Enigmat", quantitySinceLastInventory: 50, quantityIn: 0, threshold: 5 },
      { category: "DIVERS" as const, type: "Chessball", quantitySinceLastInventory: 25, quantityIn: 0, threshold: 5 },
      { category: "DIVERS" as const, type: "Echiquier en bois", quantitySinceLastInventory: 1, quantityIn: 0, threshold: 1 },
      { category: "DIVERS" as const, type: "Pièces en bois", quantitySinceLastInventory: 1, quantityIn: 0, threshold: 1 },
      { category: "DIVERS" as const, type: "Echiquier en plastique", quantitySinceLastInventory: 22, quantityIn: 0, threshold: 5 },
      { category: "DIVERS" as const, type: "Pendules DGT 2500", quantitySinceLastInventory: 5, quantityIn: 0, threshold: 2 },
      { category: "DIVERS" as const, type: "Pendules DGT 3000", quantitySinceLastInventory: 9, quantityIn: 0, threshold: 2 },
      { category: "DIVERS" as const, type: "Pendules 2010", quantitySinceLastInventory: 25, quantityIn: 0, threshold: 5 },
    ];

    for (const item of items) {
      await createEquipmentItem(item);
    }
    console.log(`✅ ${items.length} équipements réels Marseille-Échecs créés (Polo, Veste, SoftShell, Divers).`);
  } else {
    console.log(`ℹ️ ${existingItems.length} équipements d'inventaire déjà présents.`);
  }

  await closeDbPool();
  console.log("🎉 Seeding terminé avec succès !");
}

seed().catch((err) => {
  console.error("Erreur générale seeding:", err);
  process.exit(1);
});
