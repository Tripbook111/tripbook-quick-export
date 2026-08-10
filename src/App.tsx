import { useCallback, useEffect, useMemo, useState } from "react";
import { Boxes, CalendarRange, Check, ChevronDown, ClipboardCopy, Cloud, FileDown, FilePlus2, FileText, History, Languages, LogOut, Menu, Minus, Plane, Plus, RefreshCw, Save, Settings, ShoppingCart, SlidersHorizontal, Tags, Users, WandSparkles } from "lucide-react";
import { BulkDailyFeeModal } from "./components/BulkDailyFeeModal";
import { DirectQuoteHistoryDrawer } from "./components/DirectQuoteHistoryDrawer";
import { PrintPreview } from "./components/PrintPreview";
import { Modal } from "./components/Modal";
import { ProformaInvoiceModal } from "./components/ProformaInvoiceModal";
import { createEmptyPlan, defaultSettings, seedProducts, seedTemplates } from "./data/seed";
import { createDirectQuoteDay, generateCustomerText, generateDirectQuoteText, quantityForUnit, synchronizeAutoQuote, synchronizeDirectQuoteDailyFees } from "./lib/logic";
import { createId } from "./lib/id";
import { loadDirectQuote, loadPlan, loadSettings, makeBackup, normalizeDirectQuote, normalizeProducts, saveLocal, STORAGE_KEYS, validateBackup } from "./lib/storage";
import { createDirectQuoteGroup, renameDirectQuoteGroup, type ServerBootstrap } from "./lib/serverApi";
import { useSharedCollectionSync, useSharedSettingsSync, type SyncStatus } from "./lib/useServerSync";
import { addSavedDirectQuoteVersion, addSavedVersion, createSavedDirectQuoteVersion, createSavedVersion, duplicateSavedDirectQuoteVersion, duplicateSavedVersion, nextDirectQuoteVersion, nextProposalVersion, normalizeSavedDirectQuotes, normalizeSavedProposals } from "./lib/versioning";
import { DirectQuotePage } from "./pages/DirectQuotePage";
import { AutoDocumentPage } from "./pages/AutoDocumentPage";
import { PriceLibraryPage } from "./pages/PriceLibraryPage";
import { QuickPlanPage } from "./pages/QuickPlanPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TemplateLibraryPage } from "./pages/TemplateLibraryPage";
import { GUIDE_LANGUAGES, type DirectQuote, type DirectQuoteGroup, type GuideLanguage, type PriceProduct, type ProposalPlan, type QuoteItem, type RouteTemplate, type SavedDirectQuote, type SavedProposal } from "./types";

type Page = "quick" | "direct" | "documents" | "templates" | "prices" | "settings";
type SavedTextEdit = {
  source: "quick" | "direct";
  kind: "note" | "customer" | "proposal";
  title: string;
  label: string;
  value: string;
  targetId?: string;
  version?: number;
  customerName?: string;
  proposalName?: string;
};

const NAV_ITEMS: Array<{ id: Page; label: string; icon: typeof CalendarRange }> = [
  { id: "quick", label: "快速方案", icon: CalendarRange },
  { id: "direct", label: "直接报价", icon: ShoppingCart },
  { id: "documents", label: "自动制作", icon: FileText },
  { id: "templates", label: "模板库", icon: Boxes },
  { id: "prices", label: "价格库", icon: Tags },
  { id: "settings", label: "设置", icon: Settings },
];

const SELECTED_DIRECT_GROUP_KEY = "qtp-selected-direct-group-v1";
const mergeServerTemplates = (stored: RouteTemplate[]) => {
  const ids = new Set(stored.map((template) => template.id));
  return [...stored, ...seedTemplates.filter((template) => !ids.has(template.id))];
};

async function copyText(text: string) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  const area = document.createElement("textarea"); area.value = text; document.body.appendChild(area); area.select(); document.execCommand("copy"); area.remove();
}

interface AppProps {
  initialServerData: ServerBootstrap;
  onLogout: () => Promise<void>;
}

export function App({ initialServerData, onLogout }: AppProps) {
  const [page, setPage] = useState<Page>("quick");
  const [products, setProducts] = useState<PriceProduct[]>(() => normalizeProducts(initialServerData.products));
  const [templates, setTemplates] = useState(() => mergeServerTemplates(initialServerData.templates));
  const [plan, setPlan] = useState<ProposalPlan>(() => synchronizeAutoQuote(loadPlan(), normalizeProducts(initialServerData.products)));
  const [directQuote, setDirectQuote] = useState<DirectQuote>(() => synchronizeDirectQuoteDailyFees(loadDirectQuote(), normalizeProducts(initialServerData.products)));
  const [settings, setSettings] = useState(() => initialServerData.settings ?? loadSettings());
  const [savedProposals, setSavedProposals] = useState<SavedProposal[]>(() => normalizeSavedProposals(initialServerData.savedProposals));
  const [savedDirectQuotes, setSavedDirectQuotes] = useState<SavedDirectQuote[]>(() => normalizeSavedDirectQuotes(initialServerData.savedDirectQuotes));
  const [directGroups, setDirectGroups] = useState<DirectQuoteGroup[]>(initialServerData.groups);
  const [selectedDirectGroupId, setSelectedDirectGroupId] = useState(() =>
    localStorage.getItem(SELECTED_DIRECT_GROUP_KEY) || initialServerData.groups[0]?.id || "");
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("idle");
  const [syncError, setSyncError] = useState("");
  const [costsHidden, setCostsHidden] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [piOpen, setPiOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [saveCustomerName, setSaveCustomerName] = useState("");
  const [saveName, setSaveName] = useState("");
  const [saveNote, setSaveNote] = useState("");
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [directHistoryOpen, setDirectHistoryOpen] = useState(false);
  const [bulkDailyFeeOpen, setBulkDailyFeeOpen] = useState(false);
  const [savedTextEdit, setSavedTextEdit] = useState<SavedTextEdit | null>(null);
  const [saveSource, setSaveSource] = useState<"quick" | "direct">("quick");
  const [activeSavedContext, setActiveSavedContext] = useState<{ customerName: string; proposalName: string } | null>(null);
  const [activeSavedDirectContext, setActiveSavedDirectContext] = useState<{ customerName: string; proposalName: string } | null>(null);
  const isQuotePage = page === "quick" || page === "direct";
  const activePeople = page === "direct" ? directQuote.people : plan.people;

  const reportSyncStatus = useCallback((status: SyncStatus, message?: string) => {
    setSyncStatus(status);
    if (status === "error") setSyncError(message || "共享数据保存失败");
    else if (status === "saved") setSyncError("");
  }, []);
  useSharedCollectionSync("products", products, initialServerData.products, reportSyncStatus);
  useSharedCollectionSync("templates", templates, initialServerData.templates, reportSyncStatus);
  useSharedCollectionSync("savedProposals", savedProposals, initialServerData.savedProposals, reportSyncStatus);
  useSharedCollectionSync("savedDirectQuotes", savedDirectQuotes, initialServerData.savedDirectQuotes, reportSyncStatus);
  useSharedSettingsSync(settings, initialServerData.settings, reportSyncStatus);

  useEffect(() => saveLocal(STORAGE_KEYS.products, products), [products]);
  useEffect(() => saveLocal(STORAGE_KEYS.templates, templates), [templates]);
  useEffect(() => saveLocal(STORAGE_KEYS.plan, plan), [plan]);
  useEffect(() => saveLocal(STORAGE_KEYS.direct, directQuote), [directQuote]);
  useEffect(() => saveLocal(STORAGE_KEYS.settings, settings), [settings]);
  useEffect(() => saveLocal(STORAGE_KEYS.saved, savedProposals), [savedProposals]);
  useEffect(() => saveLocal(STORAGE_KEYS.savedDirect, savedDirectQuotes), [savedDirectQuotes]);
  useEffect(() => {
    if (selectedDirectGroupId && directGroups.some((group) => group.id === selectedDirectGroupId)) {
      localStorage.setItem(SELECTED_DIRECT_GROUP_KEY, selectedDirectGroupId);
      return;
    }
    const fallback = directGroups[0]?.id ?? "";
    setSelectedDirectGroupId(fallback);
    if (fallback) localStorage.setItem(SELECTED_DIRECT_GROUP_KEY, fallback);
  }, [directGroups, selectedDirectGroupId]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(""), 2600); return () => window.clearTimeout(timer); }, [toast]);

  const notify = (message: string) => setToast(message);
  const addDirectGroup = async (name: string) => {
    try {
      const group = await createDirectQuoteGroup(name);
      setDirectGroups((current) => [...current, group].sort((a, b) => a.sortOrder - b.sortOrder));
      setSelectedDirectGroupId(group.id);
      notify(`已新增分组：${group.name}`);
      return group;
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "新增分组失败");
      return null;
    }
  };
  const renameDirectGroup = async (id: string, name: string) => {
    try {
      const group = await renameDirectQuoteGroup(id, name);
      setDirectGroups((current) => current.map((item) => item.id === id ? group : item));
      notify(`分组已重命名为：${group.name}`);
      return group;
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "重命名分组失败");
      return null;
    }
  };
  const updatePeople = (nextValue: number) => {
    const people = Math.max(1, Math.min(99, nextValue));
    if (page === "direct") {
      setDirectQuote((current) => synchronizeDirectQuoteDailyFees({
        ...current,
        people,
        items: current.items.map((item) => {
          const product = products.find((target) => target.id === item.productId);
          return product && (product.unit === "每人" || product.unit === "每人每天") ? { ...item, quantity: quantityForUnit(product.unit, people) } : item;
        }),
        updatedAt: new Date().toISOString(),
      }, products));
    } else setPlan((current) => current.autoMatch
      ? synchronizeAutoQuote({ ...current, people }, products)
      : {
          ...current,
          people,
          items: current.items.map((item) =>
            item.unit === "每人" || item.unit === "每人每天"
              ? { ...item, quantity: quantityForUnit(item.unit, people, item.dayId ? 1 : current.days.length || 1) }
              : item,
          ),
          updatedAt: new Date().toISOString(),
        });
  };

  const changeLanguage = (language: GuideLanguage) => setPlan((current) => synchronizeAutoQuote({ ...current, guideLanguage: language }, products));
  const toggleAutoMatch = () => setPlan((current) => {
    const next = { ...current, autoMatch: !current.autoMatch };
    return next.autoMatch ? synchronizeAutoQuote(next, products) : next;
  });
  const newPlan = () => {
    if (!window.confirm("新建方案？当前内容已自动保存，但未手动保存的快照不会保留。")) return;
    setPlan(createEmptyPlan()); setActiveSavedContext(null); setPage("quick"); notify("已创建新方案");
  };
  const saveProposal = () => {
    setSaveSource("quick");
    const currentContext = activeSavedContext?.proposalName === plan.title ? activeSavedContext : null;
    setSaveCustomerName(currentContext?.customerName ?? savedProposals[0]?.customerName ?? "");
    setSaveName(currentContext?.proposalName ?? (plan.title === "未命名快速方案" ? "成都三日快速方案" : plan.title));
    setSaveNote("");
    setSaveModalOpen(true);
  };
  const saveDirectQuote = () => {
    if (!selectedDirectGroupId) {
      notify("请先在直接报价页面选择所属分组");
      return;
    }
    setSaveSource("direct");
    const defaultCustomer = activeSavedDirectContext?.customerName
      ?? savedDirectQuotes[0]?.customerName
      ?? savedProposals[0]?.customerName
      ?? "";
    const city = directQuote.days[0]?.city || directQuote.city || "";
    setSaveCustomerName(defaultCustomer);
    setSaveName(activeSavedDirectContext?.proposalName ?? `${city || "未命名"}直接报价`);
    setSaveNote("");
    setSaveModalOpen(true);
  };
  const commitSaveProposal = () => {
    const customerName = saveCustomerName.trim();
    const proposalName = saveName.trim();
    if (!customerName || !proposalName) return;
    if (saveSource === "direct") {
      const saved = createSavedDirectQuoteVersion({
        customerName,
        proposalName,
        versionNote: saveNote,
        groupId: selectedDirectGroupId,
        quote: directQuote,
        costsHidden,
        savedDirectQuotes,
      });
      setDirectQuote(saved.quote);
      setActiveSavedDirectContext({ customerName: saved.customerName, proposalName: saved.proposalName });
      setSavedDirectQuotes((current) => addSavedDirectQuoteVersion(current, saved));
      setSaveModalOpen(false);
      notify(`已保存直接报价：${saved.customerName} · ${saved.proposalName} · V${saved.version}`);
      return;
    }
    const saved = createSavedVersion({ customerName, proposalName, versionNote: saveNote, plan, savedProposals });
    setPlan(saved.plan);
    setActiveSavedContext({ customerName: saved.customerName, proposalName: saved.proposalName });
    setSavedProposals((current) => addSavedVersion(current, saved));
    setSaveModalOpen(false);
    notify(`已保存 ${saved.customerName} · ${saved.proposalName} · V${saved.version}`);
  };
  const copyCustomer = async () => { const text = page === "direct" ? generateDirectQuoteText(directQuote) : generateCustomerText(plan); await copyText(text); notify("客户文字已复制"); };
  const saveItemToLibrary = (item: QuoteItem, city: string) => {
    const next: PriceProduct = {
      id: createId(),
      city,
      category: item.category,
      nameZh: item.nameZh.trim() || "未命名服务",
      nameEn: item.invoiceDescriptionEn?.trim() || item.nameEn.trim() || item.nameZh.trim() || "Custom service",
      costPrice: item.costPrice,
      quotePrice: item.quotePrice,
      unit: item.unit,
      enabled: true,
      userAdded: true,
    };
    setProducts((current) => [...current, next]);
    notify(`已加入报价库：${next.nameZh}`);
    return next;
  };
  const exportBackup = () => {
    const backup = makeBackup({ products, templates, plan, directQuote, settings, savedProposals, savedDirectQuotes });
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `quick-tour-proposal-backup-${new Date().toISOString().slice(0, 10)}.json`; anchor.click(); URL.revokeObjectURL(url); notify("JSON 备份已导出");
  };
  const importBackup = async (file: File) => {
    try {
      const backup = validateBackup(JSON.parse(await file.text()));
      if (!window.confirm("导入会覆盖共享数据并同步给所有员工，继续吗？")) return;
      const restoredProducts = normalizeProducts(backup.products); setProducts(restoredProducts); setTemplates(backup.templates); setPlan(backup.plan); setDirectQuote(synchronizeDirectQuoteDailyFees(normalizeDirectQuote(backup.directQuote), restoredProducts)); setSettings(backup.settings); setSavedProposals(normalizeSavedProposals(backup.savedProposals)); setSavedDirectQuotes(normalizeSavedDirectQuotes(backup.savedDirectQuotes)); notify("备份恢复成功");
    } catch (error) { window.alert(error instanceof Error ? error.message : "导入失败"); }
  };
  const resetAll = () => {
    if (!window.confirm("第一次确认：将清空所有员工共用的存档、模板和价格修改。")) return;
    if (!window.confirm("第二次确认：此操作会影响所有员工且不可撤销，确定继续？")) return;
    const empty = createEmptyPlan(); const directDay = createDirectQuoteDay(0); setProducts(seedProducts); setTemplates(seedTemplates); setPlan(empty); setDirectQuote(synchronizeDirectQuoteDailyFees({ people: 3, city: "成都", days: [directDay], items: [], updatedAt: new Date().toISOString() }, seedProducts)); setSettings(defaultSettings); setSavedProposals([]); setSavedDirectQuotes([]); setActiveSavedContext(null); setActiveSavedDirectContext(null); notify("共享数据已恢复为示例状态");
  };
  const loadSaved = (saved: SavedProposal) => {
    if (!window.confirm(`加载“${saved.customerName} / ${saved.proposalName} / V${saved.version}”并覆盖当前快速方案？`)) return;
    setPlan(structuredClone(saved.plan));
    setActiveSavedContext({ customerName: saved.customerName, proposalName: saved.proposalName });
    setPage("quick");
    notify(`已加载 ${saved.proposalName} · V${saved.version}`);
  };
  const deleteSavedVersion = (id: string) => {
    const target = savedProposals.find((saved) => saved.id === id);
    if (!target || !window.confirm(`删除“${target.proposalName} · V${target.version}”？此操作不可撤销。`)) return;
    setSavedProposals((current) => current.filter((saved) => saved.id !== id));
    notify(`已删除 ${target.proposalName} · V${target.version}`);
  };
  const duplicateSaved = (source: SavedProposal) => {
    const saved = duplicateSavedVersion(savedProposals, source);
    setSavedProposals((current) => addSavedVersion(current, saved));
    notify(`已复制为 ${saved.proposalName} · V${saved.version}`);
  };
  const editSavedNote = (target: SavedProposal) => {
    setSavedTextEdit({ source: "quick", kind: "note", title: `修改版本备注 · ${target.proposalName} V${target.version}`, label: "版本备注", value: target.versionNote ?? "", targetId: target.id, version: target.version });
  };
  const renameSavedCustomer = (customerName: string) => {
    setSavedTextEdit({ source: "quick", kind: "customer", title: "修改客户名称", label: "客户名称", value: customerName, customerName });
  };
  const renameSavedProposal = (customerName: string, proposalName: string) => {
    setSavedTextEdit({ source: "quick", kind: "proposal", title: "修改方案名称", label: "方案名称", value: proposalName, customerName, proposalName });
  };
  const deleteSavedCustomer = (customerName: string) => {
    if (!window.confirm(`删除客户“${customerName}”及其全部快速方案版本？此操作不可撤销。`)) return;
    setSavedProposals((current) => current.filter((saved) => saved.customerName !== customerName));
    if (activeSavedContext?.customerName === customerName) setActiveSavedContext(null);
    notify(`已删除客户 ${customerName} 的全部快速方案`);
  };
  const deleteSavedProposalGroup = (customerName: string, proposalName: string) => {
    if (!window.confirm(`删除“${customerName} / ${proposalName}”的全部版本？此操作不可撤销。`)) return;
    setSavedProposals((current) => current.filter((saved) => saved.customerName !== customerName || saved.proposalName !== proposalName));
    if (activeSavedContext?.customerName === customerName && activeSavedContext.proposalName === proposalName) setActiveSavedContext(null);
    notify(`已删除 ${proposalName} 的全部版本`);
  };
  const loadSavedDirectQuote = (saved: SavedDirectQuote) => {
    if (!window.confirm(`加载“${saved.customerName} / ${saved.proposalName} / V${saved.version}”并覆盖当前直接报价？`)) return;
    setDirectQuote(structuredClone(saved.quote));
    setCostsHidden(saved.costsHidden);
    if (saved.groupId) setSelectedDirectGroupId(saved.groupId);
    setActiveSavedDirectContext({ customerName: saved.customerName, proposalName: saved.proposalName });
    setDirectHistoryOpen(false);
    setPage("direct");
    notify(`已加载直接报价 ${saved.proposalName} · V${saved.version}`);
  };
  const deleteSavedDirectVersion = (id: string) => {
    const target = savedDirectQuotes.find((saved) => saved.id === id);
    if (!target || !window.confirm(`删除直接报价“${target.proposalName} · V${target.version}”？此操作不可撤销。`)) return;
    setSavedDirectQuotes((current) => current.filter((saved) => saved.id !== id));
    notify(`已删除直接报价 ${target.proposalName} · V${target.version}`);
  };
  const duplicateSavedDirect = (source: SavedDirectQuote) => {
    const saved = duplicateSavedDirectQuoteVersion(savedDirectQuotes, source);
    setSavedDirectQuotes((current) => addSavedDirectQuoteVersion(current, saved));
    notify(`已复制直接报价为 ${saved.proposalName} · V${saved.version}`);
  };
  const editSavedDirectNote = (target: SavedDirectQuote) => {
    setSavedTextEdit({ source: "direct", kind: "note", title: `修改版本备注 · ${target.proposalName} V${target.version}`, label: "版本备注", value: target.versionNote ?? "", targetId: target.id, version: target.version });
  };
  const renameSavedDirectCustomer = (customerName: string) => {
    setSavedTextEdit({ source: "direct", kind: "customer", title: "修改客户名称", label: "客户名称", value: customerName, customerName });
  };
  const renameSavedDirectProposal = (customerName: string, proposalName: string) => {
    setSavedTextEdit({ source: "direct", kind: "proposal", title: "修改方案名称", label: "方案名称", value: proposalName, customerName, proposalName });
  };
  const deleteSavedDirectCustomer = (customerName: string) => {
    if (!window.confirm(`删除客户“${customerName}”及其全部直接报价版本？此操作不可撤销。`)) return;
    setSavedDirectQuotes((current) => current.filter((saved) => saved.customerName !== customerName));
    if (activeSavedDirectContext?.customerName === customerName) setActiveSavedDirectContext(null);
    notify(`已删除客户 ${customerName} 的全部直接报价`);
  };
  const deleteSavedDirectProposal = (customerName: string, proposalName: string) => {
    if (!window.confirm(`删除直接报价“${customerName} / ${proposalName}”的全部版本？此操作不可撤销。`)) return;
    setSavedDirectQuotes((current) => current.filter((saved) => saved.customerName !== customerName || saved.proposalName !== proposalName));
    if (activeSavedDirectContext?.customerName === customerName && activeSavedDirectContext.proposalName === proposalName) setActiveSavedDirectContext(null);
    notify(`已删除直接报价 ${proposalName} 的全部版本`);
  };
  const commitSavedTextEdit = () => {
    if (!savedTextEdit) return;
    const value = savedTextEdit.value.trim();
    if (savedTextEdit.kind !== "note" && !value) return;

    if (savedTextEdit.kind === "note" && savedTextEdit.targetId) {
      if (savedTextEdit.source === "direct") {
        setSavedDirectQuotes((current) => current.map((saved) => saved.id === savedTextEdit.targetId ? { ...saved, versionNote: value || undefined } : saved));
        notify(`已更新直接报价 V${savedTextEdit.version} 备注`);
      } else {
        setSavedProposals((current) => current.map((saved) => saved.id === savedTextEdit.targetId ? { ...saved, versionNote: value || undefined } : saved));
        notify(`已更新 V${savedTextEdit.version} 备注`);
      }
    }

    if (savedTextEdit.kind === "customer" && savedTextEdit.customerName && value !== savedTextEdit.customerName) {
      if (savedTextEdit.source === "direct") {
        setSavedDirectQuotes((current) => current.map((saved) => saved.customerName === savedTextEdit.customerName ? { ...saved, customerName: value } : saved));
        if (activeSavedDirectContext?.customerName === savedTextEdit.customerName) setActiveSavedDirectContext({ ...activeSavedDirectContext, customerName: value });
        notify(`直接报价客户已重命名为 ${value}`);
      } else {
        setSavedProposals((current) => current.map((saved) => saved.customerName === savedTextEdit.customerName ? { ...saved, customerName: value } : saved));
        if (activeSavedContext?.customerName === savedTextEdit.customerName) setActiveSavedContext({ ...activeSavedContext, customerName: value });
        notify(`客户已重命名为 ${value}`);
      }
    }

    if (savedTextEdit.kind === "proposal" && savedTextEdit.customerName && savedTextEdit.proposalName && value !== savedTextEdit.proposalName) {
      if (savedTextEdit.source === "direct") {
        setSavedDirectQuotes((current) => current.map((saved) =>
          saved.customerName === savedTextEdit.customerName && saved.proposalName === savedTextEdit.proposalName
            ? { ...saved, title: value, proposalName: value }
            : saved,
        ));
        if (activeSavedDirectContext?.customerName === savedTextEdit.customerName && activeSavedDirectContext.proposalName === savedTextEdit.proposalName) setActiveSavedDirectContext({ customerName: savedTextEdit.customerName, proposalName: value });
        notify(`直接报价方案已重命名为 ${value}`);
      } else {
        setSavedProposals((current) => current.map((saved) =>
          saved.customerName === savedTextEdit.customerName && saved.proposalName === savedTextEdit.proposalName
            ? { ...saved, title: value, proposalName: value, plan: { ...saved.plan, title: value } }
            : saved,
        ));
        if (activeSavedContext?.customerName === savedTextEdit.customerName && activeSavedContext.proposalName === savedTextEdit.proposalName) setActiveSavedContext({ customerName: savedTextEdit.customerName, proposalName: value });
        notify(`方案已重命名为 ${value}`);
      }
    }

    setSavedTextEdit(null);
  };

  const currentPageTitle = useMemo(() => NAV_ITEMS.find((item) => item.id === page)?.label ?? "快速方案", [page]);

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`}>
      <div className="brand-mark"><Plane size={25} strokeWidth={2.2} /></div>
      <nav>{NAV_ITEMS.map((item) => { const Icon = item.icon; return <button key={item.id} className={page === item.id ? "active" : ""} onClick={() => { setPage(item.id); setMobileNavOpen(false); }}><Icon size={22} /><span>{item.label}</span></button>; })}</nav>
      <span className="version">内网共享 · v{initialServerData.version}</span>
    </aside>
    <div className="app-main">
      <header className="topbar">
        <div className="brand-lockup"><button className="mobile-menu" onClick={() => setMobileNavOpen(!mobileNavOpen)}><Menu size={20} /></button><div><strong>Quick Tour Proposal</strong><span>快速行程报价工具 · {currentPageTitle}</span></div></div>
        {isQuotePage && <div className="top-controls">
          <div className="people-control"><span><Users size={16} />人数</span><div><button onClick={() => updatePeople(activePeople - 1)} aria-label="减少人数"><Minus size={15} /></button><strong>{activePeople}</strong><button onClick={() => updatePeople(activePeople + 1)} aria-label="增加人数"><Plus size={15} /></button></div></div>
          {page === "quick" && <><label className="language-control"><span><Languages size={16} />导游语言</span><select value={plan.guideLanguage} onChange={(event) => changeLanguage(event.target.value as GuideLanguage)}>{GUIDE_LANGUAGES.map((language) => <option key={language}>{language}</option>)}</select><ChevronDown size={14} /></label><button className={`auto-toggle ${plan.autoMatch ? "on" : ""}`} onClick={toggleAutoMatch}><span><WandSparkles size={16} />自动匹配</span><i /></button></>}
        </div>}
        <div className="top-actions">{page === "quick" && <><button className="ghost-button" onClick={newPlan}><FilePlus2 size={16} /> 新建方案</button><button className="ghost-button" onClick={saveProposal}><Save size={16} /> 保存版本</button></>}{page === "direct" && <><button className="ghost-button" onClick={() => setBulkDailyFeeOpen(true)}><SlidersHorizontal size={16} /> 批量调整费用</button><button className="ghost-button history-entry-button" onClick={() => setDirectHistoryOpen(true)}><History size={16} /> 历史版本{savedDirectQuotes.length > 0 && <span>{savedDirectQuotes.length}</span>}</button></>}<button className="icon-button settings-shortcut" onClick={() => window.location.reload()} aria-label="刷新共享数据" title="刷新共享数据"><RefreshCw size={18} /></button><button className="icon-button settings-shortcut" onClick={() => setPage("settings")} aria-label="设置"><Settings size={18} /></button><button className="icon-button settings-shortcut" onClick={() => void onLogout()} aria-label="退出登录" title="退出登录"><LogOut size={18} /></button></div>
      </header>
      <div className={`content-area ${isQuotePage ? "with-actionbar" : ""}`}>
        {page === "quick" && <QuickPlanPage plan={plan} setPlan={setPlan} templates={templates} products={products} costsHidden={costsHidden} onToggleCosts={() => setCostsHidden(!costsHidden)} notify={notify} onSaveItemToLibrary={saveItemToLibrary} />}
        {page === "direct" && <DirectQuotePage quote={directQuote} setQuote={setDirectQuote} products={products} costsHidden={costsHidden} onToggleCosts={() => setCostsHidden(!costsHidden)} notify={notify} onSaveItemToLibrary={saveItemToLibrary} onUpdateLibraryProduct={(product) => setProducts((current) => current.map((item) => item.id === product.id ? product : item))} onDeleteLibraryProduct={(id) => setProducts((current) => current.filter((product) => product.id !== id))} groups={directGroups} selectedGroupId={selectedDirectGroupId} onSelectGroup={setSelectedDirectGroupId} onCreateGroup={addDirectGroup} onRenameGroup={renameDirectGroup} />}
        {page === "documents" && <AutoDocumentPage notify={notify} />}
        {page === "templates" && <TemplateLibraryPage templates={templates} setTemplates={setTemplates} products={products} notify={notify} />}
        {page === "prices" && <PriceLibraryPage products={products} setProducts={setProducts} notify={notify} />}
        {page === "settings" && <SettingsPage settings={settings} setSettings={setSettings} savedProposals={savedProposals} onLoadProposal={loadSaved} onDeleteProposal={deleteSavedVersion} onDuplicateProposal={duplicateSaved} onEditProposalNote={editSavedNote} onRenameCustomer={renameSavedCustomer} onRenameProposal={renameSavedProposal} onDeleteCustomer={deleteSavedCustomer} onDeleteProposalGroup={deleteSavedProposalGroup} savedDirectQuotes={savedDirectQuotes} directGroups={directGroups} onLoadDirectQuote={loadSavedDirectQuote} onDeleteDirectQuote={deleteSavedDirectVersion} onDuplicateDirectQuote={duplicateSavedDirect} onEditDirectQuoteNote={editSavedDirectNote} onRenameDirectCustomer={renameSavedDirectCustomer} onRenameDirectProposal={renameSavedDirectProposal} onDeleteDirectCustomer={deleteSavedDirectCustomer} onDeleteDirectProposal={deleteSavedDirectProposal} onExport={exportBackup} onImport={importBackup} onReset={resetAll} />}
      </div>
      {isQuotePage && <footer className="actionbar"><span className={syncStatus === "error" ? "sync-error" : ""}>{syncStatus === "saving" ? <Cloud size={15} /> : <Check size={15} />} {syncStatus === "saving" ? "正在同步共享数据" : syncStatus === "error" ? syncError : "当前草稿已保存，共享数据已同步"}</span><div>{page === "direct" && <button className="copy-button" onClick={saveDirectQuote}><Save size={17} /> 保存版本</button>}<button className="copy-button" onClick={copyCustomer}><ClipboardCopy size={17} /> 复制为文字</button><button className="copy-button pi-export-button" onClick={() => setPiOpen(true)}><FileText size={17} /> 导出 PI Word</button><button className="export-button" onClick={() => setPrintOpen(true)}><FileDown size={17} /> 导出 PDF</button></div></footer>}
    </div>
    {toast && <div className="toast"><Check size={16} />{toast}</div>}
    {printOpen && <PrintPreview mode={page === "direct" ? "direct" : "quick"} plan={plan} directQuote={directQuote} settings={settings} onClose={() => setPrintOpen(false)} />}
    {piOpen && <ProformaInvoiceModal mode={page === "direct" ? "direct" : "quick"} plan={plan} directQuote={directQuote} onApplyItems={(items) => page === "direct" ? setDirectQuote((current) => ({ ...current, items, updatedAt: new Date().toISOString() })) : setPlan((current) => ({ ...current, items, updatedAt: new Date().toISOString() }))} onClose={() => setPiOpen(false)} notify={notify} />}
    {bulkDailyFeeOpen && <BulkDailyFeeModal quote={directQuote} onClose={() => setBulkDailyFeeOpen(false)} onApply={(items, message) => { setDirectQuote((current) => ({ ...current, items, updatedAt: new Date().toISOString() })); setBulkDailyFeeOpen(false); notify(message); }} />}
    {directHistoryOpen && <DirectQuoteHistoryDrawer savedDirectQuotes={savedDirectQuotes} groups={directGroups} initialGroupId={selectedDirectGroupId} onClose={() => setDirectHistoryOpen(false)} onLoad={loadSavedDirectQuote} onDeleteVersion={deleteSavedDirectVersion} onDuplicate={duplicateSavedDirect} onEditNote={editSavedDirectNote} onRenameCustomer={renameSavedDirectCustomer} onRenameProposal={renameSavedDirectProposal} />}
    {savedTextEdit && <Modal title={savedTextEdit.title} onClose={() => setSavedTextEdit(null)} footer={<><button className="ghost-button" onClick={() => setSavedTextEdit(null)}>取消</button><button className="primary-button" disabled={savedTextEdit.kind !== "note" && !savedTextEdit.value.trim()} onClick={commitSavedTextEdit}>保存修改</button></>}>
      <div className="form-grid saved-text-edit-form">
        <label className="full-span">{savedTextEdit.label}
          {savedTextEdit.kind === "note"
            ? <textarea autoFocus rows={4} value={savedTextEdit.value} placeholder="可以留空，保存后清除备注" onChange={(event) => setSavedTextEdit({ ...savedTextEdit, value: event.target.value })} />
            : <input autoFocus value={savedTextEdit.value} onChange={(event) => setSavedTextEdit({ ...savedTextEdit, value: event.target.value })} />}
        </label>
        <p className="full-span modal-hint">{savedTextEdit.kind === "note" ? "备注只用于内部识别版本，不会出现在客户文件中。" : "修改后会同步更新该客户或方案下的全部相关版本。"}</p>
      </div>
    </Modal>}
    {saveModalOpen && <Modal title={saveSource === "direct" ? "保存直接报价版本" : "保存快速方案版本"} onClose={() => setSaveModalOpen(false)} footer={<><button className="ghost-button" onClick={() => setSaveModalOpen(false)}>取消</button><button className="primary-button" disabled={!saveCustomerName.trim() || !saveName.trim() || (saveSource === "direct" && !selectedDirectGroupId)} onClick={commitSaveProposal}>保存为 V{saveSource === "direct" ? nextDirectQuoteVersion(savedDirectQuotes, saveCustomerName, saveName) : nextProposalVersion(savedProposals, saveCustomerName, saveName)}</button></>}><div className="form-grid save-version-form">{saveSource === "direct" && <label className="full-span">所属分组<select value={selectedDirectGroupId} onChange={(event) => setSelectedDirectGroupId(event.target.value)}><option value="" disabled>请选择分组</option>{directGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select></label>}<label>客户名称<input autoFocus value={saveCustomerName} placeholder="例如：Khoi" onChange={(event) => setSaveCustomerName(event.target.value)} /></label><label>方案名称<input value={saveName} placeholder={saveSource === "direct" ? "例如：凤凰古城直接报价" : "例如：成都重庆 7 日方案"} onChange={(event) => setSaveName(event.target.value)} /></label><label className="full-span">版本备注（选填）<textarea rows={3} value={saveNote} placeholder="例如：更换为 7 座车，增加武隆一日游" onChange={(event) => setSaveNote(event.target.value)} /></label><div className="full-span next-version-preview"><span>即将保存</span><strong>{saveSource === "direct" ? `${directGroups.find((group) => group.id === selectedDirectGroupId)?.name || "未选择分组"} · ` : ""}{saveCustomerName.trim() || "未填写客户"} / {saveName.trim() || "未填写方案"} / V{saveSource === "direct" ? nextDirectQuoteVersion(savedDirectQuotes, saveCustomerName, saveName) : nextProposalVersion(savedProposals, saveCustomerName, saveName)}</strong></div><p className="full-span modal-hint">同一客户可以保存多个方案；同名方案会自动递增版本号，每个方案最多保留 30 个版本。</p></div></Modal>}
  </div>;
}
