import { useEffect, useMemo, useState } from "react";
import { BadgeDollarSign, BedDouble, CarFront, Check, Library, PackagePlus, Plane, RotateCcw, ShieldCheck, Ticket, TrainFront, UserRound } from "lucide-react";
import {
  isDailyFeePreset,
  isTravelPreset,
  isVehiclePreset,
  QUICK_QUOTE_PRESETS,
  type QuickQuoteIcon,
  type QuickQuoteKind,
} from "../data/quickQuotePresets";
import {
  applyTravelServiceFee,
  buildGuideInvoiceDescription,
  buildVehicleInvoiceDescription,
  categoryInvoiceGroup,
  cityEnglish,
} from "../lib/invoiceDescription";
import { createId } from "../lib/id";
import type { GuideLanguage, ProductCategory, QuoteItem, VehicleServiceType } from "../types";
import { Modal } from "./Modal";

interface Props {
  dayId: string;
  dayLabel: string;
  dayCity?: string;
  guideLanguage?: GuideLanguage;
  initialKind?: QuickQuoteKind;
  people: number;
  existingCategories?: ProductCategory[];
  onClose?: () => void;
  onAdd: (item: QuoteItem, saveToLibrary: boolean) => void;
  onCityChange?: (city: string) => void;
  embedded?: boolean;
}

const ICONS: Record<QuickQuoteIcon, typeof CarFront> = {
  car: CarFront,
  guide: UserRound,
  ticket: Ticket,
  insurance: ShieldCheck,
  "service-fee": BadgeDollarSign,
  hotel: BedDouble,
  flight: Plane,
  rail: TrainFront,
};

const nonNegative = (value: number) => Math.max(0, Math.round(Number(value) || 0));

const vehicleCategory = (serviceType: VehicleServiceType): ProductCategory => ({
  "private-transfer": "市区用车",
  "airport-pickup": "接机",
  "airport-dropoff": "送机",
  "station-pickup": "接站",
  "station-dropoff": "送站",
})[serviceType] as ProductCategory;

export function QuickQuoteModal({
  dayId,
  dayLabel,
  dayCity = "",
  guideLanguage = "English",
  initialKind = "car-5",
  people,
  existingCategories = [],
  onClose,
  onAdd,
  onCityChange,
  embedded = false,
}: Props) {
  const initial = QUICK_QUOTE_PRESETS.find((preset) => preset.id === initialKind) ?? QUICK_QUOTE_PRESETS[0];
  const [selectedKind, setSelectedKind] = useState<QuickQuoteKind>(initial.id);
  const [nameZh, setNameZh] = useState(initial.nameZh);
  const [nameEn, setNameEn] = useState(initial.nameEn);
  const [descriptionAuto, setDescriptionAuto] = useState(true);
  const [city, setCity] = useState(dayCity);
  const [seats, setSeats] = useState(initial.seats ?? "5");
  const [customVehicle, setCustomVehicle] = useState("");
  const [serviceType, setServiceType] = useState<VehicleServiceType>("private-transfer");
  const [serviceHours, setServiceHours] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [costPrice, setCostPrice] = useState(initial.defaultCost);
  const [baseQuotePrice, setBaseQuotePrice] = useState(initial.defaultQuote);
  const [travelFeeApplied, setTravelFeeApplied] = useState(true);
  const [saveToLibrary, setSaveToLibrary] = useState(false);
  const selectedPreset = QUICK_QUOTE_PRESETS.find((preset) => preset.id === selectedKind) ?? initial;
  const vehiclePreset = isVehiclePreset(selectedPreset);
  const travelPreset = isTravelPreset(selectedPreset);
  const willUpdate = isDailyFeePreset(selectedPreset) && existingCategories.includes(selectedPreset.category);
  const finalQuotePrice = travelPreset ? applyTravelServiceFee(baseQuotePrice, travelFeeApplied) : nonNegative(baseQuotePrice);

  const generatedDescription = useMemo(() => {
    if (vehiclePreset) return buildVehicleInvoiceDescription({ city, seats, customVehicle, serviceType, serviceHours });
    if (selectedKind === "guide") return buildGuideInvoiceDescription(city, guideLanguage, serviceHours);
    if (selectedKind === "hotel") return `Hotel accommodation in ${cityEnglish(city) || "China"}`;
    if (selectedKind === "flight") return "Flight ticket";
    if (selectedKind === "rail") return "High-speed rail ticket";
    return selectedPreset.nameEn;
  }, [city, customVehicle, guideLanguage, seats, selectedKind, selectedPreset.nameEn, serviceHours, serviceType, vehiclePreset]);

  useEffect(() => {
    if (descriptionAuto) setNameEn(generatedDescription);
  }, [descriptionAuto, generatedDescription]);

  useEffect(() => {
    setCity(dayCity);
  }, [dayCity]);

  const selectPreset = (kind: QuickQuoteKind) => {
    const preset = QUICK_QUOTE_PRESETS.find((item) => item.id === kind) ?? initial;
    setSelectedKind(kind);
    setNameZh(preset.nameZh);
    setSeats(preset.seats ?? "");
    setCustomVehicle("");
    setServiceType("private-transfer");
    setServiceHours("");
    setQuantity(isDailyFeePreset(preset) || preset.category === "景点门票" ? people : 1);
    setCostPrice(preset.defaultCost);
    setBaseQuotePrice(preset.defaultQuote);
    setTravelFeeApplied(true);
    setDescriptionAuto(true);
  };

  const restoreDescription = () => {
    setDescriptionAuto(true);
    setNameEn(generatedDescription);
  };

  const submit = () => {
    if (!nameZh.trim()) return;
    const category = vehiclePreset ? vehicleCategory(serviceType) : selectedPreset.category;
    onAdd({
      id: createId(),
      sourceKey: `manual:${dayId}:${createId()}`,
      dayId,
      source: "manual",
      category,
      nameZh: nameZh.trim(),
      nameEn: nameEn.trim() || nameZh.trim(),
      invoiceDescriptionEn: nameEn.trim() || nameZh.trim(),
      invoiceDescriptionAuto: descriptionAuto,
      invoiceGroup: categoryInvoiceGroup(category),
      cityEn: cityEnglish(city),
      vehicleSeats: vehiclePreset ? seats : undefined,
      customVehicle: vehiclePreset ? customVehicle.trim() : undefined,
      vehicleServiceType: vehiclePreset ? serviceType : undefined,
      serviceHours: vehiclePreset || selectedKind === "guide" ? serviceHours.trim() : undefined,
      note: travelPreset && travelFeeApplied ? "报价已包含5%服务费" : "",
      quantity: nonNegative(quantity),
      costPrice: nonNegative(costPrice),
      quotePrice: finalQuotePrice,
      baseQuotePrice: travelPreset ? nonNegative(baseQuotePrice) : undefined,
      travelFeeApplied: travelPreset ? travelFeeApplied : undefined,
      unit: selectedPreset.unit,
      nameEdited: true,
      costEdited: true,
      quoteEdited: true,
      quantityEdited: true,
    }, saveToLibrary);
  };

  const content = (
    <div className="quick-quote-modal">
        <div className="quick-quote-modal-intro"><div><strong>通用报价</strong><span>城市、车型和服务类型会自动生成英文发票文案</span></div><span>{dayLabel}</span></div>
        <div className="quick-type-grid">
          {QUICK_QUOTE_PRESETS.map((preset) => {
            const Icon = ICONS[preset.icon];
            return <button className={selectedKind === preset.id ? "selected" : ""} key={preset.id} onClick={() => selectPreset(preset.id)}><span className="quick-type-icon"><Icon size={17} /></span><span className="quick-type-copy"><strong>{preset.label}</strong><small>{preset.hint}</small></span>{selectedKind === preset.id && <Check className="quick-type-check" size={13} />}</button>;
          })}
        </div>

        {(vehiclePreset || selectedKind === "guide") && <div className="invoice-template-fields">
          <label>城市<input value={city} onChange={(event) => {
            setCity(event.target.value);
            onCityChange?.(event.target.value);
          }} placeholder="例如：张家界" /></label>
          {vehiclePreset && <label>服务类型<select value={serviceType} onChange={(event) => setServiceType(event.target.value as VehicleServiceType)}><option value="private-transfer">全天/郊区用车</option><option value="airport-pickup">接机</option><option value="airport-dropoff">送机</option><option value="station-pickup">接站</option><option value="station-dropoff">送站</option></select></label>}
          {selectedKind === "car-custom" && <><label>自定义座位数<input value={seats} onChange={(event) => setSeats(event.target.value.replace(/\D/g, ""))} placeholder="例如：18" /></label><label>或完整车型名称<input value={customVehicle} onChange={(event) => setCustomVehicle(event.target.value)} placeholder="例如：Mercedes-Benz Sprinter" /></label></>}
          {(serviceType === "private-transfer" || selectedKind === "guide") && <label className="full-span">自定义服务时长 <small>留空使用8小时</small><input value={serviceHours} onChange={(event) => setServiceHours(event.target.value)} placeholder="8 hrs/day 或 Service hours: 10 hrs/day" /></label>}
        </div>}

        <div className="direct-quick-form quick-quote-modal-form">
          <div className="direct-name-fields">
            <label><span className="field-label-row">报价名称<small>内部报价名称</small></span><input value={nameZh} onChange={(event) => setNameZh(event.target.value)} placeholder={selectedKind === "ticket" ? "例如：故宫门票" : "填写报价名称"} /></label>
            <label className="invoice-description-field"><span className="field-label-row">英文发票描述<small>用于 Word PI</small></span><textarea rows={2} value={nameEn} onChange={(event) => { setNameEn(event.target.value); setDescriptionAuto(false); }} placeholder="English invoice description" /><button type="button" className="inline-restore-button" onClick={restoreDescription}><RotateCcw size={12} />恢复自动文案</button></label>
          </div>
          <div className="direct-price-fields">
            <label>数量<input type="number" min="0" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></label>
            <label>成本价 <small>RMB</small><input type="number" min="0" value={costPrice} onChange={(event) => setCostPrice(Number(event.target.value))} /></label>
            <label className="quote-price-field">{travelPreset ? "基础报价" : "报价价"} <small>RMB</small><input type="number" min="0" value={baseQuotePrice} onChange={(event) => setBaseQuotePrice(Number(event.target.value))} /></label>
          </div>
          {travelPreset && <div className="travel-fee-row"><label><input type="checkbox" checked={travelFeeApplied} onChange={(event) => setTravelFeeApplied(event.target.checked)} /><span>自动加入5%服务费（向上取整，不在发票中单独展示）</span></label><strong>最终报价：{finalQuotePrice.toLocaleString("zh-CN")} RMB</strong></div>}
        </div>
    </div>
  );

  const saveChoice = <label className="quick-quote-save-choice"><input type="checkbox" checked={saveToLibrary} onChange={(event) => setSaveToLibrary(event.target.checked)} /><span><Library size={14} />同时加入“我的价格库”</span></label>;
  const submitButton = <button className="primary-button" disabled={!nameZh.trim()} onClick={submit}><PackagePlus size={15} />{willUpdate ? "更新" : "加入"} {dayLabel}</button>;

  if (embedded) {
    return <div className="embedded-quick-quote">{content}<div className="embedded-quick-quote-actions">{saveChoice}{submitButton}</div></div>;
  }

  const close = onClose ?? (() => undefined);
  return <Modal wide title={`新增 ${dayLabel} 报价明细`} onClose={close} footer={<>{saveChoice}<button className="ghost-button" onClick={close}>取消</button>{submitButton}</>}>{content}</Modal>;
}
