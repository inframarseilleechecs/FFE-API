"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Plus,
  Search,
  Upload,
  AlertTriangle,
  Edit3,
  Trash2,
  X,
  RefreshCw,
  Eye,
  CheckCircle2,
  Users,
  Package,
} from "lucide-react";
import { useSession } from "@/lib/auth/client";
import { hasPermission } from "@/lib/auth/permissions";
import {
  EquipmentCategory,
  EquipmentItemRecord,
  EquipmentMemberRecord,
  InventorySeasonRecord,
} from "@/lib/db/schema";
import {
  computeInventorySummary,
  filterInventoryMembers,
  buildDirectEquipmentPatch,
  getEquipmentPillClass,
  formatSeasonTabLabel,
} from "./inventory_ui_helpers";
import { EquipmentCatalogPanel } from "./EquipmentCatalogPanel";
import { InventoryImportModal } from "./InventoryImportModal";

interface MemberFormState {
  id?: number;
  lastname: string;
  firstname: string;
  poloItemId: string;
  vesteItemId: string;
  softshellItemId: string;
  diversItemId: string;
}

const EMPTY_MEMBER_FORM: MemberFormState = {
  lastname: "",
  firstname: "",
  poloItemId: "",
  vesteItemId: "",
  softshellItemId: "",
  diversItemId: "",
};

export function InventorySection() {
  const { data: session } = useSession();
  const canManage = hasPermission(session?.user?.role, "inventory:manage");

  const [seasons, setSeasons] = useState<InventorySeasonRecord[]>([]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [items, setItems] = useState<EquipmentItemRecord[]>([]);
  const [members, setMembers] = useState<EquipmentMemberRecord[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingMemberId, setSavingMemberId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [mobileTab, setMobileTab] = useState<"members" | "stocks">("members");
  const [showAddProductForm, setShowAddProductForm] = useState(false);

  // Modales locales (Nouvelle saison, Ajout/Édition Adhérent, Import Excel)
  const [showAddSeasonModal, setShowAddSeasonModal] = useState(false);
  const [newSeasonYear, setNewSeasonYear] = useState<string>("");
  const [newSeasonLabel, setNewSeasonLabel] = useState<string>("");
  const [seasonError, setSeasonError] = useState<string | null>(null);
  const [isCreatingSeason, setIsCreatingSeason] = useState(false);

  const [showMemberModal, setShowMemberModal] = useState(false);
  const [memberForm, setMemberForm] = useState<MemberFormState>(EMPTY_MEMBER_FORM);
  const [showImportModal, setShowImportModal] = useState(false);
  const [memberToDelete, setMemberToDelete] = useState<EquipmentMemberRecord | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);
  const [showLowStockPopover, setShowLowStockPopover] = useState(false);

  const notify = (type: "success" | "error", message: string) => {
    setFeedback({ type, message });
    setTimeout(() => setFeedback(null), 4000);
  };

  const fetchSeasons = useCallback(async () => {
    try {
      const res = await fetch("/api/inventory/seasons");
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Impossible de charger les saisons.");
      }
      const list: InventorySeasonRecord[] = data.seasons || [];
      setSeasons(list);
      if (list.length > 0) {
        setSelectedYear((prev) => (list.some((s) => s.year === prev) ? prev : list[0].year));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur de chargement des saisons.");
    }
  }, []);

  const fetchSeasonData = useCallback(async (year: number) => {
    setLoading(true);
    setError(null);
    try {
      const [membersRes, itemsRes] = await Promise.all([
        fetch(`/api/inventory/members?year=${year}`),
        fetch(`/api/inventory/items?year=${year}`),
      ]);
      const [membersData, itemsData] = await Promise.all([membersRes.json(), itemsRes.json()]);

      if (!membersRes.ok || !membersData.success) {
        throw new Error(membersData.error || "Impossible de charger les adhérents.");
      }
      if (!itemsRes.ok || !itemsData.success) {
        throw new Error(itemsData.error || "Impossible de charger les stocks.");
      }

      setMembers(membersData.members || []);
      setItems(itemsData.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur de chargement de l'inventaire.");
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshStocksOnly = useCallback(async (year: number) => {
    try {
      const res = await fetch(`/api/inventory/items?year=${year}`);
      const data = await res.json();
      if (res.ok && data.success) {
        setItems(data.items || []);
      }
    } catch {
      // Silencieux — le tableau reste cohérent
    }
  }, []);

  useEffect(() => {
    fetchSeasons();
  }, [fetchSeasons]);

  useEffect(() => {
    fetchSeasonData(selectedYear);
  }, [selectedYear, fetchSeasonData]);

  // Index rapide des articles par catégorie et par ID
  const poloItems = useMemo(() => items.filter((i) => i.category === "POLO"), [items]);
  const vesteItems = useMemo(() => items.filter((i) => i.category === "VESTE"), [items]);
  const softshellItems = useMemo(() => items.filter((i) => i.category === "SOFTSHELL"), [items]);
  const diversItems = useMemo(() => items.filter((i) => i.category === "DIVERS"), [items]);

  const itemById = useMemo(() => {
    const map = new Map<number, EquipmentItemRecord>();
    for (const item of items) map.set(item.id, item);
    return map;
  }, [items]);

  const summary = useMemo(() => computeInventorySummary(members, items), [members, items]);
  const lowStockItems = useMemo(() => items.filter((i) => i.isLowStock), [items]);
  const filteredMembers = useMemo(
    () => filterInventoryMembers(members, searchQuery),
    [members, searchQuery]
  );

  // --- Actions API ---

  const openAddSeasonModal = () => {
    const maxYear = seasons.length > 0 ? Math.max(...seasons.map((s) => s.year)) : 2026;
    setNewSeasonYear(String(maxYear + 1));
    setNewSeasonLabel(`Saison ${maxYear}-${maxYear + 1}`);
    setSeasonError(null);
    setShowAddSeasonModal(true);
  };

  const handleCreateSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    setSeasonError(null);
    const y = parseInt(newSeasonYear, 10);
    if (Number.isNaN(y) || y < 2000 || y > 2100) {
      setSeasonError("Veuillez saisir une année valide (ex: 2028).");
      return;
    }

    setIsCreatingSeason(true);
    try {
      const res = await fetch("/api/inventory/seasons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          year: y,
          label: newSeasonLabel.trim() || `Saison ${y - 1}-${y}`,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setSeasonError(data?.error || "Erreur lors de la création de la saison.");
        return;
      }
      await fetchSeasons();
      setSelectedYear(y);
      setShowAddSeasonModal(false);
      notify("success", `Saison ${formatSeasonTabLabel(y)} créée.`);
    } catch {
      setSeasonError("Erreur réseau lors de la création de la saison.");
    } finally {
      setIsCreatingSeason(false);
    }
  };

  const handleInlineEquipmentChange = async (
    member: EquipmentMemberRecord,
    fieldItem: "poloItemId" | "vesteItemId" | "softshellItemId" | "diversItemId",
    rawValue: string
  ) => {
    if (!canManage) return;
    const patch = buildDirectEquipmentPatch(fieldItem, rawValue);
    setSavingMemberId(member.id);
    try {
      const res = await fetch(`/api/inventory/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Erreur lors de la mise à jour.");
        return;
      }
      setMembers((prev) => prev.map((m) => (m.id === member.id ? data.member : m)));
      await refreshStocksOnly(selectedYear);
    } catch {
      notify("error", "Erreur réseau lors de la mise à jour.");
    } finally {
      setSavingMemberId(null);
    }
  };

  const openCreateMemberModal = () => {
    setMemberForm(EMPTY_MEMBER_FORM);
    setShowMemberModal(true);
  };

  const openEditMemberModal = (m: EquipmentMemberRecord) => {
    setMemberForm({
      id: m.id,
      lastname: m.lastname,
      firstname: m.firstname,
      poloItemId: m.poloItemId ? String(m.poloItemId) : "",
      vesteItemId: m.vesteItemId ? String(m.vesteItemId) : "",
      softshellItemId: m.softshellItemId ? String(m.softshellItemId) : "",
      diversItemId: m.diversItemId ? String(m.diversItemId) : "",
    });
    setShowMemberModal(true);
  };

  const handleSaveMemberForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const payload = {
      seasonYear: selectedYear,
      lastname: memberForm.lastname.trim(),
      firstname: memberForm.firstname.trim(),
      poloItemId: memberForm.poloItemId ? Number(memberForm.poloItemId) : null,
      vesteItemId: memberForm.vesteItemId ? Number(memberForm.vesteItemId) : null,
      softshellItemId: memberForm.softshellItemId ? Number(memberForm.softshellItemId) : null,
      diversItemId: memberForm.diversItemId ? Number(memberForm.diversItemId) : null,
    };

    try {
      const isEdit = Boolean(memberForm.id);
      const url = isEdit ? `/api/inventory/members/${memberForm.id}` : "/api/inventory/members";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Erreur lors de l'enregistrement.");
        return;
      }
      setShowMemberModal(false);
      await fetchSeasonData(selectedYear);
      notify("success", isEdit ? "Adhérent mis à jour." : "Adhérent ajouté.");
    } catch {
      notify("error", "Erreur réseau lors de l'enregistrement.");
    }
  };

  const confirmDeleteMember = async () => {
    if (!canManage || !memberToDelete) return;
    const member = memberToDelete;
    const displayName = `${member.lastname} ${member.firstname}`.trim();
    setDeletingMember(true);
    try {
      const res = await fetch(`/api/inventory/members/${member.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok || !data.success) {
        notify("error", data.error || "Erreur lors de la suppression.");
        return;
      }
      setMemberToDelete(null);
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      await refreshStocksOnly(selectedYear);
      notify("success", `${displayName} supprimé.`);
    } catch {
      notify("error", "Erreur réseau lors de la suppression.");
    } finally {
      setDeletingMember(false);
    }
  };

  // Helper de rendu d'une cellule pastille colorée (Polo / Veste / SoftShell / Divers)
  const renderEquipmentCell = (
    member: EquipmentMemberRecord,
    category: EquipmentCategory,
    fieldItem: "poloItemId" | "vesteItemId" | "softshellItemId" | "diversItemId",
    currentId: number | null,
    options: EquipmentItemRecord[]
  ) => {
    const selectedItem = currentId ? itemById.get(currentId) : null;
    const pillClass = getEquipmentPillClass(category, selectedItem?.type);
    const isBusy = savingMemberId === member.id;

    return (
      <td className="py-1 px-1.5 border-r border-slate-100 dark:border-slate-800/80">
        {canManage ? (
          <select
            value={currentId ? String(currentId) : ""}
            disabled={isBusy}
            onChange={(e) => handleInlineEquipmentChange(member, fieldItem, e.target.value)}
            className={`w-full min-w-[88px] px-2 py-1 rounded-full text-[11px] border outline-none cursor-pointer transition-colors disabled:opacity-60 ${pillClass}`}
          >
            <option value="" className="bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300">
              —
            </option>
            {options.map((item) => (
              <option
                key={item.id}
                value={String(item.id)}
                className="bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100"
              >
                {item.type}
              </option>
            ))}
          </select>
        ) : (
          <span
            className={`inline-block w-full text-center px-2 py-0.5 rounded-full text-[11px] border truncate ${pillClass}`}
          >
            {selectedItem ? selectedItem.type : "—"}
          </span>
        )}
      </td>
    );
  };

  return (
    <div className="space-y-3">
      {/* ====================================================================
          BARRE D'OUTILS COMPACTE (1 seule ligne : Saisons + Recherche + Actions)
         ==================================================================== */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2.5">
        {/* Gauche : Onglets Saisons (façon onglets Excel) + bouton + */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {seasons.map((s) => {
            const active = s.year === selectedYear;
            return (
              <button
                key={s.year}
                type="button"
                onClick={() => setSelectedYear(s.year)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  active
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                }`}
              >
                {formatSeasonTabLabel(s.year)}
              </button>
            );
          })}

          {canManage && (
            <button
              type="button"
              onClick={openAddSeasonModal}
              title="Ajouter une nouvelle saison"
              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}

          {!canManage && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-400">
              <Eye className="w-3 h-3" />
              Lecture seule
            </span>
          )}
        </div>

        {/* Centre : Recherche rapide + compteurs lisibles */}
        <div className="flex items-center gap-3 flex-1 min-w-[220px] flex-wrap sm:flex-nowrap">
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un adhérent..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs outline-none focus:border-emerald-600"
            />
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/70 dark:border-slate-700/70">
              <Users className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              {summary.totalMembers} {summary.totalMembers > 1 ? "adhérents" : "adhérent"}
            </span>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
              <Package className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {summary.totalDistributed} {summary.totalDistributed > 1 ? "sorties" : "sortie"}
            </span>

            {lowStockItems.length > 0 && (
              <div
                className="relative group"
                onMouseLeave={() => setShowLowStockPopover(false)}
              >
                <button
                  type="button"
                  onClick={() => setShowLowStockPopover((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/25 transition-colors cursor-help"
                  aria-expanded={showLowStockPopover}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>
                    {lowStockItems.length} {lowStockItems.length > 1 ? "stocks bas" : "stock bas"}
                  </span>
                </button>

                {/* Popover détaillant chaque article en alerte de stock bas */}
                <div
                  className={`${
                    showLowStockPopover ? "block" : "hidden group-hover:block"
                  } absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-64 z-30 rounded-xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 shadow-xl p-3 text-left`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wide pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Alertes stock bas ({lowStockItems.length})
                  </div>
                  <ul className="space-y-1.5 max-h-48 overflow-y-auto">
                    {lowStockItems.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-slate-700 dark:text-slate-200 truncate font-medium">
                          {item.type}
                        </span>
                        <span
                          className={`shrink-0 px-1.5 py-0.5 rounded text-[11px] font-bold tabular-nums ${
                            item.stockRemaining <= 0
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          }`}
                        >
                          reste {item.stockRemaining}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Droite : Actions globales (Importer Excel + Actualiser) */}
        <div className="flex items-center gap-1.5">
          {canManage && (
            <button
              type="button"
              onClick={() => setShowImportModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              Importer Excel
            </button>
          )}
          <button
            type="button"
            onClick={() => fetchSeasonData(selectedYear)}
            title="Actualiser"
            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Feedback & Erreurs */}
      {feedback && (
        <div
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold flex items-center justify-between ${
            feedback.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
              : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20"
          }`}
        >
          <span className="flex items-center gap-1.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5" />
            )}
            {feedback.message}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg px-3.5 py-2 text-xs font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20 flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Sélecteur mobile/tablette (< xl) pour basculer entre Adhérents et Stocks */}
      <div className="flex xl:hidden items-center gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-lg">
        <button
          type="button"
          onClick={() => setMobileTab("members")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
            mobileTab === "members"
              ? "bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-400 shadow-sm"
              : "text-slate-500"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          Adhérents ({filteredMembers.length})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("stocks")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
            mobileTab === "stocks"
              ? "bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shadow-sm"
              : "text-slate-500"
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          Stocks ({items.length})
        </button>
      </div>

      {/* ====================================================================
          VUE CÔTE À CÔTE (FIDÈLE AU GOOGLE SHEET CLUB)
          Gauche : Tableau Adhérents (6 colonnes) | Droite : Stocks live (6 colonnes)
         ==================================================================== */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* GAUCHE : TABLEAU ADHÉRENTS (6 colonnes strictes : Nom, Prénom, Polo, Veste, SoftShell, Divers) */}
        <div
          className={`xl:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden ${
            mobileTab === "stocks" ? "hidden xl:block" : "block"
          }`}
        >
          {/* Bandeau émeraude aligné avec "Stocks des équipements" à droite */}
          <div className="bg-emerald-700 dark:bg-emerald-800 text-white px-3.5 py-2 flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wide uppercase">
              Adhérents · {formatSeasonTabLabel(selectedYear)}
            </span>
            {canManage && (
              <button
                type="button"
                onClick={openCreateMemberModal}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-bold bg-white/15 hover:bg-white/25 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Adhérent
              </button>
            )}
          </div>

          <div className="overflow-x-auto max-h-[75vh] overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead className="sticky top-0 z-10 bg-emerald-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-emerald-950 dark:text-slate-200 text-[11px] font-bold">
                <tr>
                  <th className="py-2 px-2.5 text-left border-r border-slate-200/80 dark:border-slate-700/80">Nom</th>
                  <th className="py-2 px-2.5 text-left border-r border-slate-200/80 dark:border-slate-700/80">Prénom</th>
                  <th className="py-2 px-2 text-center border-r border-slate-200/80 dark:border-slate-700/80">Polo</th>
                  <th className="py-2 px-2 text-center border-r border-slate-200/80 dark:border-slate-700/80">Veste</th>
                  <th className="py-2 px-2 text-center border-r border-slate-200/80 dark:border-slate-700/80">SoftShell</th>
                  <th className="py-2 px-2 text-center">Divers</th>
                  {canManage && <th className="py-2 px-1.5 w-12"></th>}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {loading ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} className="py-10 text-center text-slate-400">
                      Chargement de la saison {formatSeasonTabLabel(selectedYear)}...
                    </td>
                  </tr>
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={canManage ? 7 : 6} className="py-10 text-center text-slate-400">
                      Aucun adhérent pour la saison {formatSeasonTabLabel(selectedYear)}.
                      {canManage && " Importez un fichier Excel ou cliquez sur + Adhérent."}
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => (
                    <tr
                      key={member.id}
                      className="group hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-1.5 px-2.5 font-semibold text-slate-900 dark:text-slate-100 border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap">
                        {member.lastname || "—"}
                      </td>
                      <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 border-r border-slate-100 dark:border-slate-800/80 whitespace-nowrap">
                        {member.firstname || "—"}
                      </td>

                      {renderEquipmentCell(member, "POLO", "poloItemId", member.poloItemId, poloItems)}
                      {renderEquipmentCell(member, "VESTE", "vesteItemId", member.vesteItemId, vesteItems)}
                      {renderEquipmentCell(
                        member,
                        "SOFTSHELL",
                        "softshellItemId",
                        member.softshellItemId,
                        softshellItems
                      )}
                      {renderEquipmentCell(member, "DIVERS", "diversItemId", member.diversItemId, diversItems)}

                      {canManage && (
                        <td className="py-1 px-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => openEditMemberModal(member)}
                              title="Modifier"
                              className="p-1 rounded text-slate-400 hover:text-marseille-600 hover:bg-marseille-50 dark:hover:bg-marseille-500/10"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setMemberToDelete(member)}
                              title="Supprimer"
                              className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* DROITE : STOCKS DES ÉQUIPEMENTS EN DIRECT (toujours visible sur desktop) */}
        <div
          className={`xl:col-span-5 ${mobileTab === "members" ? "hidden xl:block" : "block"}`}
        >
          <EquipmentCatalogPanel
            items={items}
            canManage={canManage}
            selectedYear={selectedYear}
            showAddForm={showAddProductForm}
            onToggleAddForm={setShowAddProductForm}
            onChanged={async () => {
              await refreshStocksOnly(selectedYear);
            }}
            onNotify={notify}
          />
        </div>
      </div>

      {/* ====================================================================
          MODALE 1 : AJOUTER UNE SAISON (+)
         ==================================================================== */}
      {showAddSeasonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Ajouter une saison
              </h3>
              <button
                type="button"
                onClick={() => setShowAddSeasonModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSeason} className="space-y-3 text-xs">
              {seasonError && (
                <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 px-3 py-2 text-rose-600 dark:text-rose-400 font-semibold">
                  {seasonError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Année de fin de saison (ex: 2028)
                </label>
                <input
                  type="number"
                  required
                  min={2000}
                  max={2100}
                  value={newSeasonYear}
                  onChange={(e) => {
                    setNewSeasonYear(e.target.value);
                    const y = parseInt(e.target.value, 10);
                    if (!Number.isNaN(y) && y >= 2000 && y <= 2100) {
                      setNewSeasonLabel(`Saison ${y - 1}-${y}`);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Libellé
                </label>
                <input
                  type="text"
                  value={newSeasonLabel}
                  onChange={(e) => setNewSeasonLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddSeasonModal(false)}
                  className="px-3 py-1.5 rounded-lg font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isCreatingSeason}
                  className="px-3.5 py-1.5 rounded-lg font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-60"
                >
                  {isCreatingSeason ? "Création..." : "Créer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODALE 2 : AJOUT / ÉDITION D'UN ADHÉRENT (6 champs stricts)
         ==================================================================== */}
      {showMemberModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {memberForm.id ? "Modifier l'adhérent" : `Nouvel adhérent (${formatSeasonTabLabel(selectedYear)})`}
              </h3>
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveMemberForm} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Nom *
                  </label>
                  <input
                    type="text"
                    required
                    value={memberForm.lastname}
                    onChange={(e) => setMemberForm((f) => ({ ...f, lastname: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Prénom
                  </label>
                  <input
                    type="text"
                    value={memberForm.firstname}
                    onChange={(e) => setMemberForm((f) => ({ ...f, firstname: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Polo
                  </label>
                  <select
                    value={memberForm.poloItemId}
                    onChange={(e) => setMemberForm((f) => ({ ...f, poloItemId: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">— Aucun —</option>
                    {poloItems.map((i) => (
                      <option key={i.id} value={String(i.id)}>
                        {i.type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Veste
                  </label>
                  <select
                    value={memberForm.vesteItemId}
                    onChange={(e) => setMemberForm((f) => ({ ...f, vesteItemId: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">— Aucun —</option>
                    {vesteItems.map((i) => (
                      <option key={i.id} value={String(i.id)}>
                        {i.type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    SoftShell
                  </label>
                  <select
                    value={memberForm.softshellItemId}
                    onChange={(e) =>
                      setMemberForm((f) => ({ ...f, softshellItemId: e.target.value }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">— Aucun —</option>
                    {softshellItems.map((i) => (
                      <option key={i.id} value={String(i.id)}>
                        {i.type}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    Divers
                  </label>
                  <select
                    value={memberForm.diversItemId}
                    onChange={(e) => setMemberForm((f) => ({ ...f, diversItemId: e.target.value }))}
                    className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="">— Aucun —</option>
                    {diversItems.map((i) => (
                      <option key={i.id} value={String(i.id)}>
                        {i.type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-3.5 py-1.5 rounded-lg font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg font-semibold bg-marseille-600 hover:bg-marseille-700 text-white"
                >
                  {memberForm.id ? "Enregistrer" : "Ajouter"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODALE 3 : IMPORT EXCEL + PRÉVISUALISATEUR
         ==================================================================== */}
      {showImportModal && (
        <InventoryImportModal
          seasonYear={selectedYear}
          onClose={() => setShowImportModal(false)}
          onImported={async (result) => {
            setShowImportModal(false);
            await fetchSeasonData(selectedYear);
            notify(
              "success",
              `Import terminé : ${result.created} créé(s), ${result.updated} mis à jour.`
            );
          }}
        />
      )}
      {/* ====================================================================
          MODALE 4 : CONFIRMATION DE SUPPRESSION D'UN ADHÉRENT
         ==================================================================== */}
      {memberToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-modal-title"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl w-full max-w-sm p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div className="flex-1 min-w-0">
                <h3
                  id="delete-member-modal-title"
                  className="text-sm font-bold text-slate-900 dark:text-white"
                >
                  Supprimer cet adhérent ?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  Voulez-vous supprimer{" "}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {`${memberToDelete.lastname} ${memberToDelete.firstname}`.trim()}
                  </span>{" "}
                  de la saison {formatSeasonTabLabel(selectedYear)} ? Les équipements attribués seront immédiatement remis en stock.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deletingMember}
                onClick={() => setMemberToDelete(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deletingMember}
                onClick={confirmDeleteMember}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-sm transition-colors disabled:opacity-50"
              >
                {deletingMember ? "Suppression..." : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
