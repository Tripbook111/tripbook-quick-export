import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { FolderKanban, Library, PackagePlus, Pencil, Plus, Save, Search, Trash2 } from "lucide-react";
import { QuoteCart } from "../components/QuoteCart";
import { CustomItemModal } from "../components/CustomItemModal";
import { Modal } from "../components/Modal";
import { PriceProductEditModal } from "../components/PriceProductEditModal";
import { QuickQuoteModal } from "../components/QuickQuoteModal";
import { addDaysToDate, addProductToDirectQuote, createDirectQuoteDay, synchronizeDirectQuoteDailyFees } from "../lib/logic";
import type { DirectQuote, DirectQuoteGroup, PriceProduct, QuoteItem } from "../types";

interface Props {
  quote: DirectQuote;
  setQuote: Dispatch<SetStateAction<DirectQuote>>;
  products: PriceProduct[];
  costsHidden: boolean;
  onToggleCosts: () => void;
  notify: (message: string) => void;
  onSaveItemToLibrary: (item: QuoteItem, city: string) => PriceProduct;
  onUpdateLibraryProduct: (product: PriceProduct) => void;
  onDeleteLibraryProduct: (id: string) => void;
  groups: DirectQuoteGroup[];
  selectedGroupId: string;
  onSelectGroup: (id: string) => void;
  onCreateGroup: (name: string) => Promise<DirectQuoteGroup | null>;
  onRenameGroup: (id: string, name: string) => Promise<DirectQuoteGroup | null>;
}

type LibraryGroup = "all" | "vehicle" | "guide" | "ticket" | "other";

const LIBRARY_GROUPS: Array<{ id: LibraryGroup; label: string }> = [
  { id: "all", label: "全部" },
  { id: "vehicle", label: "车辆" },
  { id: "guide", label: "导游" },
  { id: "ticket", label: "门票" },
  { id: "other", label: "其他" },
];

const libraryGroup = (product: PriceProduct): Exclude<LibraryGroup, "all"> => {
  if (["市区用车", "郊区用车", "接机", "送机", "接站", "送站"].includes(product.category) || /司机|用车|车辆|座车/.test(product.nameZh)) return "vehicle";
  if (product.category === "多语言导游" || /导游/.test(product.nameZh)) return "guide";
  if (["景点门票", "景区交通", "缆车", "游船"].includes(product.category) || /门票/.test(product.nameZh)) return "ticket";
  return "other";
};

export function DirectQuotePage({
  quote,
  setQuote,
  products,
  costsHidden,
  onToggleCosts,
  notify,
  onSaveItemToLibrary,
  onUpdateLibraryProduct,
  onDeleteLibraryProduct,
  groups,
  selectedGroupId,
  onSelectGroup,
  onCreateGroup,
  onRenameGroup,
}: Props) {
  const [selectedDayId, setSelectedDayId] = useState(quote.days[0]?.id ?? "");
  const [customOpen, setCustomOpen] = useState(false);
  const [customDayId, setCustomDayId] = useState("");
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryCategory, setLibraryCategory] = useState<LibraryGroup>("all");
  const [libraryCity, setLibraryCity] = useState("全部城市");
  const [editingProduct, setEditingProduct] = useState<PriceProduct | null>(null);
  const [groupManagerOpen, setGroupManagerOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [groupNames, setGroupNames] = useState<Record<string, string>>(() => Object.fromEntries(groups.map((group) => [group.id, group.name])));
  const [groupSaving, setGroupSaving] = useState(false);
  const activeDayId = quote.days.some((day) => day.id === selectedDayId) ? selectedDayId : quote.days[0]?.id ?? "";
  const activeDayIndex = Math.max(0, quote.days.findIndex((day) => day.id === activeDayId));
  const activeDay = quote.days[activeDayIndex];
  const userProducts = useMemo(() => products.filter((product) => product.enabled && product.userAdded), [products]);
  const libraryCities = useMemo(() => Array.from(new Set(userProducts.map((product) => product.city))).sort((a, b) => a.localeCompare(b, "zh-CN")), [userProducts]);
  const visibleLibraryProducts = useMemo(() => {
    const keyword = libraryQuery.trim().toLocaleLowerCase();
    return userProducts.filter((product) =>
      (libraryCategory === "all" || libraryGroup(product) === libraryCategory) &&
      (libraryCity === "全部城市" || product.city === libraryCity) &&
      (!keyword || `${product.nameZh} ${product.nameEn} ${product.city}`.toLocaleLowerCase().includes(keyword)));
  }, [libraryCategory, libraryCity, libraryQuery, userProducts]);
  const groupedLibraryProducts = LIBRARY_GROUPS
    .filter((group) => group.id !== "all")
    .map((group) => ({ ...group, items: visibleLibraryProducts.filter((product) => libraryGroup(product) === group.id) }))
    .filter((group) => group.items.length > 0);

  const addQuickQuoteItem = (item: QuoteItem, saveToLibrary: boolean) => {
    const isDailyFee = item.category === "保险" || item.category === "服务费";
    const existingDailyFee = isDailyFee ? quote.items.find((entry) => entry.dayId === item.dayId && entry.category === item.category) : undefined;
    let savedItem = existingDailyFee ? { ...existingDailyFee, ...item, id: existingDailyFee.id, sourceKey: existingDailyFee.sourceKey } : item;
    if (saveToLibrary) {
      const savedProduct = onSaveItemToLibrary(savedItem, activeDay?.city || quote.city);
      savedItem = { ...savedItem, productId: savedProduct.id };
    }
    setQuote((current) => ({
      ...current,
      items: existingDailyFee ? current.items.map((entry) => entry.id === existingDailyFee.id ? savedItem : entry) : [...current.items, savedItem],
      updatedAt: new Date().toISOString(),
    }));
    if (!saveToLibrary) notify(`${existingDailyFee ? "已更新" : "已加入"} Day ${String(activeDayIndex + 1).padStart(2, "0")}：${item.nameZh}`);
  };

  const addLibraryProduct = (product: PriceProduct) => {
    if (!activeDayId) return;
    setQuote((current) => synchronizeDirectQuoteDailyFees(addProductToDirectQuote(current, product, activeDayId), products));
    notify(`已加入 Day ${String(activeDayIndex + 1).padStart(2, "0")}：${product.nameZh}`);
  };

  const addDay = () => {
    const day = { ...createDirectQuoteDay(quote.days.length, quote.days[0]?.date), city: activeDay?.city || quote.city };
    setQuote((current) => synchronizeDirectQuoteDailyFees({ ...current, days: [...current.days, day] }, products));
    setSelectedDayId(day.id);
    notify("已新增一天直接报价");
  };

  const deleteDay = (dayId: string) => {
    if (quote.days.length <= 1 || !window.confirm("删除这一天及其全部报价明细？")) return;
    const nextDays = quote.days.filter((day) => day.id !== dayId);
    setQuote((current) => synchronizeDirectQuoteDailyFees({ ...current, days: nextDays, items: current.items.filter((item) => item.dayId !== dayId) }, products));
    setSelectedDayId(nextDays[0]?.id ?? "");
  };

  const updateDayDate = (dayId: string, date: string) => setQuote((current) => {
    const index = current.days.findIndex((day) => day.id === dayId);
    const days = current.days.map((day, dayIndex) => ({ ...day, date: dayIndex === index ? date : index === 0 && date ? addDaysToDate(date, dayIndex) : day.date }));
    return { ...current, days, updatedAt: new Date().toISOString() };
  });

  const updateDayCity = (city: string) => setQuote((current) => ({
    ...current,
    city,
    days: current.days.map((day) => day.id === activeDayId ? { ...day, city } : day),
    updatedAt: new Date().toISOString(),
  }));

  return (
    <main className="workspace direct-workspace simplified-direct-workspace">
      <section className="direct-owner-group-bar">
        <div><span><FolderKanban size={17} /></span><div><strong>直接报价所属分组</strong><small>保存版本时会归入所选分组，所有员工均可查看</small></div></div>
        <label>
          <select value={selectedGroupId} onChange={(event) => onSelectGroup(event.target.value)}>
            <option value="" disabled>请选择分组</option>
            {groups.map((group) => <option value={group.id} key={group.id}>{group.name}</option>)}
          </select>
        </label>
        <button className="ghost-button" onClick={() => {
          setGroupNames(Object.fromEntries(groups.map((group) => [group.id, group.name])));
          setGroupManagerOpen(true);
        }}><Pencil size={14} />管理分组</button>
      </section>
      <section className="panel direct-entry-panel">
        <header className="panel-header direct-entry-header"><div><h2>快速录入报价</h2><span>选择日期、城市和通用类型，填写后加入报价</span></div><span className="direct-step-hint">01 选择日期 · 02 选择类型 · 03 填写价格</span></header>
        <div className="direct-entry-scroll">
          <div className="direct-day-tabs" aria-label="选择报价日期">{quote.days.map((day, index) => <button className={day.id === activeDayId ? "selected" : ""} key={day.id} onClick={() => setSelectedDayId(day.id)}>Day {String(index + 1).padStart(2, "0")}<span>{day.date?.slice(5) || "待定"}</span></button>)}</div>
          <div className="direct-city-row"><label>当前 Day 城市<input value={activeDay?.city || quote.city} onChange={(event) => updateDayCity(event.target.value)} placeholder="例如：张家界" /></label><span>英文发票文案会自动使用该城市</span></div>

          <section className="direct-source-section generic-source-section">
            <QuickQuoteModal
              embedded
              key={activeDayId}
              dayId={activeDayId}
              dayLabel={`Day ${String(activeDayIndex + 1).padStart(2, "0")}`}
              dayCity={activeDay?.city || quote.city}
              people={quote.people}
              existingCategories={quote.items.filter((item) => item.dayId === activeDayId).map((item) => item.category)}
              onAdd={addQuickQuoteItem}
              onCityChange={updateDayCity}
            />
          </section>

          <section className="direct-source-section user-library-section">
            <div className="direct-section-heading"><div><strong>我的价格库</strong><span>只显示你主动保存的项目</span></div><span>{userProducts.length} 项</span></div>
            {userProducts.length ? <>
              <div className="direct-library-tools">
                <label className="direct-library-search"><Search size={14} /><input value={libraryQuery} onChange={(event) => setLibraryQuery(event.target.value)} placeholder="搜索名称、英文文案或城市" /></label>
                <div className="direct-library-filter-row"><span>分类</span><div>{LIBRARY_GROUPS.map((group) => <button className={libraryCategory === group.id ? "selected" : ""} key={group.id} onClick={() => setLibraryCategory(group.id)}>{group.label}</button>)}</div></div>
                <div className="direct-library-filter-row city-filter-row"><span>城市</span><div><button className={libraryCity === "全部城市" ? "selected" : ""} onClick={() => setLibraryCity("全部城市")}>全部城市</button>{libraryCities.map((city) => <button className={libraryCity === city ? "selected" : ""} key={city} onClick={() => setLibraryCity(city)}>{city}</button>)}</div></div>
              </div>
              {groupedLibraryProducts.length ? <div className="direct-library-groups">{groupedLibraryProducts.map((group) => <section key={group.id}><header><strong>{group.label}</strong><span>{group.items.length} 项</span></header><div className="direct-user-products">{group.items.map((product) => <article key={product.id}>
                <button className="direct-product-add" onClick={() => addLibraryProduct(product)} title={`加入 ${product.nameZh}`}>
                  <div><strong>{product.nameZh}</strong><small>{product.nameEn}</small><span>{product.city} · {product.category}</span></div>
                  <div><strong>¥{product.quotePrice.toLocaleString("zh-CN")}</strong><PackagePlus size={15} /></div>
                </button>
                <div className="direct-product-actions"><button onClick={() => setEditingProduct(product)} aria-label={`编辑${product.nameZh}`} title="编辑价格库项目"><Pencil size={13} /></button><button className="danger" onClick={() => { if (!window.confirm(`删除价格库项目“${product.nameZh}”？\n不会删除当前报价中已经加入的项目。`)) return; onDeleteLibraryProduct(product.id); notify(`已从价格库删除：${product.nameZh}`); }} aria-label={`删除${product.nameZh}`} title="删除价格库项目"><Trash2 size={13} /></button></div>
              </article>)}</div></section>)}</div> : <div className="direct-library-empty"><Search size={22} /><span>没有匹配的价格库项目</span><small>请调整搜索、分类或城市筛选</small></div>}
            </> : <div className="direct-library-empty"><Library size={22} /><span>还没有手动保存的价格</span><small>录入通用项目时勾选“同时加入我的价格库”即可保存</small></div>}
          </section>
        </div>
      </section>

      <QuoteCart
        title="当前直接报价"
        items={quote.items}
        onChange={(items) => setQuote((current) => ({ ...current, items, updatedAt: new Date().toISOString() }))}
        onAddCustom={(dayId) => { setCustomDayId(dayId ?? activeDayId); setSelectedDayId(dayId ?? activeDayId); setCustomOpen(true); }}
        groups={quote.days.map((day, index) => ({ id: day.id, label: `Day ${String(index + 1).padStart(2, "0")}`, date: day.date }))}
        dayLabels={Object.fromEntries(quote.days.map((day, index) => [day.id, `Day ${String(index + 1).padStart(2, "0")}`]))}
        onAddGroup={addDay}
        onDeleteGroup={deleteDay}
        onGroupDateChange={updateDayDate}
        onSelectGroup={setSelectedDayId}
        selectedGroupId={activeDayId}
        onSaveToLibrary={(item) => onSaveItemToLibrary(item, activeDay?.city || quote.city)}
        libraryProductIds={userProducts.map((product) => product.id)}
        onUpdateLibraryDescription={(productId, description, nameZh) => {
          const product = products.find((entry) => entry.id === productId);
          if (!product) return;
          onUpdateLibraryProduct({ ...product, nameZh, nameEn: description });
          notify(`已同步更新价格库：${product.nameZh}`);
        }}
        onClearAll={() => {
          if (!window.confirm("清空直接报价中的全部明细？日期分组会保留。")) return;
          setQuote((current) => ({ ...current, items: [], updatedAt: new Date().toISOString() }));
          notify("已清空全部直接报价明细");
        }}
        costsHidden={costsHidden}
        onToggleCosts={onToggleCosts}
      />
      {customOpen && <CustomItemModal defaultDayId={customDayId} dayOptions={quote.days.map((day, index) => ({ id: day.id, label: `Day ${String(index + 1).padStart(2, "0")}` }))} onClose={() => setCustomOpen(false)} onAdd={(item) => { setQuote((current) => ({ ...current, items: [...current.items, item] })); setCustomOpen(false); notify("自定义项目已加入"); }} />}
      {editingProduct && <PriceProductEditModal product={editingProduct} onClose={() => setEditingProduct(null)} onSave={(product) => { onUpdateLibraryProduct(product); setEditingProduct(null); notify(`价格库项目已更新：${product.nameZh}`); }} />}
      {groupManagerOpen && <Modal title="管理直接报价分组" onClose={() => setGroupManagerOpen(false)} footer={<button className="primary-button" onClick={() => setGroupManagerOpen(false)}>完成</button>}>
        <div className="direct-group-manager">
          <div className="direct-group-create">
            <label>新增分组<input value={newGroupName} maxLength={50} placeholder="例如：A员工组" onChange={(event) => setNewGroupName(event.target.value)} /></label>
            <button className="primary-button" disabled={!newGroupName.trim() || groupSaving} onClick={async () => {
              setGroupSaving(true);
              const created = await onCreateGroup(newGroupName);
              setGroupSaving(false);
              if (!created) return;
              setGroupNames((current) => ({ ...current, [created.id]: created.name }));
              setNewGroupName("");
            }}><Plus size={15} />新增</button>
          </div>
          <div className="direct-group-list">
            {groups.map((group) => {
              const value = groupNames[group.id] ?? group.name;
              return <div key={group.id}><input value={value} maxLength={50} onChange={(event) => setGroupNames((current) => ({ ...current, [group.id]: event.target.value }))} /><button disabled={!value.trim() || value.trim() === group.name || groupSaving} onClick={async () => {
                setGroupSaving(true);
                const renamed = await onRenameGroup(group.id, value);
                setGroupSaving(false);
                if (renamed) setGroupNames((current) => ({ ...current, [group.id]: renamed.name }));
              }}><Save size={14} />保存名称</button></div>;
            })}
          </div>
          <p>第一版不提供删除分组，避免已有报价失去归属。</p>
        </div>
      </Modal>}
    </main>
  );
}
