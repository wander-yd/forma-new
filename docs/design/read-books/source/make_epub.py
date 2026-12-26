# A made-up book: a cover, Chinese and English chapters, a picture, a footnote, a script and an onerror that must not run.
import zipfile, random
random.seed(4)
from PIL import Image, ImageDraw, ImageFont
f='/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'
im=Image.new('RGB',(600,860),'#264653'); d=ImageDraw.Draw(im); d.ellipse([330,90,520,280],fill='#e9c46a'); d.rectangle([0,620,600,860],fill='#1b323c')
d.text((60,360),'海邊的鐘錶匠',font=ImageFont.truetype(f,74),fill='#fff'); d.text((62,470),'何 安',font=ImageFont.truetype(f,34),fill='#dfe7ea'); im.save('./cover.png')
im=Image.new('RGB',(900,560),'#dbe8ec'); d=ImageDraw.Draw(im); d.rectangle([0,360,900,560],fill='#7fa9b5'); d.polygon([(620,360),(700,120),(780,360)],fill='#f4f1ea'); im.save('./pic.png')
S=['鐘錶店在碼頭的盡頭，門口掛著一塊褪色的木牌。','每天早上六點，他把二十三個鐘一個一個上緊。','潮水的聲音比鐘聲慢半拍，他早就習慣了。','那年冬天，一個女孩拿著一只停住的懷錶走進來。','「它什麼時候停的？」他問。','「我出生的那一天。」她說。','他把放大鏡推到額頭上，沒有馬上回答。','窗外的船正在卸貨，木箱落在石板上，一聲接一聲。','修錶要先聽，再看，最後才動手。','她在店裡坐了一整個下午，什麼也沒有問。']
E_=['The shop stood at the end of the pier.','Every morning at six he wound the clocks, one after another.','The tide was always half a beat behind them.','A girl came in that winter with a watch that had stopped.']
def para(en): return '<p>'+''.join(random.choice(E_)+' ' if en else random.choice(S) for _ in range(random.randint(4,9)))+'</p>'
def ch(i,t,n,en=False,pic=False):
    b=[para(en) for _ in range(n)]
    if pic: b.insert(3,'<p><img src="../img/pic.png" alt="海"/></p>')
    if i==2: b.insert(1,'<p>他說那是「等潮」<a epub:type="noteref" href="#n1">1</a>的時候。<script>window.top.HACKED=1;document.title="HACKED"</script><img src="x" onerror="window.top.HACKED=2"/></p>'); b.append('<aside epub:type="footnote" id="n1"><p>等潮：碼頭的人說的話，意思是什麼都不做。</p></aside>')
    return f'<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>{t}</title><link rel="stylesheet" href="../s.css"/></head><body><h2>{t}</h2>{"".join(b)}</body></html>'
C=[(1,'第一章　碼頭',26,False,True),(2,'第二章　停住的懷錶',40,False,False),(3,'第三章　二十三個鐘',34,False,True),(4,'Chapter 4 The tide',30,True,False),(5,'第五章　霧',38,False,False)]
z=zipfile.ZipFile('./clock.epub','w',zipfile.ZIP_DEFLATED); z.writestr('mimetype','application/epub+zip',zipfile.ZIP_STORED)
z.writestr('META-INF/container.xml','<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
man=''.join(f'<item id="c{c[0]}" href="text/c{c[0]}.xhtml" media-type="application/xhtml+xml"/>' for c in C); sp=''.join(f'<itemref idref="c{c[0]}"/>' for c in C)
z.writestr('OPS/book.opf',f'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">made-up-1</dc:identifier><dc:title>海邊的鐘錶匠</dc:title><dc:creator>何安</dc:creator><dc:language>zh-Hant</dc:language></metadata><manifest><item id="cover" href="img/cover.png" media-type="image/png" properties="cover-image"/><item id="pic" href="img/pic.png" media-type="image/png"/><item id="css" href="s.css" media-type="text/css"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>{man}</manifest><spine>{sp}</spine></package>')
z.writestr('OPS/nav.xhtml','<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>'+''.join(f'<li><a href="text/c{c[0]}.xhtml">{c[1]}</a></li>' for c in C)+'</ol></nav></body></html>')
z.writestr('OPS/s.css','h2{font-size:1.4em;margin:1.2em 0 1em}p{text-indent:2em;margin:0 0 .6em}img{max-width:100%}')
z.write('./cover.png','OPS/img/cover.png'); z.write('./pic.png','OPS/img/pic.png')
for c in C: z.writestr(f'OPS/text/c{c[0]}.xhtml',ch(*c))
z.close()
