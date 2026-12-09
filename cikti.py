"""Biçimli çıktılar: Excel tablosu (XLSX), PDF tablo raporu ve Word belge inceleme raporu.
Hepsi aynı görünümü kullanır: başlık, oluşturulma tarihi, renkli başlık satırı, kenarlıklı tablo."""
import io
import re
from datetime import datetime
from pathlib import Path

BRAND = "17674E"        # Agent yeşili
BRAND_DARK = "12473F"
ZEBRA = "EEF5F0"
FONT_DIR = Path(r"C:\Windows\Fonts")


# Dosya adları için tarih-saat damgası.
def _stamp():
    return datetime.now().strftime("%d.%m.%Y %H:%M")


# Excel sayfa adını geçerli hâle getirir (31 karakter, yasak karakterler).
def _safe_sheet(name):
    return re.sub(r'[\[\]:*?/\\]', ' ', name)[:31] or 'Sayfa'


# ---------------- Excel ----------------
def add_table_sheet(book, sheet_name, title, headers, rows, subtitle="", widths=None, first=False):
    """Kitaba başlıklı, Excel 'Tablo' nesnesi olarak biçimlenmiş bir sayfa ekler."""
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    from openpyxl.worksheet.table import Table, TableStyleInfo

    ws = book.active if first else book.create_sheet()
    ws.title = _safe_sheet(sheet_name)
    ncol = max(len(headers), 1)
    last = get_column_letter(ncol)

    ws["A1"] = title
    ws["A1"].font = Font(size=15, bold=True, color=BRAND_DARK)
    ws.merge_cells(f"A1:{last}1")
    ws["A2"] = (subtitle + " · " if subtitle else "") + "Oluşturulma: " + _stamp()
    ws["A2"].font = Font(size=9, italic=True, color="6C7974")
    ws.merge_cells(f"A2:{last}2")
    ws.row_dimensions[1].height = 24

    head_row = 4
    thin = Side(style="thin", color="C9D6CF")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    for c, h in enumerate(headers, 1):
        cell = ws.cell(row=head_row, column=c, value=str(h))
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=BRAND)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        cell.border = border
    ws.row_dimensions[head_row].height = 22

    data = rows or [["Kayıt yok"] + [""] * (ncol - 1)]
    for r, row in enumerate(data, head_row + 1):
        for c in range(1, ncol + 1):
            value = row[c - 1] if c - 1 < len(row) else ""
            if value is None:
                value = ""
            cell = ws.cell(row=r, column=c, value=value)
            if isinstance(value, str):
                cell.data_type = "s"          # "=" ile başlayan metin formül olmasın
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            cell.border = border
            if (r - head_row) % 2 == 0:
                cell.fill = PatternFill("solid", fgColor=ZEBRA)

    end_row = head_row + len(data)
    table = Table(displayName=f"Tablo{len(book.worksheets)}", ref=f"A{head_row}:{last}{end_row}")   # Excel tablo adı: yalnızca ASCII
    table.tableStyleInfo = TableStyleInfo(name="TableStyleLight1", showRowStripes=False)
    ws.add_table(table)
    ws.freeze_panes = f"A{head_row + 1}"

    for c in range(1, ncol + 1):
        if widths and c - 1 < len(widths):
            width = widths[c - 1]
        else:
            longest = max([len(str(headers[c - 1]))] + [len(str(row[c - 1])) for row in data if c - 1 < len(row) and row[c - 1] is not None])
            width = min(max(12, longest + 3), 60)
        ws.column_dimensions[get_column_letter(c)].width = width

    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.print_title_rows = f"{head_row}:{head_row}"
    return ws


def add_info_sheet(book, sheet_name, title, pairs, first=False):
    """İki sütunlu (Alan / Değer) bilgi sayfası."""
    return add_table_sheet(book, sheet_name, title, ["Alan", "Değer"], [list(p) for p in pairs], widths=[32, 60], first=first)


# Tek sayfalık biçimli Excel tablosu üretir.
def table_xlsx(title, headers, rows, sheet_name=None, subtitle="", widths=None):
    from openpyxl import Workbook
    book = Workbook()
    add_table_sheet(book, sheet_name or title, title, headers, rows, subtitle, widths, first=True)
    buf = io.BytesIO()
    book.save(buf)
    return buf.getvalue()


# ---------------- PDF ----------------
def _pdf():
    from fpdf import FPDF

    # Word raporu yardımcısı.
    class Doc(FPDF):
        report_title = ""

        def header(self):
            self.set_font("Body", "B", 9)
            self.set_text_color(18, 71, 63)
            self.cell(0, 6, "AGENT · " + self.report_title, new_x="LMARGIN", new_y="NEXT")
            self.set_draw_color(23, 103, 78)
            self.line(self.l_margin, self.get_y(), self.w - self.r_margin, self.get_y())
            self.ln(3)

        def footer(self):
            self.set_y(-12)
            self.set_font("Body", "", 8)
            self.set_text_color(120, 130, 125)
            self.cell(0, 6, f"Oluşturulma: {_stamp()}   ·   Sayfa {self.page_no()}/{{nb}}", align="C")

    doc = Doc(orientation="L", format="A4")
    regular, bold = FONT_DIR / "arial.ttf", FONT_DIR / "arialbd.ttf"
    if not regular.exists():
        raise ValueError("PDF için Arial yazı tipi bulunamadı (C:\\Windows\\Fonts\\arial.ttf).")
    doc.add_font("Body", "", str(regular))
    doc.add_font("Body", "B", str(bold if bold.exists() else regular))
    doc.set_auto_page_break(True, margin=15)
    doc.set_margins(12, 12, 12)
    return doc


def table_pdf(title, headers, rows, subtitle="", col_widths=None):
    """Yatay A4, başlık satırı her sayfada tekrarlanan tablo raporu."""
    from fpdf.fonts import FontFace
    doc = _pdf()
    doc.report_title = title
    doc.add_page()
    doc.set_font("Body", "B", 16)
    doc.set_text_color(18, 71, 63)
    doc.cell(0, 9, title, new_x="LMARGIN", new_y="NEXT")
    if subtitle:
        doc.set_font("Body", "", 10)
        doc.set_text_color(100, 110, 105)
        doc.multi_cell(0, 5, subtitle, new_x="LMARGIN", new_y="NEXT")
    doc.ln(3)
    doc.set_text_color(20, 45, 42)
    doc.set_font("Body", "", 9)
    data = rows or [["Kayıt yok"] + [""] * (len(headers) - 1)]
    if col_widths is None:   # içerik uzunluğuna göre oransal sütun genişliği
        col_widths = tuple(min(max(len(str(headers[i])), *[min(len(str(r[i])), 60) for r in data if i < len(r)], 6), 60)
                           for i in range(len(headers)))
    with doc.table(col_widths=col_widths, line_height=5.5, headings_style=FontFace(emphasis="BOLD", color=(255, 255, 255), fill_color=(23, 103, 78)),
                   cell_fill_color=(238, 245, 240), cell_fill_mode="ROWS", borders_layout="SINGLE_TOP_LINE", text_align="LEFT",
                   repeat_headings=1) as table:
        table.row([str(h) for h in headers])
        for row in data:
            table.row(["" if v is None else str(v) for v in row])
    doc.ln(4)
    doc.set_font("Body", "", 8)
    doc.set_text_color(120, 130, 125)
    doc.cell(0, 5, f"Toplam {len(rows)} kayıt.")
    return bytes(doc.output())


# ---------------- Word ----------------
def document_docx(d, labels):
    """Belge inceleme raporu (Word): belge bilgisi, yerel kontrol, yapay zekâ bulguları, karar."""
    from docx import Document
    from docx.enum.table import WD_TABLE_ALIGNMENT
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.shared import Pt, RGBColor, Cm

    doc = Document()
    for section in doc.sections:
        section.left_margin = section.right_margin = Cm(2)
    style = doc.styles["Normal"]
    style.font.name = "Calibri"
    style.font.size = Pt(10.5)

    def shade(cell, color):
        tc = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), color)
        tc.append(shd)

    def table(headers, rows, widths=None):
        t = doc.add_table(rows=1, cols=len(headers))
        t.style = "Table Grid"
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        for i, h in enumerate(headers):
            cell = t.rows[0].cells[i]
            cell.text = ""
            run = cell.paragraphs[0].add_run(h)
            run.bold = True
            run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            shade(cell, BRAND)
        for n, row in enumerate(rows or [["Kayıt yok"] + [""] * (len(headers) - 1)]):
            cells = t.add_row().cells
            for i, v in enumerate(row):
                cells[i].text = "" if v is None else str(v)
                if n % 2:
                    shade(cells[i], ZEBRA)
        if widths:
            for row in t.rows:
                for i, w in enumerate(widths):
                    row.cells[i].width = Cm(w)
        tblPr = t._tbl.tblPr
        mar = OxmlElement("w:tblCellMar")
        for side, val in (("top", 40), ("bottom", 40), ("left", 90), ("right", 90)):
            e = OxmlElement(f"w:{side}"); e.set(qn("w:w"), str(val)); e.set(qn("w:type"), "dxa"); mar.append(e)
        tblPr.append(mar)
        for i, row in enumerate(t.rows):
            trPr = row._tr.get_or_add_trPr()
            trPr.append(OxmlElement("w:cantSplit"))
            if i == 0:
                trPr.append(OxmlElement("w:tblHeader"))
        return t

    for level in (1, 2):
        hs = doc.styles[f"Heading {level}"]
        hs.font.color.rgb = RGBColor(0x17, 0x67, 0x4E)
        hs.paragraph_format.keep_with_next = True
    title = doc.add_heading("Belge İnceleme Raporu", level=0)
    for run in title.runs:
        run.font.color.rgb = RGBColor(0x12, 0x47, 0x3F)
    for b in title._p.xpath(".//w:pBdr/*") + doc.styles["Title"].element.xpath(".//w:pBdr/*"):
        b.set(qn("w:color"), BRAND)
        for attr in ("w:themeColor", "w:themeShade", "w:themeTint"):
            if b.get(qn(attr)) is not None:
                del b.attrib[qn(attr)]
    meta = doc.add_paragraph(f"Agent · Oluşturulma: {_stamp()}")
    meta.runs[0].font.size = Pt(9)
    meta.runs[0].font.color.rgb = RGBColor(0x6C, 0x79, 0x74)

    doc.add_heading("Belge bilgileri", level=1)
    try:
        created = datetime.fromisoformat(str(d.get("created", ""))).astimezone().strftime("%d.%m.%Y %H:%M")
    except ValueError:
        created = str(d.get("created", ""))[:16].replace("T", " ")
    table(["Alan", "Değer"], [
        ["Belge adı", d.get("name", "")],
        ["Firma", d.get("company", "")],
        ["Belge türü", labels.get(d.get("category"), d.get("category", ""))],
        ["Yüklenme", created],
        ["Belge biçimi", "Taranmış / görsel" if d.get("scanned") else "Metinli"],
        ["İnceleme sonucu", d.get("review") or "Karar verilmedi"],
        ["Not", d.get("note") or "—"],
    ], widths=[5, 12])

    doc.add_heading("Hızlı kontrol (anahtar ifade taraması)", level=1)
    table(["Madde", "Durum", "Kaynak ifade", "Not"],
          [[f.get("title"), f.get("status"), f.get("evidence"), f.get("note")] for f in d.get("report") or []],
          widths=[3.5, 2.8, 6.2, 4.5])

    ai = d.get("ai")
    doc.add_heading("Yapay zekâ incelemesi", level=1)
    if ai:
        p = doc.add_paragraph()
        p.add_run("Özet: ").bold = True
        p.add_run(ai.get("summary", ""))
        names = {"gemini": "Google Gemini", "groq": "Groq", "ollama": "Ollama (yerel)", "openai": "OpenAI"}
        used = doc.add_paragraph(f"Sağlayıcı: {names.get(ai.get('provider', ''), ai.get('provider', ''))} · Model: {ai.get('model', '')}")
        p.paragraph_format.keep_with_next = True
        used.paragraph_format.keep_with_next = True
        used.runs[0].font.size = Pt(9)
        verified = {True: "Doğrulandı", False: "Doğrulanamadı", None: "—"}
        table(["Madde", "Durum", "Alıntı", "Alıntı kontrolü", "Gerekçe"],
              [[f.get("title"), f.get("status"), f.get("evidence"), verified.get(f.get("verified_quote"), "—") if f.get("evidence") else "—", f.get("note")]
               for f in ai.get("findings", [])], widths=[3, 2.2, 5, 2.3, 4.5])
    else:
        doc.add_paragraph("Bu belge için yapay zekâ incelemesi yapılmadı.")

    note = doc.add_paragraph()
    note.paragraph_format.space_before = Pt(8)
    note.add_run("Bu rapor karar destek amaçlıdır. Anahtar ifade bulunması veya yapay zekâ sonucu uygunluk onayı değildir; "
                 "nihai değerlendirme kontrol personeline aittir.").italic = True
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()
