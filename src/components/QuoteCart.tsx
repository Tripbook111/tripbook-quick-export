import { useState } from "react";
import { Eye, EyeOff, FilePenLine, Library, Pencil, Plus, Trash2 } from "lucide-react";
import { categoryInvoiceGroup } from "../lib/invoiceDescription";
import { applyManualQuotePriceEdit, calculateTotals } from "../lib/logic";
import type { InvoiceGroup, PriceProduct, QuoteItem } from "../types";
import { Modal } from "./Modal";

interface QuoteCartProps {
  items: QuoteItem[];
  onChange: (items: QuoteItem[]) => void;
  onAddCustom: (dayId?: string) => void;
  dayLabels?: Record<string, string>;
  groups?: Array<{ id: string; label: string; date?: string }>;
  onAddGroup?: () => void;
  onDeleteGroup?: (id: string) => void;
  onGroupDateChange?: (id: string, date: string) => void;
  onSelectGroup?: (id: string) => void;
  selectedGroupId?: string;
  onSaveToLibrary?: (item: QuoteItem) => PriceProduct | void;
  onClearAll?: () => void;
  costsHidden: boolean;
  onToggleCosts: () => void;
  title?: string;
  libraryProductIds?: string[];
  onUpdateLibraryDescription?: (productId: string, description: string, nameZh: string) => void;
}

const nonNegative = (value: string) => Math.max(0, Math.round(Number(value) || 0));
const money = (value: number) => value.toLocaleString("zh-CN");
const INVOICE_GROUP_LABELS: Record<InvoiceGroup, string> = {
  service: "服务发票",
  hotel: "酒店发票",
  transportation: "大交通发票",
};

export function QuoteCart({
  items,
  onChange,
  onAddCustom,
  dayLabels = {},
  groups = [],
  onAddGroup,
  onDeleteGroup,
  onGroupDateChange,
  onSelectGroup,
  selectedGroupId,
  onSaveToLibrary,
  onClearAll,
  costsHidden,
  onToggleCosts,
  title = "报价明细",
  libraryProductIds = [],
  onUpdateLibraryDescription,
}: QuoteCartProps) {
  const totals = calculateTotals(items);
  const [editingDescription, setEditingDescription] = useState<QuoteItem | null>(null);
  const [nameZhDraft, setNameZhDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [updateLibrary, setUpdateLibrary] = useState(false);

  const update = (id: string, patch: Partial<QuoteItem>) => {
    onChange(items.map((item) => item.id === id ? { ...item, ...patch } : item));
  };

  const updateQuotePrice = (id: string, value: string) => {
    onChange(items.map((item) => item.id === id
      ? applyManualQuotePriceEdit(item, nonNegative(value))
      : item));
  };

  const unassigned = items.filter((item) => !item.dayId || !groups.some((group) => group.id === item.dayId));
  const sections = groups.length
    ? [
        ...groups.map((group) => ({ ...group, items: items.filter((item) => item.dayId === group.id) })),
        ...(unassigned.length ? [{ id: "", label: "未分配项目", items: unassigned }] : []),
      ]
    : [{ id: "", label: "全部项目", items }];

  const openDescriptionEditor = (item: QuoteItem) => {
    setEditingDescription(item);
    setNameZhDraft(item.nameZh);
    setDescriptionDraft(item.invoiceDescriptionEn?.trim() || item.nameEn.trim());
    setUpdateLibrary(false);
  };

  const saveCurrentItemToLibrary = (item: QuoteItem) => {
    const savedProduct = onSaveToLibrary?.(item);
    if (savedProduct) update(item.id, { productId: savedProduct.id });
  };

  const saveDescription = () => {
    if (!editingDescription || !nameZhDraft.trim() || !descriptionDraft.trim()) return;
    const nameZh = nameZhDraft.trim();
    const description = descriptionDraft.trim();
    update(editingDescription.id, {
      nameZh,
      nameEdited: true,
      nameEn: description,
      invoiceDescriptionEn: description,
      invoiceDescriptionAuto: false,
    });
    if (updateLibrary && editingDescription.productId && onUpdateLibraryDescription) {
      onUpdateLibraryDescription(editingDescription.productId, description, nameZh);
    }
    setEditingDescription(null);
  };

  const renderRow = (item: QuoteItem) => (
    <div className="quote-row" data-hidden={costsHidden} key={item.id}>
      <div className="quote-name">
        <input
          value={item.nameZh}
          aria-label="商品名称"
          onChange={(event) => update(item.id, { nameZh: event.target.value, nameEdited: true })}
        />
        <p className="quote-english-copy" title={item.invoiceDescriptionEn?.trim() || item.nameEn.trim()}>
          {item.invoiceDescriptionEn?.trim() || item.nameEn.trim() || "No English invoice description"}
        </p>
        <div className="quote-name-meta">
          <span>
            {item.dayId ? dayLabels[item.dayId] ?? "所属行程" : item.source === "auto" ? "自动匹配" : "手动添加"}
            {item.note ? ` · ${item.note}` : ""}
          </span>
          <select
            className="invoice-group-select"
            value={item.invoiceGroup ?? categoryInvoiceGroup(item.category)}
            aria-label={`${item.nameZh}发票归类`}
            title="选择导出到哪一类PI发票"
            onChange={(event) => update(item.id, { invoiceGroup: event.target.value as InvoiceGroup })}
          >
            {(Object.entries(INVOICE_GROUP_LABELS) as Array<[InvoiceGroup, string]>).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
          </select>
          {item.nameEdited && onSaveToLibrary && !item.productId && <button onClick={() => saveCurrentItemToLibrary(item)} title="把当前名称和价格保存到报价库"><Library size={11} />存入报价库</button>}
        </div>
      </div>
      <input className="number-input" type="number" min="0" value={item.quantity} aria-label={`${item.nameZh}数量`} onChange={(event) => update(item.id, { quantity: nonNegative(event.target.value), quantityEdited: true })} />
      {!costsHidden && <input className="money-input" type="number" min="0" value={item.costPrice} aria-label={`${item.nameZh}成本价`} onChange={(event) => update(item.id, { costPrice: nonNegative(event.target.value), costEdited: true })} />}
      <input className="money-input quote-price" type="number" min="0" value={item.quotePrice} aria-label={`${item.nameZh}报价价`} onChange={(event) => updateQuotePrice(item.id, event.target.value)} />
      <strong>{money(item.quotePrice * item.quantity)}</strong>
      <div className="quote-row-actions">
        <button className="icon-button" onClick={() => openDescriptionEditor(item)} aria-label={`编辑${item.nameZh}中英文文案`} title="编辑中英文文案"><Pencil size={15} /></button>
        <button className="icon-button danger" onClick={() => window.confirm(`删除“${item.nameZh}”？`) && onChange(items.filter((target) => target.id !== item.id))} aria-label={`删除${item.nameZh}`}><Trash2 size={15} /></button>
      </div>
    </div>
  );

  return (
    <>
    <section className="panel quote-panel">
      <header className="panel-header quote-header">
        <div>
          <h2>{title}</h2>
          <span>{items.length} 项服务</span>
        </div>
        <div className="quote-header-actions">
          {onAddGroup && <button className="ghost-button compact" onClick={onAddGroup}><Plus size={14} />新增一天</button>}
          {items.length > 0 && onClearAll && <button className="ghost-button compact clear-all-button" onClick={onClearAll}><Trash2 size={14} />清空全部报价</button>}
          <button className="ghost-button compact" onClick={onToggleCosts}>{costsHidden ? <Eye size={15} /> : <EyeOff size={15} />}{costsHidden ? "显示内部数据" : "隐藏成本与毛利"}</button>
        </div>
      </header>

      <div className="quote-table-head" data-hidden={costsHidden}>
        <span>项目</span>
        <span>数量</span>
        {!costsHidden && <span>成本价</span>}
        <span>报价价</span>
        <span>小计</span>
        <span />
      </div>

      <div className="quote-list grouped-quote-list">
        {groups.length === 0 && items.length === 0 ? (
          <div className="empty-state small">
            <FilePenLine size={28} />
            <strong>报价购物车还是空的</strong>
            <span>添加路线自动匹配，或手动加入服务</span>
          </div>
        ) : sections.map((section) => (
          <section className={`quote-day-group ${selectedGroupId === section.id ? "selected" : ""}`} key={section.id || "unassigned"}>
            <header>
              <div>{onSelectGroup && section.id ? <button className="group-select-button" onClick={() => onSelectGroup(section.id)}><strong>{section.label}</strong></button> : <strong>{section.label}</strong>}{onGroupDateChange && section.id ? <input type="date" value={section.date ?? ""} aria-label={`${section.label}日期`} onChange={(event) => onGroupDateChange(section.id, event.target.value)} /> : section.date && <span>{section.date}</span>}</div>
              <div><span>小计 {money(calculateTotals(section.items).quoteTotal)} RMB</span>{onDeleteGroup && section.id && groups.length > 1 && <button className="icon-button danger" onClick={() => onDeleteGroup(section.id)} aria-label={`删除${section.label}`}><Trash2 size={14} /></button>}</div>
            </header>
            {section.items.length ? section.items.map(renderRow) : <div className="quote-day-empty">当天暂无报价明细</div>}
            {section.id && <button className="add-line-button group-add-line" onClick={() => onAddCustom(section.id)}><Plus size={15} /> 在{section.label}新增明细</button>}
          </section>
        ))}
      </div>

      {!groups.length && <button className="add-line-button" onClick={() => onAddCustom()}><Plus size={16} /> 添加自定义项目</button>}

      <div className={`quote-summary ${costsHidden ? "customer-safe" : ""}`}>
        {!costsHidden && (
          <div className="summary-internal">
            <div><span>成本总额</span><strong>{money(totals.costTotal)} RMB</strong></div>
            <div><span>报价总额</span><strong className="blue">{money(totals.quoteTotal)} RMB</strong></div>
            <div><span>预计毛利</span><strong className={totals.profit >= 0 ? "green" : "red"}>{money(totals.profit)} RMB</strong></div>
            <div><span>毛利率</span><strong className={totals.margin >= 0 ? "green" : "red"}>{(totals.margin * 100).toFixed(1)}%</strong></div>
          </div>
        )}
        <div className="customer-total">
          <span>总价（供客户查看）</span>
          <strong>{money(totals.quoteTotal)} <small>RMB</small></strong>
        </div>
      </div>
    </section>
    {editingDescription && <Modal
      title={`编辑中英文文案 · ${editingDescription.nameZh}`}
      onClose={() => setEditingDescription(null)}
      footer={<><button className="ghost-button" onClick={() => setEditingDescription(null)}>取消</button><button className="primary-button" disabled={!nameZhDraft.trim() || !descriptionDraft.trim()} onClick={saveDescription}>保存文案</button></>}
    >
      <div className="description-edit-form">
        <label>中文项目名称<input autoFocus value={nameZhDraft} onChange={(event) => setNameZhDraft(event.target.value)} placeholder="用于报价表和内部成本表" /></label>
        <label>英文发票文案<textarea rows={5} value={descriptionDraft} onChange={(event) => setDescriptionDraft(event.target.value)} placeholder="English invoice description" /></label>
        {editingDescription.productId && libraryProductIds.includes(editingDescription.productId) && onUpdateLibraryDescription
          ? <label className="update-library-choice"><input type="checkbox" checked={updateLibrary} onChange={(event) => setUpdateLibrary(event.target.checked)} /><span>同时更新“我的价格库”中的中英文文案</span></label>
          : null}
        <p>数量、成本价和报价价仍直接在报价表格中修改。</p>
      </div>
    </Modal>}
    </>
  );
}
