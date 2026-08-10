import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { ProductCategory, QuoteItem } from "../src/types";
import { generateInternalCostSheet } from "../src/lib/internalCostSheet";
import { prepareInvoiceItems } from "../src/lib/proformaInvoice";

const root = fileURLToPath(new URL("../", import.meta.url));
const template = new Uint8Array(await readFile(`${root}public/templates/internal_cost_sheet_template.docx`));
const days = Array.from({ length: 8 }, (_, index) => ({
  id: `d${index + 1}`,
  date: `2026-08-${String(index + 10).padStart(2, "0")}`,
  city: index < 3 ? "成都" : index < 5 ? "重庆" : "上海",
}));
const categories: ProductCategory[] = ["市区用车", "多语言导游", "景点门票", "保险", "服务费", "酒店", "高铁", "机票"];
const names = [
  "7座商务用车",
  "英语导游服务",
  "故宫博物院门票",
  "旅游保险",
  "行程服务费",
  "成都东方广场假日酒店",
  "成都东至重庆北高铁二等座",
  "重庆至上海国内航班",
];

const items: QuoteItem[] = Array.from({ length: 24 }, (_, index) => {
  const categoryIndex = index % categories.length;
  const costPrice = 80 + index * 37;
  const quotePrice = costPrice + 45 + (index % 4) * 25;
  return {
    id: `item-${index + 1}`,
    sourceKey: `item-${index + 1}`,
    dayId: days[index % days.length].id,
    source: "manual",
    category: categories[categoryIndex],
    nameZh: `${names[categoryIndex]}${index >= names.length ? ` ${Math.floor(index / names.length) + 1}` : ""}`,
    nameEn: `Acceptance item ${index + 1}`,
    note: "",
    quantity: categoryIndex === 2 || categoryIndex === 3 || categoryIndex === 4 ? 5 : 1,
    costPrice,
    quotePrice,
    baseQuotePrice: categoryIndex >= 5 ? quotePrice : undefined,
    unit: "固定总价",
    invoiceGroup: categoryIndex === 5 ? "hotel" : categoryIndex >= 6 ? "transportation" : "service",
  };
});

const generated = await generateInternalCostSheet(template, {
  customerName: "Acceptance Sample",
  days,
  items: prepareInvoiceItems(items, true, true),
  issueDate: "2026-07-29",
});

const output = `${root}验收样稿/Acceptance Sample_Internal Cost Sheet.docx`;
await writeFile(output, generated.data);
console.log(output);
