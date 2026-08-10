import { describe, expect, it } from "vitest";
import {
  ItineraryDocumentParseError,
  parseItineraryDocument,
  type ItineraryDocumentDraft,
} from "./itineraryDocument";

const draft = (overrides: Partial<ItineraryDocumentDraft> = {}): ItineraryDocumentDraft => ({
  year: 2026,
  clientName: "Smith Family",
  adults: 2,
  children: 1,
  itineraryText: `Day 09 | July 29 | Beijing
Driver: City vehicle
Guide: Yes

Morning | Tian'anmen Square - Forbidden City
Afternoon | Temple of Heaven
Evening | Qinyue Palace Acrobatics Show`,
  transportationText: "",
  hotelText: "",
  ...overrides,
});

describe("行程书文本解析", () => {
  it("解析英文每日骨架", () => {
    const result = parseItineraryDocument(draft());
    expect(result.days).toEqual([{
      dayNumber: 9,
      date: "2026-07-29",
      city: "Beijing",
      driver: "City vehicle",
      guide: "Yes",
      tickets: "",
      extraServices: [],
      morning: "Tian'anmen Square - Forbidden City",
      afternoon: "Temple of Heaven",
      evening: "Qinyue Palace Acrobatics Show",
    }]);
  });

  it("解析交通记录并设置结构化字段", () => {
    const result = parseItineraryDocument(draft({
      transportationText: `10.13 Chengdu East - Chongqing North G8501 09:44-11:59 Second Class
10.21 Zhangjiajie West - Guilin North D3967 07:12-14:13 First Class`,
    }));
    expect(result.transportation[0]).toMatchObject({
      date: "2026-10-13",
      from: "Chengdu East",
      to: "Chongqing North",
      serviceNumber: "G8501",
      departure: "09:44",
      arrival: "11:59",
      travelClass: "Second Class",
    });
  });

  it("解析酒店并验证晚数", () => {
    const result = parseItineraryDocument(draft({
      hotelText: "Holiday Inn Chengdu Oriental Plaza 10.10-10.13 3 nights Family Suite 4 breakfasts",
    }));
    expect(result.hotels[0]).toEqual({
      name: "Holiday Inn Chengdu Oriental Plaza",
      checkIn: "2026-10-10",
      checkOut: "2026-10-13",
      nights: 3,
      room: "Family Suite",
      breakfast: "4",
    });
  });

  it("日期范围与酒店晚数不一致时阻止生成", () => {
    expect(() => parseItineraryDocument(draft({
      hotelText: "Sample Hotel 11.2-11.5 2 nights Twin Room",
    }))).toThrow(ItineraryDocumentParseError);
  });

  it("按输入顺序处理跨年日期", () => {
    const result = parseItineraryDocument(draft({
      itineraryText: `Day 01 | December 31 | Shanghai
Morning | Arrival
Day 02 | January 1 | Shanghai
Morning | Rest`,
    }));
    expect(result.days.map((day) => day.date)).toEqual(["2026-12-31", "2027-01-01"]);
  });

  it("无法识别的非空行会指出原始行号", () => {
    try {
      parseItineraryDocument(draft({ itineraryText: `${draft().itineraryText}\nUnknown content` }));
      throw new Error("expected parser to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(ItineraryDocumentParseError);
      expect((error as ItineraryDocumentParseError).issues).toContainEqual(expect.objectContaining({
        section: "每日行程",
        line: 8,
        source: "Unknown content",
      }));
    }
  });

  it("额外的标签字段按原文写入服务，不阻止生成", () => {
    const result = parseItineraryDocument(draft({
      itineraryText: `${draft().itineraryText}\nPrivate Transfer: Private Transfer`,
    }));
    expect(result.days[0].extraServices).toEqual(["Private Transfer: Private Transfer"]);
  });

  it("允许不同 Day 使用相同日期", () => {
    const result = parseItineraryDocument(draft({
      itineraryText: `Day 01 | July 29 | Beijing
Morning | Forbidden City
Day 02 | July 29 | Beijing
Morning | Temple of Heaven`,
    }));
    expect(result.days.map((day) => day.date)).toEqual(["2026-07-29", "2026-07-29"]);
  });
});
