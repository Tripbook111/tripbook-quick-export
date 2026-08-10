export interface ItineraryDocumentDraft {
  year: number;
  clientName: string;
  adults: number;
  children: number;
  itineraryText: string;
  transportationText: string;
  hotelText: string;
}

export interface ParsedItineraryDay {
  dayNumber: number;
  date: string;
  city: string;
  morning: string;
  afternoon: string;
  evening: string;
  driver: string;
  guide: string;
  tickets: string;
  extraServices: string[];
}

export interface ParsedTransportation {
  date: string;
  from: string;
  to: string;
  serviceNumber: string;
  departure: string;
  arrival: string;
  travelClass: string;
}

export interface ParsedHotel {
  name: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  room: string;
  breakfast: string;
}

export interface ParsedItineraryDocument {
  clientName: string;
  adults: number;
  children: number;
  days: ParsedItineraryDay[];
  transportation: ParsedTransportation[];
  hotels: ParsedHotel[];
}

export interface ParseIssue {
  section: "客户资料" | "每日行程" | "交通" | "酒店";
  line?: number;
  message: string;
  source?: string;
}

export class ItineraryDocumentParseError extends Error {
  readonly issues: ParseIssue[];

  constructor(issues: ParseIssue[]) {
    super(issues.map((issue) => `${issue.section}${issue.line ? `第 ${issue.line} 行` : ""}：${issue.message}`).join("\n"));
    this.name = "ItineraryDocumentParseError";
    this.issues = issues;
  }
}

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function cleanLine(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
}

function normalizedLines(value: string): Array<{ number: number; value: string }> {
  return value.split(/\r?\n/).map((line, index) => ({ number: index + 1, value: cleanLine(line) }));
}

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseMonthDay(value: string): { month: number; day: number } | null {
  const cleaned = value.trim().replace(/,$/, "");
  const numeric = cleaned.match(/^(\d{1,2})[./-](\d{1,2})$/);
  if (numeric) return { month: Number(numeric[1]), day: Number(numeric[2]) };

  const words = cleaned.match(/^([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (!words) return null;
  const month = MONTHS[words[1].toLowerCase()];
  return month ? { month, day: Number(words[2]) } : null;
}

function resolveOrderedDate(
  value: string,
  baseYear: number,
  previous: string | undefined,
): string | null {
  const monthDay = parseMonthDay(value);
  if (!monthDay) return null;
  let year = previous ? Number(previous.slice(0, 4)) : baseYear;
  let result = isoDate(year, monthDay.month, monthDay.day);
  if (!result) return null;
  if (previous && result < previous) {
    const previousMonth = Number(previous.slice(5, 7));
    if (previousMonth >= 10 && monthDay.month <= 3) {
      year += 1;
      result = isoDate(year, monthDay.month, monthDay.day);
    }
  }
  return result;
}

function parseItinerary(text: string, year: number, issues: ParseIssue[]): ParsedItineraryDay[] {
  const lines = normalizedLines(text);
  const blocks: Array<{ line: number; number: number; dateText: string; city: string; fields: Record<string, string> }> = [];
  let current: (typeof blocks)[number] | undefined;

  for (const line of lines) {
    if (!line.value) continue;
    const header = line.value.match(/^Day\s*0*(\d+)\s*[|｜]\s*(.+?)\s*[|｜]\s*(.+)$/i);
    if (header) {
      current = { line: line.number, number: Number(header[1]), dateText: header[2].trim(), city: header[3].trim(), fields: {} };
      blocks.push(current);
      continue;
    }
    if (!current) {
      issues.push({ section: "每日行程", line: line.number, message: "内容必须放在 Day 标题之后", source: line.value });
      continue;
    }
    const field = line.value.match(/^([A-Za-z ]+?)\s*[:|｜]\s*(.*)$/);
    if (!field) {
      issues.push({ section: "每日行程", line: line.number, message: "无法识别字段，请使用 Driver:、Guide:、Morning | 等标签", source: line.value });
      continue;
    }
    const label = field[1].trim().toLowerCase();
    const aliases: Record<string, string> = {
      am: "morning",
      morning: "morning",
      pm: "afternoon",
      afternoon: "afternoon",
      eve: "evening",
      evening: "evening",
      driver: "driver",
      guide: "guide",
      ticket: "tickets",
      tickets: "tickets",
    };
    const key = aliases[label];
    if (!key) {
      const extraServices = current.fields.extraServices ? current.fields.extraServices.split("\n") : [];
      extraServices.push(`${field[1].trim()}: ${field[2].trim()}`);
      current.fields.extraServices = extraServices.join("\n");
      continue;
    }
    if (current.fields[key] !== undefined) {
      issues.push({ section: "每日行程", line: line.number, message: `字段“${field[1].trim()}”重复`, source: line.value });
      continue;
    }
    current.fields[key] = field[2].trim();
  }

  if (blocks.length === 0) {
    issues.push({ section: "每日行程", message: "至少需要一个 Day 行程" });
    return [];
  }

  const seenNumbers = new Set<number>();
  let previousDate: string | undefined;
  return blocks.flatMap((block) => {
    if (seenNumbers.has(block.number)) {
      issues.push({ section: "每日行程", line: block.line, message: `Day ${block.number} 重复` });
      return [];
    }
    seenNumbers.add(block.number);
    const date = resolveOrderedDate(block.dateText, year, previousDate);
    if (!date) {
      issues.push({ section: "每日行程", line: block.line, message: `日期“${block.dateText}”无效` });
      return [];
    }
    if (previousDate && date < previousDate) {
      issues.push({ section: "每日行程", line: block.line, message: "日期早于前一个 Day" });
      return [];
    }
    previousDate = date;
    return [{
      dayNumber: block.number,
      date,
      city: block.city,
      morning: block.fields.morning ?? "",
      afternoon: block.fields.afternoon ?? "",
      evening: block.fields.evening ?? "",
      driver: block.fields.driver ?? "",
      guide: block.fields.guide ?? "",
      tickets: block.fields.tickets ?? "",
      extraServices: block.fields.extraServices ? block.fields.extraServices.split("\n") : [],
    }];
  });
}

function parseTransportation(text: string, year: number, issues: ParseIssue[]): ParsedTransportation[] {
  const records: ParsedTransportation[] = [];
  let previousDate: string | undefined;
  for (const line of normalizedLines(text)) {
    if (!line.value) continue;
    const match = line.value.match(/^(\S+)\s+(.+?)\s+([A-Z]{1,3}\d{2,6})\s+(\d{1,2}:\d{2})\s*[-–—]\s*(\d{1,2}:\d{2})\s+(.+)$/i);
    if (!match) {
      issues.push({ section: "交通", line: line.number, message: "应为“日期 出发地-目的地 班次 出发时间-到达时间 舱位/席别”", source: line.value });
      continue;
    }
    const route = match[2].split(/\s*[-–—]\s*/);
    if (route.length !== 2 || !route[0] || !route[1]) {
      issues.push({ section: "交通", line: line.number, message: "路线必须只包含一个连接出发地和目的地的短横线", source: line.value });
      continue;
    }
    const date = resolveOrderedDate(match[1], year, previousDate);
    if (!date) {
      issues.push({ section: "交通", line: line.number, message: `日期“${match[1]}”无效`, source: line.value });
      continue;
    }
    if (previousDate && date < previousDate) {
      issues.push({ section: "交通", line: line.number, message: "日期早于上一条交通记录", source: line.value });
      continue;
    }
    previousDate = date;
    records.push({
      date,
      from: route[0].trim(),
      to: route[1].trim(),
      serviceNumber: match[3].toUpperCase(),
      departure: match[4],
      arrival: match[5],
      travelClass: match[6].trim(),
    });
  }
  return records;
}

function parseHotel(text: string, year: number, issues: ParseIssue[]): ParsedHotel[] {
  const records: ParsedHotel[] = [];
  let previousCheckIn: string | undefined;
  for (const line of normalizedLines(text)) {
    if (!line.value) continue;
    const match = line.value.match(/^(.+?)\s+(\S+)\s*[-–—]\s*(\S+)\s+(\d+)\s+nights?\s+(.+)$/i);
    if (!match) {
      issues.push({ section: "酒店", line: line.number, message: "应为“酒店名称 入住日期-退房日期 晚数 房型 [早餐]”", source: line.value });
      continue;
    }
    const checkIn = resolveOrderedDate(match[2], year, previousCheckIn);
    if (!checkIn) {
      issues.push({ section: "酒店", line: line.number, message: `入住日期“${match[2]}”无效`, source: line.value });
      continue;
    }
    const checkInYear = Number(checkIn.slice(0, 4));
    const checkOutMonthDay = parseMonthDay(match[3]);
    if (!checkOutMonthDay) {
      issues.push({ section: "酒店", line: line.number, message: `退房日期“${match[3]}”无效`, source: line.value });
      continue;
    }
    let checkOut = isoDate(checkInYear, checkOutMonthDay.month, checkOutMonthDay.day);
    if (checkOut && checkOut <= checkIn) checkOut = isoDate(checkInYear + 1, checkOutMonthDay.month, checkOutMonthDay.day);
    if (!checkOut || checkOut <= checkIn) {
      issues.push({ section: "酒店", line: line.number, message: "退房日期必须晚于入住日期", source: line.value });
      continue;
    }
    const nights = Number(match[4]);
    const actualNights = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
    if (actualNights !== nights) {
      issues.push({ section: "酒店", line: line.number, message: `日期范围是 ${actualNights} 晚，但文本写了 ${nights} 晚`, source: line.value });
      continue;
    }
    const details = match[5].trim();
    const breakfastMatch = details.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:included\s+)?breakfasts?\s*$/i);
    const breakfastIncluded = details.match(/\bbreakfast\s+included\s*$/i);
    let room = details;
    let breakfast = "";
    if (breakfastMatch) {
      const count = NUMBER_WORDS[breakfastMatch[1].toLowerCase()] ?? Number(breakfastMatch[1]);
      breakfast = String(count);
      room = details.slice(0, breakfastMatch.index).trim();
    } else if (breakfastIncluded) {
      breakfast = "Included";
      room = details.slice(0, breakfastIncluded.index).trim();
    }
    if (!room) {
      issues.push({ section: "酒店", line: line.number, message: "房型不能为空", source: line.value });
      continue;
    }
    previousCheckIn = checkIn;
    records.push({ name: match[1].trim(), checkIn, checkOut, nights, room, breakfast });
  }
  return records;
}

export function parseItineraryDocument(draft: ItineraryDocumentDraft): ParsedItineraryDocument {
  const issues: ParseIssue[] = [];
  const clientName = draft.clientName.trim();
  if (!clientName) issues.push({ section: "客户资料", message: "客户或家庭名称不能为空" });
  if (!Number.isInteger(draft.year) || draft.year < 2000 || draft.year > 2100) issues.push({ section: "客户资料", message: "年份必须在 2000–2100 之间" });
  if (!Number.isInteger(draft.adults) || draft.adults < 0) issues.push({ section: "客户资料", message: "成人数不能为负数" });
  if (!Number.isInteger(draft.children) || draft.children < 0) issues.push({ section: "客户资料", message: "儿童数不能为负数" });
  if (draft.adults + draft.children < 1) issues.push({ section: "客户资料", message: "旅客总数至少为 1" });

  const days = parseItinerary(draft.itineraryText, draft.year, issues);
  const transportation = parseTransportation(draft.transportationText, draft.year, issues);
  const hotels = parseHotel(draft.hotelText, draft.year, issues);
  if (issues.length) throw new ItineraryDocumentParseError(issues);
  return { clientName, adults: draft.adults, children: draft.children, days, transportation, hotels };
}

export const ITINERARY_DOCUMENT_DRAFT_KEY = "qtp-itinerary-document-draft-v1";

export const DEFAULT_ITINERARY_DOCUMENT_DRAFT: ItineraryDocumentDraft = {
  year: 2026,
  clientName: "",
  adults: 2,
  children: 0,
  itineraryText: "",
  transportationText: "",
  hotelText: "",
};
