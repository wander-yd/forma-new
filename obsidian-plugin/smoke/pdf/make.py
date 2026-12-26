# Makes the PDFs that smoke/pdf-pages.mjs reads (all words are made up). Run in this folder: python3 make.py
# Needs reportlab, pypdf and Pillow. The files are in the repository, so this runs only when one has to change.
import io, random
from PIL import Image, ImageDraw
from pypdf import PdfReader, PdfWriter
from pypdf.constants import UserAccessPermissions
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.pdfgen import canvas

random.seed(4)
WORDS = 'memory sleep children task results study attention group effect sample learning measure'.split()
new = lambda name: canvas.Canvas(name, pagesize=A4, invariant=1)

def lines(c, top=780, bottom=80):
    c.setFont('Times-Roman', 12)
    for y in range(top, bottom, -18): c.drawString(60, y, ' '.join(random.choice(WORDS) for _ in range(11)))

# text.pdf: 12 pages; the bar down the left side is as long as the page's number (12: the whole height)
c = new('text.pdf')
for p in range(12):
    lines(c)
    c.rect(0, A4[1] * (1 - (p + 1) / 12), 30, A4[1] * (p + 1) / 12, stroke=0, fill=1)
    c.showPage()
c.save()

# short.pdf: a later version of it, with 2 pages
c = new('short.pdf')
for p in range(2): lines(c); c.showPage()
c.save()

# shapes.pdf: page 1 upright, 2 across, 3 upright but turned by 90 degrees, 4 a very long strip
c = new('shapes.pdf')
lines(c); c.showPage()
c.setPageSize(landscape(A4)); lines(c, 520); c.showPage()
c.setPageSize(A4); lines(c); c.showPage()
c.setPageSize((200, 14000)); c.rect(0, 0, 200, 7000, stroke=0, fill=1); c.showPage()
c.save()
w = PdfWriter(clone_from='shapes.pdf'); w.pages[2].rotate(90); w.write('shapes.pdf')

# scan.pdf: page 1 a JPEG, page 2 a JPEG 2000 picture (both: the lower half dark)
im = Image.new('RGB', (620, 877), (244, 240, 230))
ImageDraw.Draw(im).rectangle((0, 438, 620, 877), fill=(40, 38, 36))
c = new('scan.pdf')
b = io.BytesIO(); im.save(b, 'JPEG', quality=60); b.seek(0)
c.drawImage(ImageReader(b), 0, 0, *A4); c.showPage(); c.save()
w = PdfWriter(clone_from='scan.pdf')
b = io.BytesIO(); im.convert('RGBA').save(b, 'PDF', resolution=75); b.seek(0)
w.append(PdfReader(b)); w.write('scan.pdf')

# chinese.pdf: Chinese text whose font is not in the file
pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
c = new('chinese.pdf'); c.setFont('STSong-Light', 24)
for y in range(760, 80, -40): c.drawString(60, y, '睡眠和记忆的研究一共有十二个孩子参加')
c.showPage(); c.save()

# password.pdf cannot be opened without its password; locked.pdf can (only printing and copying are forbidden)
for name, user in (('password.pdf', 'open me'), ('locked.pdf', '')):
    w = PdfWriter(clone_from='short.pdf')
    w.encrypt(user, 'owner', permissions_flag=UserAccessPermissions(0), algorithm='AES-128'); w.write(name)

# damaged.pdf: the start of a real one, then nothing that makes sense
data = open('text.pdf', 'rb').read()
open('damaged.pdf', 'wb').write(data[:40] + bytes(random.randrange(256) for _ in range(3000)))
