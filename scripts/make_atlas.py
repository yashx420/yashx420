# -*- coding: utf-8 -*-
"""Turn the fonts into glyph atlases (path data + advances + kerning) for the profile's SVG renderer.
Text in the SVGs becomes outlines, so it looks identical everywhere (GitHub's image proxy blocks web fonts).

Only needed to change fonts or add characters:  pip install fonttools uharfbuzz && python scripts/make_atlas.py
Name atlases to rebuild only those (python scripts/make_atlas.py sign type); with no names, every atlas is rebuilt.
Scripts that need shaping (Kannada, Devanagari) can't be set glyph by glyph, so those atlases hold whole words
("phrases"), shaped here with HarfBuzz."""
import io, json, os, sys, urllib.request
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

HERE = os.path.dirname(os.path.abspath(__file__))
DL = os.path.join(HERE, '.fonts')
OUT = os.path.join(HERE, 'glyphs')
SRC = 'https://raw.githubusercontent.com/google/fonts/main/ofl/'
FILES = {'bricolage.ttf': 'bricolagegrotesque/BricolageGrotesque%5Bopsz%2Cwdth%2Cwght%5D.ttf',
         'spacemono-regular.ttf': 'spacemono/SpaceMono-Regular.ttf', 'spacemono-bold.ttf': 'spacemono/SpaceMono-Bold.ttf',
         'inter.ttf': 'inter/Inter%5Bopsz%2Cwght%5D.ttf',
         'fraunces.ttf': 'fraunces/Fraunces%5BSOFT%2CWONK%2Copsz%2Cwght%5D.ttf',
         'fraunces-italic.ttf': 'fraunces/Fraunces-Italic%5BSOFT%2CWONK%2Copsz%2Cwght%5D.ttf',
         # CloneCount's own faces, for its feature card
         'shrikhand.ttf': 'shrikhand/Shrikhand-Regular.ttf',
         'courierprime-regular.ttf': 'courierprime/CourierPrime-Regular.ttf',
         'courierprime-bold.ttf': 'courierprime/CourierPrime-Bold.ttf',
         'aneklatin.ttf': 'aneklatin/AnekLatin%5Bwdth%2Cwght%5D.ttf',
         'anekkannada.ttf': 'anekkannada/AnekKannada%5Bwdth%2Cwght%5D.ttf',
         'anekdevanagari.ttf': 'anekdevanagari/AnekDevanagari%5Bwdth%2Cwght%5D.ttf',
         'doto.ttf': 'doto/Doto%5BROND%2Cwght%5D.ttf'}
os.makedirs(DL, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
CHARS = ''.join(chr(c) for c in range(32, 127)) + 'éÉ·—–’•→↗★✦♥₹◆●'


def build(src, name, location=None, phrases=(), chars=CHARS):
    if not os.path.exists(os.path.join(DL, src)):
        urllib.request.urlretrieve(SRC + FILES[src], os.path.join(DL, src))
    font = TTFont(os.path.join(DL, src))
    if location:
        axes = {a.axisTag: (a.minValue, a.maxValue) for a in font['fvar'].axes}
        print(name, 'axes', axes)
        font = instancer.instantiateVariableFont(font, location)
    buf = io.BytesIO(); font.save(buf); data = buf.getvalue()
    cmap = font.getBestCmap(); gs = font.getGlyphSet(); hmtx = font['hmtx']
    upm = font['head'].unitsPerEm; os2 = font['OS/2']
    glyphs = {}
    for ch in chars:
        gname = cmap.get(ord(ch))
        if not gname:
            continue
        pen = SVGPathPen(gs, ntos=lambda v: ('%d' % round(v)))
        gs[gname].draw(pen)
        glyphs[ch] = {'d': pen.getCommands(), 'w': hmtx[gname][0]}
    # Kerning: shape every pair with HarfBuzz and keep the difference from the plain advances.
    hbfont = hb.Font(hb.Face(data))
    def adv(text):
        b = hb.Buffer(); b.add_str(text); b.guess_segment_properties()
        hb.shape(hbfont, b, {'liga': False, 'calt': False})
        return sum(p.x_advance for p in b.glyph_positions)
    # Whole words, shaped: one path per word, in font units with the pen starting at 0.
    order = font.getGlyphOrder()
    shaped = {}
    for word in phrases:
        b = hb.Buffer(); b.add_str(word); b.guess_segment_properties()
        hb.shape(hbfont, b)
        pen = SVGPathPen(gs, ntos=lambda v: ('%d' % round(v)))
        x = 0
        for info, pos in zip(b.glyph_infos, b.glyph_positions):
            gs[order[info.codepoint]].draw(TransformPen(pen, (1, 0, 0, 1, x + pos.x_offset, pos.y_offset)))
            x += pos.x_advance
        shaped[word] = {'d': pen.getCommands(), 'w': x}
    single = {c: adv(c) for c in glyphs}
    kern = {}
    for a in glyphs:
        for b in glyphs:
            k = adv(a + b) - single[a] - single[b]
            if k:
                kern[a + b] = k
    atlas = {'name': name, 'upm': upm, 'ascender': os2.sTypoAscender, 'descender': os2.sTypoDescender,
             'capHeight': getattr(os2, 'sCapHeight', 0), 'xHeight': getattr(os2, 'sxHeight', 0),
             'glyphs': glyphs, 'kern': kern}
    if shaped:
        atlas['phrases'] = shaped
    path = os.path.join(OUT, name + '.json')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(atlas, f, ensure_ascii=False, separators=(',', ':'))
    print(name, len(glyphs), 'glyphs,', len(shaped), 'phrases,', len(kern), 'kern pairs,', os.path.getsize(path) // 1024, 'KB',
          'missing:', ''.join(c for c in chars if c not in glyphs))


ATLASES = {
    'display': lambda: build('bricolage.ttf', 'display', {'wght': 800, 'opsz': 96, 'wdth': 100}),
    'mono': lambda: build('spacemono-regular.ttf', 'mono'),
    'mono-bold': lambda: build('spacemono-bold.ttf', 'mono-bold'),
    'sans': lambda: build('inter.ttf', 'sans', {'wght': 400, 'opsz': 14}),
    'sans-semi': lambda: build('inter.ttf', 'sans-semi', {'wght': 600, 'opsz': 14}),
    'serif': lambda: build('fraunces.ttf', 'serif', {'wght': 650, 'opsz': 72, 'SOFT': 50, 'WONK': 0}),
    'serif-it': lambda: build('fraunces-italic.ttf', 'serif-it', {'wght': 600, 'opsz': 72, 'SOFT': 100, 'WONK': 1}),
    # CloneCount: the signboard, the bill's typewriter, Anek Latin in the weights and widths the site uses, the dot-matrix
    # total, and "copy" in Kannada and Hindi from the top of the signboard.
    'cc-sign': lambda: build('shrikhand.ttf', 'cc-sign'),
    'cc-type': lambda: build('courierprime-regular.ttf', 'cc-type'),
    'cc-type-bold': lambda: build('courierprime-bold.ttf', 'cc-type-bold'),
    'cc-ui': lambda: build('aneklatin.ttf', 'cc-ui', {'wght': 500, 'wdth': 100}),
    'cc-ui-bold': lambda: build('aneklatin.ttf', 'cc-ui-bold', {'wght': 700, 'wdth': 100}),
    'cc-ui-wide': lambda: build('aneklatin.ttf', 'cc-ui-wide', {'wght': 800, 'wdth': 118}),
    'cc-ui-cond': lambda: build('aneklatin.ttf', 'cc-ui-cond', {'wght': 800, 'wdth': 84}),
    'cc-dot': lambda: build('doto.ttf', 'cc-dot', {'wght': 900, 'ROND': 0}),
    'cc-kannada': lambda: build('anekkannada.ttf', 'cc-kannada', {'wght': 700, 'wdth': 100}, phrases=['ನಕಲು'], chars=''),
    'cc-hindi': lambda: build('anekdevanagari.ttf', 'cc-hindi', {'wght': 700, 'wdth': 100}, phrases=['नकल'], chars=''),
}
for key in sys.argv[1:] or ATLASES:
    ATLASES[key]()
