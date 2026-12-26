# A made-up Word file with what real ones have: headings, Chinese, table with merged cells, picture, footnote-like text, list, two sections, header/footer, page break.
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from PIL import Image, ImageDraw
im=Image.new('RGB',(900,420),'#eef3f8'); d=ImageDraw.Draw(im)
for i,h in enumerate([120,210,170,300,260]): d.rectangle([90+i*160,380-h,180+i*160,380],fill='#4a7fb5')
im.save('./chart.png')
D=Document(); st=D.styles['Normal']; st.font.name='Calibri'; st.font.size=Pt(11); st.element.rPr.rFonts.set(qn('w:eastAsia'),'Microsoft JhengHei')
s=D.sections[0]; s.page_width=Cm(21); s.page_height=Cm(29.7); s.left_margin=s.right_margin=Cm(2.5)
s.header.paragraphs[0].text='Sleep study, draft 3'; s.footer.paragraphs[0].text='Page footer'
D.add_heading('午睡和記憶：研究計劃',0)
p=D.add_paragraph('負責人：林小姐　日期：2026-11-03'); p.alignment=WD_ALIGN_PARAGRAPH.RIGHT
D.add_heading('1. 為什麼要做',1)
t='我們想知道，午飯後睡四十分鐘，下午記得的東西會不會比較多。之前的研究大多在實驗室裡做，學生知道自己被觀察。這一次在學校裡做，老師照平常的方式上課。'
p=D.add_paragraph(t); r=p.add_run('重點是平常的一天。'); r.bold=True; r.font.color.rgb=RGBColor(0xC0,0x39,0x2B)
D.add_paragraph('The plan follows Lee (2024) but keeps the class as it is. '*3)
D.add_heading('2. 怎麼做',1)
for x in ['兩個班，一共 58 個學生','第一週不午睡，第二週午睡','每天下午三點考十個字']: D.add_paragraph(x,style='List Number')
T=D.add_table(rows=1,cols=5); T.style='Light Grid Accent 1'
for c,x in zip(T.rows[0].cells,['班','人數','第一週平均','第二週平均','備註']): c.text=x
for row in [['A','30','6.1','7.4','兩人缺席'],['B','28','6.3','7.0','']]:
    for c,x in zip(T.add_row().cells,row): c.text=x
r=T.add_row().cells; m=r[0].merge(r[1]); m.text='合計 58'; r[2].text='6.2'; r[3].text='7.2'
D.add_paragraph(); D.add_picture('./chart.png',width=Cm(14)); D.add_paragraph('圖 1：每天記得幾個字',style='Caption')
D.add_page_break(); D.add_heading('3. 時間表',1)
for i in range(6): D.add_paragraph(t)
D.save('./plan.docx')
