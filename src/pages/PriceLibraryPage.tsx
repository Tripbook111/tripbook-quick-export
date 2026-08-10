import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { CircleDollarSign, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Modal } from "../components/Modal";
import { createId } from "../lib/id";
import { GUIDE_LANGUAGES, PRICING_UNITS, PRODUCT_CATEGORIES, type PriceProduct } from "../types";

interface Props { products: PriceProduct[]; setProducts: Dispatch<SetStateAction<PriceProduct[]>>; notify: (message: string) => void; }
const emptyProduct = (): PriceProduct => ({ id: createId(), city: "成都", category: "自定义项目", nameZh: "", nameEn: "", costPrice: 0, quotePrice: 0, unit: "每次", enabled: true, userAdded: true });
const num = (value: string) => Math.max(0, Math.round(Number(value) || 0));

function ProductForm({ value, onClose, onSave }: { value: PriceProduct; onClose: () => void; onSave: (value: PriceProduct) => void }) {
  const [draft, setDraft] = useState(value);
  return <Modal title={value.nameZh ? "编辑价格商品" : "新建价格商品"} onClose={onClose} wide footer={<><button className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!draft.nameZh.trim()} onClick={() => onSave(draft)}>保存商品</button></>}>
    <div className="form-grid">
      <label>城市<input value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })} /></label>
      <label>商品分类<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as PriceProduct["category"] })}>{PRODUCT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
      <label>中文名称<input value={draft.nameZh} onChange={(event) => setDraft({ ...draft, nameZh: event.target.value })} /></label>
      <label>英文名称<input value={draft.nameEn} onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })} /></label>
      <label>默认成本价<input type="number" min="0" value={draft.costPrice} onChange={(event) => setDraft({ ...draft, costPrice: num(event.target.value) })} /></label>
      <label>默认报价价<input type="number" min="0" value={draft.quotePrice} onChange={(event) => setDraft({ ...draft, quotePrice: num(event.target.value) })} /></label>
      <label>计价单位<select value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value as PriceProduct["unit"] })}>{PRICING_UNITS.map((unit) => <option key={unit}>{unit}</option>)}</select></label>
      <label>车型座位数（可空）<input type="number" min="0" value={draft.seatCount ?? ""} onChange={(event) => setDraft({ ...draft, seatCount: event.target.value ? num(event.target.value) : undefined })} /></label>
      <label>导游语言（可空）<select value={draft.guideLanguage ?? ""} onChange={(event) => setDraft({ ...draft, guideLanguage: event.target.value ? event.target.value as PriceProduct["guideLanguage"] : undefined })}><option value="">不适用</option>{GUIDE_LANGUAGES.filter((language) => language !== "无导游").map((language) => <option key={language}>{language}</option>)}</select></label>
      <label className="check-field"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />启用此商品</label>
    </div>
  </Modal>;
}

export function PriceLibraryPage({ products, setProducts, notify }: Props) {
  const [search, setSearch] = useState(""); const [city, setCity] = useState("全部城市"); const [editing, setEditing] = useState<PriceProduct | null>(null);
  const cities = useMemo(() => Array.from(new Set(products.map((product) => product.city))), [products]);
  const filtered = products.filter((product) => (city === "全部城市" || product.city === city) && `${product.nameZh}${product.nameEn}${product.category}`.toLowerCase().includes(search.toLowerCase()));
  const save = (product: PriceProduct) => { setProducts((current) => current.some((item) => item.id === product.id) ? current.map((item) => item.id === product.id ? { ...product, demo: item.demo, userAdded: item.userAdded } : item) : [...current, { ...product, userAdded: true }]); setEditing(null); notify("价格商品已保存，仅影响以后新加入的报价"); };
  return <main className="library-page">
    <section className="library-heading"><div><span className="section-kicker">PRICE LIBRARY</span><h1>价格库</h1><p>每个商品分别保存默认成本价和对外报价价；当前方案中的改价不会回写这里。</p></div><button className="primary-button" onClick={() => setEditing(emptyProduct())}><Plus size={17} /> 新建商品</button></section>
    <section className="library-toolbar"><label className="search-box"><Search size={16} /><input placeholder="搜索商品或分类…" value={search} onChange={(event) => setSearch(event.target.value)} /></label><select value={city} onChange={(event) => setCity(event.target.value)}><option>全部城市</option>{cities.map((item) => <option key={item}>{item}</option>)}</select><span>共 {filtered.length} 个商品 · 均可编辑</span></section>
    <section className="price-table-wrap"><div className="price-table-head"><span>商品</span><span>城市 / 分类</span><span>计价</span><span>成本价</span><span>报价价</span><span>状态</span><span /></div>{filtered.map((product) => <div className="price-table-row" key={product.id}>
      <div className="price-product"><span className="price-icon"><CircleDollarSign size={18} /></span><div><strong>{product.nameZh}</strong><small>{product.nameEn}</small></div></div><div><strong>{product.city}</strong><small>{product.category}{product.seatCount ? ` · ${product.seatCount}座` : ""}{product.guideLanguage ? ` · ${product.guideLanguage}` : ""}</small></div><span>{product.unit}</span><strong>¥{product.costPrice.toLocaleString("zh-CN")}</strong><strong className="blue">¥{product.quotePrice.toLocaleString("zh-CN")}</strong><button className={`status-toggle ${product.enabled ? "enabled" : ""}`} aria-label={`${product.enabled ? "停用" : "启用"}${product.nameZh}`} onClick={() => setProducts((current) => current.map((item) => item.id === product.id ? { ...item, enabled: !item.enabled } : item))}>{product.enabled ? "已启用" : "已停用"}</button><div className="row-actions"><button className="icon-button" aria-label={`编辑${product.nameZh}`} onClick={() => setEditing(product)}><Pencil size={15} /></button><button className="icon-button danger" aria-label={`删除${product.nameZh}`} onClick={() => window.confirm(`删除商品“${product.nameZh}”？`) && setProducts((current) => current.filter((item) => item.id !== product.id))}><Trash2 size={15} /></button></div>
    </div>)}</section>
    {editing && <ProductForm value={editing} onClose={() => setEditing(null)} onSave={save} />}
  </main>;
}
