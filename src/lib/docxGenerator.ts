import JSZip from "jszip";
import type {
  ParsedHotel,
  ParsedItineraryDay,
  ParsedItineraryDocument,
  ParsedTransportation,
} from "./itineraryDocument";

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const TEMPLATE_URL = `${import.meta.env.BASE_URL}templates/tripbook-itinerary-template.docx`;
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function localName(element: Element): string {
  return element.localName || element.nodeName.replace(/^.*:/, "");
}

function directChildren(element: Element, name?: string): Element[] {
  return Array.from(element.children).filter((child) => !name || localName(child) === name);
}

function textNodes(scope: Element): Element[] {
  return Array.from(scope.getElementsByTagNameNS(WORD_NS, "t"));
}

function scopeText(scope: Element): string {
  return textNodes(scope).map((node) => node.textContent ?? "").join("");
}

function preserveWhitespace(node: Element): void {
  const value = node.textContent ?? "";
  if (/^\s|\s$/.test(value)) node.setAttribute("xml:space", "preserve");
  else node.removeAttribute("xml:space");
}

function replaceAcrossTextNodes(scope: Element, search: string, replacement: string): boolean {
  if (search === replacement) return scopeText(scope).includes(search);
  let changed = false;
  while (true) {
    const nodes = textNodes(scope);
    const values = nodes.map((node) => node.textContent ?? "");
    const combined = values.join("");
    const start = combined.indexOf(search);
    if (start < 0) break;
    const end = start + search.length;
    let cursor = 0;
    let startNode = -1;
    let endNode = -1;
    let startOffset = 0;
    let endOffset = 0;
    values.forEach((value, index) => {
      const next = cursor + value.length;
      if (startNode < 0 && start >= cursor && start < next) {
        startNode = index;
        startOffset = start - cursor;
      }
      if (endNode < 0 && end > cursor && end <= next) {
        endNode = index;
        endOffset = end - cursor;
      }
      cursor = next;
    });
    if (startNode < 0 || endNode < 0) break;
    if (startNode === endNode) {
      nodes[startNode].textContent = values[startNode].slice(0, startOffset) + replacement + values[startNode].slice(endOffset);
      preserveWhitespace(nodes[startNode]);
    } else {
      nodes[startNode].textContent = values[startNode].slice(0, startOffset) + replacement;
      preserveWhitespace(nodes[startNode]);
      for (let index = startNode + 1; index < endNode; index += 1) nodes[index].textContent = "";
      nodes[endNode].textContent = values[endNode].slice(endOffset);
      preserveWhitespace(nodes[endNode]);
    }
    changed = true;
  }
  return changed;
}

function replaceDayLabel(row: Element, dayNumber: number): void {
  for (const node of textNodes(row)) {
    const value = node.textContent ?? "";
    if (/Day\s+\d+/i.test(value)) {
      node.textContent = value.replace(/Day\s+\d+/i, `Day ${String(dayNumber).padStart(2, "0")}`);
      return;
    }
  }
}

function formatLongDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${day}, ${year}`;
}

function formatShortDate(iso: string): string {
  const [, month, day] = iso.split("-").map(Number);
  return `${String(month).padStart(2, "0")}.${String(day).padStart(2, "0")}`;
}

function bodyChildren(body: Element): Element[] {
  return directChildren(body);
}

function findBodyElement(body: Element, text: string): Element {
  const element = bodyChildren(body).find((child) => scopeText(child).includes(text));
  if (!element) throw new Error(`母版中缺少“${text}”区块`);
  return element;
}

function findFollowingPageBreak(body: Element, start: Element): Element {
  const children = bodyChildren(body);
  const startIndex = children.indexOf(start);
  const pageBreak = children.slice(startIndex + 1).find((child) =>
    Array.from(child.getElementsByTagNameNS(WORD_NS, "br")).some((br) => br.getAttributeNS(WORD_NS, "type") === "page"),
  );
  if (!pageBreak) throw new Error("母版区块后缺少分页符");
  return pageBreak;
}

function removeInclusiveRange(body: Element, start: Element, end: Element): void {
  const children = bodyChildren(body);
  const startIndex = children.indexOf(start);
  const endIndex = children.indexOf(end);
  if (startIndex < 0 || endIndex < startIndex) throw new Error("母版区块边界无效");
  children.slice(startIndex, endIndex + 1).forEach((child) => body.removeChild(child));
}

function removeParagraphStarting(body: Element, prefix: string): void {
  bodyChildren(body)
    .filter((child) => localName(child) === "p" && scopeText(child).trim().startsWith(prefix))
    .forEach((child) => body.removeChild(child));
}

function findTableByHeader(body: Element, headerPrefix: string): Element {
  const table = bodyChildren(body).find((child) => localName(child) === "tbl" && scopeText(child).startsWith(headerPrefix));
  if (!table) throw new Error(`母版中缺少表格“${headerPrefix}”`);
  return table;
}

function tableRows(table: Element): Element[] {
  return directChildren(table, "tr");
}

function replaceTableBody<Row>(
  table: Element,
  records: Row[],
  fillRow: (row: Element, record: Row) => void,
): void {
  const rows = tableRows(table);
  if (rows.length < 2) throw new Error("母版表格缺少数据行样式");
  const templates = rows.slice(1, Math.min(rows.length, 3)).map((row) => row.cloneNode(true) as Element);
  rows.slice(1).forEach((row) => table.removeChild(row));
  records.forEach((record, index) => {
    const row = templates[index % templates.length].cloneNode(true) as Element;
    fillRow(row, record);
    table.appendChild(row);
  });
}

function tableCells(row: Element): Element[] {
  return directChildren(row, "tc");
}

function replaceCell(cell: Element, token: string, value: string): void {
  if (!replaceAcrossTextNodes(cell, token, value)) throw new Error(`母版单元格缺少占位符 ${token}`);
}

function cityForHotel(hotel: ParsedHotel, days: ParsedItineraryDay[]): string {
  return days.find((day) => day.date === hotel.checkIn)?.city
    ?? days.find((day) => day.date >= hotel.checkIn && day.date < hotel.checkOut)?.city
    ?? "";
}

function hotelForDay(date: string, hotels: ParsedHotel[]): string {
  const active = hotels
    .filter((hotel) => date >= hotel.checkIn && date < hotel.checkOut)
    .sort((a, b) => b.checkIn.localeCompare(a.checkIn))[0];
  if (!active) return "";
  return `${active.name}\n${date === active.checkIn ? "Check-in" : "Night"}`;
}

function transportationForDay(date: string, records: ParsedTransportation[]): string {
  return records
    .filter((record) => record.date === date)
    .map((record) => `${record.serviceNumber} ${record.departure}-${record.arrival}\n${record.from} - ${record.to}`)
    .join("\n");
}

function fillTransportationRow(row: Element, record: ParsedTransportation): void {
  const cells = tableCells(row);
  replaceCell(cells[0], "{{DATE}}", formatShortDate(record.date));
  replaceCell(cells[1], "{{FROM → TO}}", `${record.from} → ${record.to}`);
  replaceCell(cells[2], "{{FLIGHT / TRAIN}}", record.serviceNumber);
  replaceCell(cells[3], "{{DEPART - ARRIVE}}", `${record.departure} - ${record.arrival}`);
  replaceCell(cells[4], "{{CLASS}}", record.travelClass);
  replaceCell(cells[5], "{{BOOKED / PENDING}}", "Pending Confirmation");
}

function fillHotelRow(row: Element, hotel: ParsedHotel, days: ParsedItineraryDay[]): void {
  const cells = tableCells(row);
  replaceCell(cells[0], "{{CITY}}", cityForHotel(hotel, days));
  replaceCell(cells[1], "{{ENGLISH NAME / CHINESE NAME}}", hotel.name);
  replaceCell(cells[2], "{{DATE}}", formatShortDate(hotel.checkIn));
  replaceCell(cells[3], "{{DATE}}", formatShortDate(hotel.checkOut));
  replaceCell(cells[4], "{{N}}", String(hotel.nights));
  replaceCell(cells[5], "{{ROOMS / BED TYPE}}", hotel.room);
  replaceCell(cells[6], "{{NO.}}", hotel.breakfast);
  replaceCell(cells[7], "{{BOOKED / TO BOOK}}", "To Book");
}

function fillDailyRow(
  row: Element,
  day: ParsedItineraryDay,
  hotels: ParsedHotel[],
  transportation: ParsedTransportation[],
): void {
  const cells = tableCells(row);
  replaceDayLabel(cells[0], day.dayNumber);
  replaceCell(cells[0], "{{DATE}}", formatLongDate(day.date));
  replaceCell(cells[1], "{{CITY / ROUTE}}", day.city);
  replaceCell(cells[2], "{{MORNING}}", day.morning);
  replaceCell(cells[2], "{{AFTERNOON}}", day.afternoon);
  replaceCell(cells[2], "{{EVENING}}", day.evening);
  replaceCell(cells[3], "{{SERVICE}}", [day.driver, ...day.extraServices].filter(Boolean).join("\n"));
  replaceCell(cells[3], "{{YES / NO}}", day.guide);
  replaceCell(cells[3], "{{INCL. / SELF}}", day.tickets);
  replaceCell(cells[4], "{{HOTEL / CRUISE}}", hotelForDay(day.date, hotels));
  replaceCell(cells[4], "{{CHECK-IN / NIGHT}}", "");
  replaceCell(cells[5], "{{FLIGHT / TRAIN / CRUISE}}", transportationForDay(day.date, transportation));
  replaceCell(cells[5], "{{PICK-UP / DROP-OFF}}", "");
}

function fillClientInformation(body: Element, data: ParsedItineraryDocument): void {
  const startDate = data.days[0].date;
  const endDate = data.days[data.days.length - 1].date;
  const total = data.adults + data.children;
  const destinations = Array.from(new Set(data.days.map((day) => day.city))).join(" - ");
  const replacements: Array<[string, string]> = [
    ["[Client / Family Name]", data.clientName],
    ["[Client Name]", data.clientName],
    ["[Total]", String(total)],
    ["[Adults]", String(data.adults)],
    ["[Children]", String(data.children)],
    ["[Start Date]", formatLongDate(startDate)],
    ["[End Date]", formatLongDate(endDate)],
    ["[Number of Days]", String(data.days.length)],
    ["[City 1] - [City 2] - [City 3]", destinations],
    ["July 25 - July 27,2026", `${formatLongDate(startDate).replace(`, ${startDate.slice(0, 4)}`, "")} - ${formatLongDate(endDate)}`],
    ["3 Days", `${data.days.length} Days`],
    ["The Haigz Family China Journey 2026", `${data.clientName} China Journey ${startDate.slice(0, 4)}`],
  ];
  for (const [search, replacement] of replacements) replaceAcrossTextNodes(body, search, replacement);
}

function removeDetailedHotelBlock(body: Element): void {
  const heading = findBodyElement(body, "Detailed Hotel Information");
  const children = bodyChildren(body);
  const index = children.indexOf(heading);
  const table = children.slice(index + 1).find((child) => localName(child) === "tbl");
  if (!table) throw new Error("母版中缺少酒店详情表");
  body.removeChild(heading);
  body.removeChild(table);
}

function sanitizeFilename(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 70) || "TripBook_Client";
}

export async function generateItineraryDocx(data: ParsedItineraryDocument): Promise<{ blob: Blob; filename: string }> {
  const response = await fetch(TEMPLATE_URL);
  if (!response.ok) throw new Error("无法读取内置 Word 母版");
  const zip = await JSZip.loadAsync(await response.arrayBuffer());
  const documentPart = zip.file("word/document.xml");
  if (!documentPart) throw new Error("Word 母版缺少 document.xml");

  const xml = await documentPart.async("string");
  const documentXml = new DOMParser().parseFromString(xml, "application/xml");
  if (documentXml.getElementsByTagName("parsererror").length) throw new Error("Word 母版 XML 无法解析");
  const body = documentXml.getElementsByTagNameNS(WORD_NS, "body")[0];
  if (!body) throw new Error("Word 母版缺少正文");

  fillClientInformation(body, data);
  removeDetailedHotelBlock(body);
  removeParagraphStarting(body, "Keep only confirmed");
  removeParagraphStarting(body, "Use one row per hotel");
  removeParagraphStarting(body, "Use one row per travel day");
  removeParagraphStarting(body, "Template note:");

  const transportationHeading = findBodyElement(body, "Transportation Overview");
  if (data.transportation.length === 0) {
    removeInclusiveRange(body, transportationHeading, findFollowingPageBreak(body, transportationHeading));
  } else {
    const table = findTableByHeader(body, "DateRouteService No.");
    replaceTableBody(table, data.transportation, fillTransportationRow);
  }

  const accommodationHeading = findBodyElement(body, "Accommodation Overview");
  if (data.hotels.length === 0) {
    removeInclusiveRange(body, accommodationHeading, findFollowingPageBreak(body, accommodationHeading));
  } else {
    const table = findTableByHeader(body, "CityHotel / CruiseCheck-in");
    replaceTableBody(table, data.hotels, (row, hotel) => fillHotelRow(row, hotel, data.days));
  }

  const dailyTable = findTableByHeader(body, "Day / DateCity / Route");
  replaceTableBody(dailyTable, data.days, (row, day) => fillDailyRow(row, day, data.hotels, data.transportation));

  zip.file("word/document.xml", new XMLSerializer().serializeToString(documentXml));
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    compression: "DEFLATE",
  });
  const start = data.days[0].date;
  const end = data.days[data.days.length - 1].date;
  return {
    blob,
    filename: `${sanitizeFilename(data.clientName)}_China_Itinerary_${start}_to_${end}.docx`,
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
