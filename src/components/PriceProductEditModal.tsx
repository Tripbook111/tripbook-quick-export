import { useState } from "react";
import { PRODUCT_CATEGORIES, PRICING_UNITS, type PriceProduct, type ProductCategory, type PricingUnit } from "../types";
import { Modal } from "./Modal";

interface Props {
  product: PriceProduct;
  onClose: () => void;
  onSave: (product: PriceProduct) => void;
}

const nonNegative = (value: number) => Math.max(0, Math.round(Number(value) || 0));

export function PriceProductEditModal({ product, onClose, onSave }: Props) {
  const [draft, setDraft] = useState(product);
  const submit = () => {
    if (!draft.nameZh.trim() || !draft.nameEn.trim()) return;
    onSave({
      ...draft,
      city: draft.city.trim() || "通用",
      nameZh: draft.nameZh.trim(),
      nameEn: draft.nameEn.trim(),
      costPrice: nonNegative(draft.costPrice),
      quotePrice: nonNegative(draft.quotePrice),
    });
  };

  return (
    <Modal
      title={`编辑价格库项目 · ${product.nameZh}`}
      onClose={onClose}
      footer={<><button className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={!draft.nameZh.trim() || !draft.nameEn.trim()} onClick={submit}>保存修改</button></>}
    >
      <div className="form-grid">
        <label>城市<input value={draft.city} onChange={(event) => setDraft({ ...draft, city: event.target.value })} /></label>
        <label>分类<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as ProductCategory })}>{PRODUCT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <label>中文名称<input value={draft.nameZh} onChange={(event) => setDraft({ ...draft, nameZh: event.target.value })} /></label>
        <label>单位<select value={draft.unit} onChange={(event) => setDraft({ ...draft, unit: event.target.value as PricingUnit })}>{PRICING_UNITS.map((unit) => <option key={unit}>{unit}</option>)}</select></label>
        <label className="full-span">英文发票文案<textarea rows={4} value={draft.nameEn} onChange={(event) => setDraft({ ...draft, nameEn: event.target.value })} /></label>
        <label>成本价<input type="number" min="0" value={draft.costPrice} onChange={(event) => setDraft({ ...draft, costPrice: Number(event.target.value) })} /></label>
        <label>报价价<input type="number" min="0" value={draft.quotePrice} onChange={(event) => setDraft({ ...draft, quotePrice: Number(event.target.value) })} /></label>
        <p className="full-span modal-hint">修改只影响以后从价格库加入的项目，不会改变当前报价中已有的明细。</p>
      </div>
    </Modal>
  );
}
