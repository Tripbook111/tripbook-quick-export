from pathlib import Path

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "templates" / "internal_cost_sheet_template.docx"
FONT = "Arial"
FONT_EAST_ASIA = "STHeiti"
NAVY = "163A63"
BLUE = "245EA8"
LIGHT_BLUE = "E8F0FA"
LIGHT_GRAY = "F3F5F7"
MID_GRAY = "6B7280"
RED = "A61B1B"
WHITE = "FFFFFF"
TABLE_WIDTH_DXA = 12960
COLUMN_WIDTHS = [1000, 900, 2600, 650, 1150, 1150, 1250, 1250, 1150, 1860]


def set_run_font(run, size=9, bold=False, color="1F2937"):
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), FONT)
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), FONT)
    run._element.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), FONT_EAST_ASIA)


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_cell_margins(cell, top=90, start=90, bottom=90, end=90):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for side, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_cell_width(cell, width):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_w = tc_pr.find(qn("w:tcW"))
    if tc_w is None:
        tc_w = OxmlElement("w:tcW")
        tc_pr.append(tc_w)
    tc_w.set(qn("w:w"), str(width))
    tc_w.set(qn("w:type"), "dxa")


def set_table_geometry(table, widths):
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(sum(widths)))
    tbl_w.set(qn("w:type"), "dxa")

    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), "0")
    tbl_ind.set(qn("w:type"), "dxa")

    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths:
        grid_col = OxmlElement("w:gridCol")
        grid_col.set(qn("w:w"), str(width))
        grid.append(grid_col)

    for row in table.rows:
        for index, cell in enumerate(row.cells):
            set_cell_width(cell, widths[min(index, len(widths) - 1)])
            set_cell_margins(cell)
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def set_table_borders(table, color="CAD4E2", size="6"):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), size)
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), color)


def set_repeat_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    tbl_header = OxmlElement("w:tblHeader")
    tbl_header.set(qn("w:val"), "true")
    tr_pr.append(tbl_header)


def set_cant_split(row):
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))


def set_cell_text(cell, text, *, size=9, bold=False, color="1F2937", align=WD_ALIGN_PARAGRAPH.LEFT):
    cell.text = ""
    paragraph = cell.paragraphs[0]
    paragraph.alignment = align
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.05
    set_run_font(paragraph.add_run(text), size=size, bold=bold, color=color)


def build():
    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.LANDSCAPE
    section.page_width = Inches(11)
    section.page_height = Inches(8.5)
    section.top_margin = Inches(0.65)
    section.bottom_margin = Inches(0.6)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.3)
    section.footer_distance = Inches(0.35)

    normal = doc.styles["Normal"]
    normal.font.name = FONT
    normal.font.size = Pt(9)
    normal._element.rPr.rFonts.set(qn("w:ascii"), FONT)
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), FONT)
    normal._element.rPr.rFonts.set(qn("w:eastAsia"), FONT_EAST_ASIA)
    normal.paragraph_format.space_after = Pt(4)
    normal.paragraph_format.line_spacing = 1.1

    header = section.header.paragraphs[0]
    header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    header.paragraph_format.space_after = Pt(0)
    set_run_font(header.add_run("TRIPBOOK  ·  INTERNAL FINANCIAL DOCUMENT"), size=8, bold=True, color=MID_GRAY)

    title = doc.add_paragraph()
    title.paragraph_format.space_before = Pt(0)
    title.paragraph_format.space_after = Pt(2)
    set_run_font(title.add_run("INTERNAL COST SHEET"), size=21, bold=True, color=NAVY)

    subtitle = doc.add_paragraph()
    subtitle.paragraph_format.space_before = Pt(0)
    subtitle.paragraph_format.space_after = Pt(12)
    set_run_font(subtitle.add_run("成本及毛利汇总  ·  INTERNAL USE ONLY"), size=10, bold=True, color=RED)

    meta = doc.add_table(rows=2, cols=4)
    meta.style = "Table Grid"
    set_table_borders(meta, color="D7DEE8", size="5")
    set_table_geometry(meta, [1450, 4050, 1450, 6010])
    meta_values = [
        ("客户 / Client", "[[CUSTOMER_NAME]]", "行程日期 / Travel Dates", "[[TRAVEL_DATES]]"),
        ("生成日期 / Issue Date", "[[ISSUE_DATE]]", "项目数量 / Items", "[[ITEM_COUNT]]"),
    ]
    for row, values in zip(meta.rows, meta_values):
        set_cant_split(row)
        for index, value in enumerate(values):
            label = index % 2 == 0
            set_cell_shading(row.cells[index], LIGHT_BLUE if label else WHITE)
            set_cell_text(
                row.cells[index],
                value,
                size=8.5,
                bold=label,
                color=NAVY if label else "1F2937",
            )

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_after = Pt(2)

    overview_heading = doc.add_paragraph()
    overview_heading.paragraph_format.space_before = Pt(0)
    overview_heading.paragraph_format.space_after = Pt(5)
    set_run_font(overview_heading.add_run("行程概览 / TRIP OVERVIEW"), size=10, bold=True, color=NAVY)

    overview = doc.add_table(rows=4, cols=2)
    overview.style = "Table Grid"
    set_table_borders(overview, color="D7DEE8", size="5")
    set_table_geometry(overview, [1800, 11160])
    overview_values = [
        ("行程概览", "[[ITINERARY_OVERVIEW]]"),
        ("机票", "[[FLIGHT_OVERVIEW]]"),
        ("酒店", "[[HOTEL_OVERVIEW]]"),
        ("高铁", "[[RAIL_OVERVIEW]]"),
    ]
    for row, values in zip(overview.rows, overview_values):
        set_cant_split(row)
        set_cell_shading(row.cells[0], LIGHT_BLUE)
        set_cell_shading(row.cells[1], WHITE)
        set_cell_text(row.cells[0], values[0], size=8.5, bold=True, color=NAVY)
        set_cell_text(row.cells[1], values[1], size=8.5)

    table_spacer = doc.add_paragraph()
    table_spacer.paragraph_format.space_after = Pt(3)

    table = doc.add_table(rows=3, cols=10)
    table.style = "Table Grid"
    set_table_borders(table)
    set_table_geometry(table, COLUMN_WIDTHS)

    headers = ["日期", "分类", "中文项目名", "数量", "成本单价", "报价单价", "成本小计", "报价小计", "毛利", "毛利率"]
    for index, value in enumerate(headers):
        set_cell_shading(table.rows[0].cells[index], NAVY)
        set_cell_text(table.rows[0].cells[index], value, size=8.5, bold=True, color=WHITE, align=WD_ALIGN_PARAGRAPH.CENTER)
    set_repeat_header(table.rows[0])
    set_cant_split(table.rows[0])

    row_markers = [
        "[[DATE]]",
        "[[CATEGORY]]",
        "[[ITEM_NAME_ZH]]",
        "[[QUANTITY]]",
        "[[COST_UNIT]]",
        "[[QUOTE_UNIT]]",
        "[[COST_SUBTOTAL]]",
        "[[QUOTE_SUBTOTAL]]",
        "[[MARGIN]]",
        "[[MARGIN_RATE]]",
    ]
    for index, value in enumerate(row_markers):
        alignment = WD_ALIGN_PARAGRAPH.LEFT if index == 2 else WD_ALIGN_PARAGRAPH.CENTER
        set_cell_text(table.rows[1].cells[index], value, align=alignment)
    set_cant_split(table.rows[1])

    total_label = table.rows[2].cells[0].merge(table.rows[2].cells[5])
    set_cell_shading(total_label, LIGHT_GRAY)
    set_cell_text(total_label, "合计 / TOTAL", size=9, bold=True, color=NAVY, align=WD_ALIGN_PARAGRAPH.RIGHT)
    totals = ["[[TOTAL_COST]]", "[[TOTAL_QUOTE]]", "[[TOTAL_MARGIN]]", "[[TOTAL_MARGIN_RATE]]"]
    for index, value in enumerate(totals, start=6):
        cell = table.rows[2].cells[index]
        set_cell_shading(cell, LIGHT_GRAY)
        set_cell_text(cell, value, size=9, bold=True, color=NAVY, align=WD_ALIGN_PARAGRAPH.CENTER)
    set_cant_split(table.rows[2])

    note = doc.add_paragraph()
    note.paragraph_format.space_before = Pt(8)
    note.paragraph_format.space_after = Pt(0)
    set_run_font(
        note.add_run("说明：酒店及大交通成本显示原始成本；报价金额按导出时选定的服务费规则计算。毛利率 = 毛利 ÷ 报价小计。"),
        size=8,
        color=MID_GRAY,
    )

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    footer.paragraph_format.space_before = Pt(0)
    footer.paragraph_format.space_after = Pt(0)
    set_run_font(footer.add_run("CONFIDENTIAL  ·  INTERNAL USE ONLY"), size=8, bold=True, color=RED)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
