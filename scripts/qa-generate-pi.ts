import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { QuoteItem } from "../src/types";
import { generateProformaInvoices } from "../src/lib/proformaInvoice";

const outputDir = process.argv[2] || "/tmp/quick-tour-pi-qa";
const template = new Uint8Array(await readFile(new URL("../public/templates/proforma_invoice_template.docx", import.meta.url)));

const makeItem = (
  values: Partial<QuoteItem> & Pick<QuoteItem, "id" | "dayId" | "category" | "nameZh" | "nameEn" | "quotePrice">,
): QuoteItem => ({
  sourceKey: values.id,
  source: "manual",
  note: "",
  quantity: 1,
  costPrice: 0,
  unit: "固定总价",
  nameEdited: true,
  costEdited: true,
  quoteEdited: true,
  quantityEdited: true,
  ...values,
});

const items: QuoteItem[] = [
  makeItem({
    id: "driver-1",
    dayId: "day-1",
    category: "市区用车",
    nameZh: "北京5座用车",
    nameEn: "Beijing private transfer service",
    invoiceDescriptionEn: "Beijing private transfer service with 5-seat vehicle (Service hours: 8 hrs/day)",
    quotePrice: 680,
  }),
  makeItem({
    id: "guide-1",
    dayId: "day-1",
    category: "多语言导游",
    nameZh: "北京英语导游",
    nameEn: "One-day English tour guide service in Beijing",
    invoiceDescriptionEn: "One-day English tour guide service in Beijing (Service hours: 10 hrs/day)",
    quotePrice: 900,
  }),
  makeItem({
    id: "ticket-1",
    dayId: "day-1",
    category: "景点门票",
    nameZh: "故宫门票",
    nameEn: "Forbidden City admission ticket",
    invoiceDescriptionEn: "Forbidden City admission ticket",
    quantity: 3,
    quotePrice: 80,
    unit: "每人",
  }),
  makeItem({
    id: "insurance-1",
    dayId: "day-1",
    category: "保险",
    nameZh: "旅游保险",
    nameEn: "Travel insurance",
    invoiceDescriptionEn: "Travel insurance",
    quantity: 3,
    quotePrice: 10,
    unit: "每人每天",
  }),
  makeItem({
    id: "service-1",
    dayId: "day-1",
    category: "服务费",
    nameZh: "行程服务费",
    nameEn: "Tour service fee",
    quantity: 3,
    quotePrice: 30,
    unit: "每人每天",
  }),
  makeItem({
    id: "driver-2",
    dayId: "day-2",
    category: "接机",
    nameZh: "上海接机",
    nameEn: "Shanghai airport pick-up service",
    invoiceDescriptionEn: "Shanghai airport pick-up service with Mercedes-Benz Sprinter",
    quotePrice: 520,
  }),
  makeItem({
    id: "hotel-1",
    dayId: "day-1",
    category: "酒店",
    nameZh: "北京酒店",
    nameEn: "Beijing Hotel accommodation, Deluxe Room, 2 nights",
    invoiceDescriptionEn: "Beijing Hotel accommodation, Deluxe Room, 2 nights",
    baseQuotePrice: 2601,
    quotePrice: 2601,
  }),
  makeItem({
    id: "flight-1",
    dayId: "day-2",
    category: "机票",
    nameZh: "北京至上海机票",
    nameEn: "Flight ticket from Beijing to Shanghai",
    invoiceDescriptionEn: "Flight ticket from Beijing to Shanghai",
    baseQuotePrice: 1888,
    quotePrice: 1888,
  }),
  makeItem({
    id: "rail-1",
    dayId: "day-2",
    category: "高铁",
    nameZh: "上海至杭州高铁",
    nameEn: "High-speed rail ticket from Shanghai to Hangzhou",
    invoiceDescriptionEn: "High-speed rail ticket from Shanghai to Hangzhou",
    baseQuotePrice: 236,
    quotePrice: 236,
  }),
];

const invoices = await generateProformaInvoices(template, {
  customerName: "Acceptance Sample",
  days: [
    { id: "day-1", date: "2026-08-03", city: "北京" },
    { id: "day-2", date: "2026-08-04", city: "上海" },
  ],
  items,
  hotelFeeEnabled: true,
  transportationFeeEnabled: true,
  issueDate: "2026-07-24",
});

await mkdir(outputDir, { recursive: true });
for (const invoice of invoices) {
  await writeFile(`${outputDir}/${invoice.filename}`, invoice.data);
}
process.stdout.write(invoices.map((invoice) => `${invoice.filename}\t${invoice.total} RMB`).join("\n"));
