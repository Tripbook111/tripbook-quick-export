import { useEffect, useState, type ReactNode } from "react";
import { BedDouble, CalendarDays, Download, FileText, LoaderCircle, TrainFront } from "lucide-react";
import { downloadBlob, generateItineraryDocx } from "../lib/docxGenerator";
import {
  DEFAULT_ITINERARY_DOCUMENT_DRAFT,
  ITINERARY_DOCUMENT_DRAFT_KEY,
  ItineraryDocumentParseError,
  parseItineraryDocument,
  type ItineraryDocumentDraft,
  type ParseIssue,
} from "../lib/itineraryDocument";

interface Props {
  notify: (message: string) => void;
}

function loadDraft(): ItineraryDocumentDraft {
  try {
    const saved = localStorage.getItem(ITINERARY_DOCUMENT_DRAFT_KEY);
    if (!saved) return DEFAULT_ITINERARY_DOCUMENT_DRAFT;
    return { ...DEFAULT_ITINERARY_DOCUMENT_DRAFT, ...JSON.parse(saved) as Partial<ItineraryDocumentDraft> };
  } catch {
    return DEFAULT_ITINERARY_DOCUMENT_DRAFT;
  }
}

export function AutoDocumentPage({ notify }: Props) {
  const [draft, setDraft] = useState<ItineraryDocumentDraft>(loadDraft);
  const [issues, setIssues] = useState<ParseIssue[]>([]);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    localStorage.setItem(ITINERARY_DOCUMENT_DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const update = <Key extends keyof ItineraryDocumentDraft>(key: Key, value: ItineraryDocumentDraft[Key]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    if (issues.length) setIssues([]);
  };

  const generate = async () => {
    setGenerating(true);
    setIssues([]);
    try {
      const parsed = parseItineraryDocument(draft);
      const { blob, filename } = await generateItineraryDocx(parsed);
      downloadBlob(blob, filename);
      notify("Word 行程书已生成");
    } catch (error) {
      if (error instanceof ItineraryDocumentParseError) setIssues(error.issues);
      else setIssues([{ section: "每日行程", message: error instanceof Error ? error.message : "文档生成失败" }]);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <main className="auto-document-page">
      <header className="auto-document-heading">
        <div>
          <span className="section-kicker">TRIPBOOK DOCUMENT AUTOMATION</span>
          <h1>自动制作行程书</h1>
          <p>粘贴英文行程、交通和酒店资料，直接生成 TripBook Word 行程书。数据仅保存在当前浏览器。</p>
        </div>
        <button className="primary-button auto-document-download" disabled={generating} onClick={generate}>
          {generating ? <LoaderCircle className="spin" size={17} /> : <Download size={17} />}
          {generating ? "正在生成…" : "生成 Word 行程书"}
        </button>
      </header>

      {issues.length > 0 && (
        <section className="auto-document-errors" role="alert">
          <strong>请修正以下内容后重新生成</strong>
          <ul>{issues.map((issue, index) => (
            <li key={`${issue.section}-${issue.line ?? 0}-${index}`}>
              <span>{issue.section}{issue.line ? ` · 第 ${issue.line} 行` : ""}</span>
              {issue.message}{issue.source ? <code>{issue.source}</code> : null}
            </li>
          ))}</ul>
        </section>
      )}

      <section className="auto-document-card client-document-card">
        <header><FileText size={19} /><div><h2>客户资料</h2><p>行程日期、天数和目的地将从每日行程自动汇总。</p></div></header>
        <div className="auto-document-client-grid">
          <label>行程年份<input type="number" min={2000} max={2100} value={draft.year} onChange={(event) => update("year", Number(event.target.value))} /></label>
          <label className="client-name-field">客户 / 家庭名称<input placeholder="e.g. Smith Family" value={draft.clientName} onChange={(event) => update("clientName", event.target.value)} /></label>
          <label>成人<input type="number" min={0} value={draft.adults} onChange={(event) => update("adults", Number(event.target.value))} /></label>
          <label>儿童<input type="number" min={0} value={draft.children} onChange={(event) => update("children", Number(event.target.value))} /></label>
        </div>
      </section>

      <div className="auto-document-input-grid">
        <DocumentInput
          className="itinerary-input-card"
          icon={<CalendarDays size={19} />}
          title="英文每日行程"
          description="每个 Day 以单独标题开始；Driver、Guide 和三个时段可留空。"
          value={draft.itineraryText}
          onChange={(value) => update("itineraryText", value)}
          placeholder={`Day 09 | July 29 | Beijing\nDriver: City vehicle\nGuide: Yes\n\nMorning | Tian'anmen Square - Forbidden City\nAfternoon | Temple of Heaven\nEvening | Qinyue Palace Acrobatics Show`}
          rows={18}
        />
        <div className="auto-document-side-inputs">
          <DocumentInput
            icon={<TrainFront size={19} />}
            title="英文交通记录"
            description="每行一条；没有大交通时留空，文档会删除该页。"
            value={draft.transportationText}
            onChange={(value) => update("transportationText", value)}
            placeholder="10.13 Chengdu East - Chongqing North G8501 09:44-11:59 Second Class"
            rows={7}
          />
          <DocumentInput
            icon={<BedDouble size={19} />}
            title="英文酒店记录"
            description="每行一家；不要包含价格。没有酒店时留空，文档会删除该页。"
            value={draft.hotelText}
            onChange={(value) => update("hotelText", value)}
            placeholder="Holiday Inn Chengdu Oriental Plaza 10.10-10.13 3 nights Family Suite 4 breakfasts"
            rows={7}
          />
        </div>
      </div>
    </main>
  );
}

interface DocumentInputProps {
  className?: string;
  icon: ReactNode;
  title: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  rows: number;
}

function DocumentInput({ className = "", icon, title, description, value, onChange, placeholder, rows }: DocumentInputProps) {
  return (
    <section className={`auto-document-card auto-document-input ${className}`}>
      <header>{icon}<div><h2>{title}</h2><p>{description}</p></div></header>
      <textarea rows={rows} spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
    </section>
  );
}
