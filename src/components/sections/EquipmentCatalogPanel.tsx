"use client";

import React, { useState } from "react";
import { Plus, Trash2, Lock, Check, X, AlertTriangle } from "lucide-react";
import { EquipmentCategory, EquipmentItemRecord } from "@/lib/db/schema";
import { groupEquipmentByCategory } from "./inventory_ui_helpers";

interface EquipmentCatalogPanelProps {
  items: EquipmentItemRecord[];
  canManage: boolean;
  selectedYear: number;
  showAddForm: boolean;
  onToggleAddForm: (show: boolean) => void;
  onChanged: () => Promise<void>;
  onNotify: (type: "success" | "error", message: string) => void;
}

const CATEGORY_ORDER: EquipmentCategory[] = ["POLO", "VESTE", "SOFTSHELL", "DIVERS"];

const CATEGORY_LABEL: Record<EquipmentCategory, string> = {
  POLO: "Polo",
  VESTE: "Veste",
  SOFTSHELL: "SoftShell",
  DIVERS: "Divers",
};

export function EquipmentCatalogPanel({
  items,
  canManage,
  selectedYear,
  showAddForm,
  onToggleAddForm,
  onChanged,
  onNotify,
}: EquipmentCatalogPanelProps) {
  const grouped = groupEquipmentByCategory(items);

  // Formulaire rapide "+ Produit"
  const [newCategory, setNewCategory] = useState<EquipmentCategory>("POLO");
  const [newType, setNewType] = useState("");
  const [newStock, setNewStock] = useState("10");
  const [newQtyIn, setNewQtyIn] = useState("0");
  const [newThreshold, setNewThreshold] = useState("5");
  const [submitting, setSubmitting] = useState(false);

  // Édition inline d'une cellule numérique (Stock actuel ou Entrée)
  const [editingCell, setEditingCell] = useState<{
    itemId: number;
    field: "quantitySinceLastInventory" | "quantityIn";
    value: string;
  } | null>(null);

  // Modale custom de confirmation de suppression
  const [itemToDelete, setItemToDelete] = useState<EquipmentItemRecord | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !newType.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/inventory/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: newCategory,
          type: newType.trim(),
          quantitySinceLastInventory: Number(newStock) || 0,
          quantityIn: Number(newQtyIn) || 0,
          threshold: Number(newThreshold) || 5,
          seasonYear: selectedYear,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onNotify("error", data.error || "Impossible d'ajouter ce produit.");
        return;
      }
      setNewType("");
      setNewStock("10");
      setNewQtyIn("0");
      setNewThreshold("5");
      onToggleAddForm(false);
      await onChanged();
      onNotify("success", `Produit "${data.item.type}" ajouté.`);
    } catch {
      onNotify("error", "Erreur réseau lors de l'ajout.");
    } finally {
      setSubmitting(false);
    }
  };

  const commitInlineEdit = async () => {
    if (!editingCell || !canManage) {
      setEditingCell(null);
      return;
    }
    const { itemId, field, value } = editingCell;
    const numericVal = Math.max(0, Math.floor(Number(value) || 0));
    setEditingCell(null);

    try {
      const res = await fetch(`/api/inventory/items/${itemId}?year=${selectedYear}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: numericVal }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onNotify("error", data.error || "Erreur mise à jour du stock.");
        return;
      }
      await onChanged();
    } catch {
      onNotify("error", "Erreur réseau lors de la mise à jour du stock.");
    }
  };

  const confirmDeleteItem = async () => {
    if (!canManage || !itemToDelete || !itemToDelete.canDelete) return;
    const item = itemToDelete;
    setDeletingItem(true);
    try {
      const res = await fetch(`/api/inventory/items/${item.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        onNotify("error", data.error || "Suppression refusée.");
        return;
      }
      setItemToDelete(null);
      await onChanged();
      onNotify("success", `Produit "${item.type}" supprimé.`);
    } catch {
      onNotify("error", "Erreur réseau lors de la suppression.");
    } finally {
      setDeletingItem(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
      {/* Bandeau bleu inspiré du titre "Stocks des équipements" du Google Sheet */}
      <div className="bg-sky-600 dark:bg-sky-700 text-white px-3.5 py-2 flex items-center justify-between">
        <span className="text-xs font-extrabold tracking-wide uppercase">
          Stocks des équipements
        </span>
        {canManage && (
          <button
            type="button"
            onClick={() => onToggleAddForm(!showAddForm)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-white/15 hover:bg-white/25 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            Produit
          </button>
        )}
      </div>

      {/* Formulaire inline compact "+ Produit" */}
      {canManage && showAddForm && (
        <form
          onSubmit={handleAddItem}
          className="p-3 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 space-y-2 text-xs"
        >
          <div className="grid grid-cols-12 gap-2">
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as EquipmentCategory)}
              className="col-span-4 px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-semibold"
            >
              <option value="POLO">Polo</option>
              <option value="VESTE">Veste</option>
              <option value="SOFTSHELL">SoftShell</option>
              <option value="DIVERS">Divers</option>
            </select>
            <input
              type="text"
              required
              placeholder="Nom / Taille (ex: 7-8 ans)"
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              className="col-span-8 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-12 gap-2 items-center">
            <div className="col-span-3">
              <input
                type="number"
                min={0}
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                title="Stock actuel"
                placeholder="Stock"
                className="w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-center"
              />
            </div>
            <div className="col-span-3">
              <input
                type="number"
                min={0}
                value={newQtyIn}
                onChange={(e) => setNewQtyIn(e.target.value)}
                title="Quantité entrée"
                placeholder="Entrée"
                className="w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-center"
              />
            </div>
            <div className="col-span-3">
              <input
                type="number"
                min={0}
                value={newThreshold}
                onChange={(e) => setNewThreshold(e.target.value)}
                title="Seuil alerte"
                placeholder="Seuil"
                className="w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-center"
              />
            </div>
            <div className="col-span-3 flex items-center justify-end gap-1">
              <button
                type="submit"
                disabled={submitting}
                className="p-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-50"
                title="Valider"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onToggleAddForm(false)}
                className="p-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-200"
                title="Annuler"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <p className="text-[10px] text-slate-500">
            Champs : Stock actuel · Quantité entrée · Seuil alerte
          </p>
        </form>
      )}

      {/* Tableau compact 6 colonnes fidèle à l'Excel (sans scroll horizontal sur desktop) */}
      <div className="overflow-x-auto max-h-[75vh] overflow-y-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="sticky top-0 z-10 bg-cyan-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200">
            <tr>
              <th className="py-1.5 px-1.5 text-left border-r border-slate-200/80 dark:border-slate-700/80">
                Type
              </th>
              <th className="py-1.5 px-1.5 text-left border-r border-slate-200/80 dark:border-slate-700/80">
                Produit
              </th>
              <th className="py-1.5 px-1 text-center border-r border-slate-200/80 dark:border-slate-700/80 leading-tight w-14">
                Stock<br />actuel
              </th>
              <th className="py-1.5 px-1 text-center border-r border-slate-200/80 dark:border-slate-700/80 leading-tight w-12">
                Entrée
              </th>
              <th className="py-1.5 px-1 text-center border-r border-slate-200/80 dark:border-slate-700/80 bg-emerald-100/80 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 leading-tight w-12">
                Sortie
              </th>
              <th className="py-1.5 px-1 text-center leading-tight w-14">
                Nouveau<br />stock
              </th>
              {canManage && <th className="py-1.5 px-0.5 w-7"></th>}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {items.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 7 : 6} className="py-8 text-center text-slate-400">
                  Aucun produit dans le catalogue.
                </td>
              </tr>
            ) : (
              CATEGORY_ORDER.map((category, catIdx) => {
                const catItems = grouped[category];
                if (catItems.length === 0) return null;

                return (
                  <React.Fragment key={category}>
                    {catIdx > 0 && (
                      <tr className="h-2 bg-slate-100/80 dark:bg-slate-800/60">
                        <td colSpan={canManage ? 7 : 6}></td>
                      </tr>
                    )}
                    {catItems.map((item) => {
                      const isEditingStock =
                        editingCell?.itemId === item.id &&
                        editingCell.field === "quantitySinceLastInventory";
                      const isEditingIn =
                        editingCell?.itemId === item.id &&
                        editingCell.field === "quantityIn";

                      return (
                        <tr
                          key={item.id}
                          className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          {/* Type de produit */}
                          <td className="py-1.5 px-1.5 font-semibold text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800 whitespace-nowrap">
                            {CATEGORY_LABEL[item.category]}
                          </td>

                          {/* Nom du produit */}
                          <td
                            title={item.type}
                            className="py-1.5 px-1.5 text-slate-800 dark:text-slate-100 border-r border-slate-100 dark:border-slate-800 max-w-[140px] truncate"
                          >
                            {item.type}
                          </td>

                          {/* Stock actuel (rouge clair si alerte stock bas, éditable inline au clic) */}
                          <td
                            className={`py-1 px-1 text-center border-r border-slate-100 dark:border-slate-800 tabular-nums ${
                              item.isLowStock
                                ? "bg-rose-100/90 text-rose-800 font-bold dark:bg-rose-500/20 dark:text-rose-300"
                                : "text-slate-700 dark:text-slate-200"
                            }`}
                          >
                            {isEditingStock ? (
                              <input
                                type="number"
                                min={0}
                                autoFocus
                                value={editingCell.value}
                                onChange={(e) =>
                                  setEditingCell({ ...editingCell, value: e.target.value })
                                }
                                onBlur={commitInlineEdit}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitInlineEdit();
                                  if (e.key === "Escape") setEditingCell(null);
                                }}
                                className="w-12 px-1 py-0.5 text-center rounded bg-white dark:bg-slate-900 border border-sky-500 text-xs outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canManage}
                                onClick={() =>
                                  canManage &&
                                  setEditingCell({
                                    itemId: item.id,
                                    field: "quantitySinceLastInventory",
                                    value: String(item.quantitySinceLastInventory),
                                  })
                                }
                                title={canManage ? "Cliquer pour modifier le stock actuel" : undefined}
                                className={`w-full py-0.5 rounded ${
                                  canManage ? "hover:bg-black/5 dark:hover:bg-white/10 cursor-text" : "cursor-default"
                                }`}
                              >
                                {item.quantitySinceLastInventory}
                              </button>
                            )}
                          </td>

                          {/* Quantité entrée (éditable inline au clic) */}
                          <td className="py-1 px-1 text-center border-r border-slate-100 dark:border-slate-800 tabular-nums text-slate-600 dark:text-slate-300">
                            {isEditingIn ? (
                              <input
                                type="number"
                                min={0}
                                autoFocus
                                value={editingCell.value}
                                onChange={(e) =>
                                  setEditingCell({ ...editingCell, value: e.target.value })
                                }
                                onBlur={commitInlineEdit}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitInlineEdit();
                                  if (e.key === "Escape") setEditingCell(null);
                                }}
                                className="w-12 px-1 py-0.5 text-center rounded bg-white dark:bg-slate-900 border border-sky-500 text-xs outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                disabled={!canManage}
                                onClick={() =>
                                  canManage &&
                                  setEditingCell({
                                    itemId: item.id,
                                    field: "quantityIn",
                                    value: String(item.quantityIn),
                                  })
                                }
                                title={canManage ? "Cliquer pour saisir une entrée de stock" : undefined}
                                className={`w-full py-0.5 rounded ${
                                  canManage ? "hover:bg-black/5 dark:hover:bg-white/10 cursor-text" : "cursor-default"
                                }`}
                              >
                                {item.quantityIn > 0 ? item.quantityIn : ""}
                              </button>
                            )}
                          </td>

                          {/* Quantité sortie (colonne verte calculée en direct sur la saison) */}
                          <td className="py-1.5 px-1 text-center border-r border-slate-100 dark:border-slate-800 bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-950 dark:text-emerald-200 font-bold tabular-nums">
                            {item.nbDistributed}
                          </td>

                          {/* Nouveau stock = Stock actuel + Entrée - Sortie */}
                          <td
                            className={`py-1.5 px-1 text-center font-bold tabular-nums ${
                              item.stockRemaining <= 0
                                ? "text-rose-600 dark:text-rose-400"
                                : item.isLowStock
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-slate-900 dark:text-white"
                            }`}
                          >
                            {item.stockRemaining}
                          </td>

                          {/* Suppression protégée (DELETE IF NEVER USED) */}
                          {canManage && (
                            <td className="py-1 px-0.5 text-center w-7">
                              {item.canDelete ? (
                                <button
                                  type="button"
                                  onClick={() => setItemToDelete(item)}
                                  title="Supprimer ce produit (jamais utilisé)"
                                  className="p-1 rounded text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-opacity"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ) : (
                                <span
                                  title={`Protégé : utilisé par ${item.usageCount} fiche(s) adhérent`}
                                  className="inline-flex p-1 text-slate-300 dark:text-slate-600"
                                >
                                  <Lock className="w-3 h-3" />
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modale custom de confirmation de suppression d'un produit */}
      {itemToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-item-modal-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="flex-1 min-w-0">
                <h3
                  id="delete-item-modal-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  Supprimer cet équipement ?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Voulez-vous supprimer définitivement{" "}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {itemToDelete.type}
                  </span>{" "}
                  ({CATEGORY_LABEL[itemToDelete.category]}) du catalogue ? Cette action est irréversible.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingItem}
                onClick={() => setItemToDelete(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deletingItem}
                onClick={confirmDeleteItem}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-colors disabled:opacity-50"
              >
                {deletingItem ? "Suppression..." : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
