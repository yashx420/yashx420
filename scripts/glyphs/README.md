Glyph outlines used by `../build.mjs` to draw text as shapes.

- `display.json`: Bricolage Grotesque (ExtraBold, opsz 96), SIL Open Font License, see OFL-BricolageGrotesque.txt
- `sans.json`, `sans-semi.json`: Inter (400 / 600, opsz 14), SIL Open Font License, see OFL-Inter.txt
- `serif.json`, `serif-it.json`: Fraunces (Auréa's brand serif), SIL Open Font License, see OFL-Fraunces.txt
- `mono.json`, `mono-bold.json`: Space Mono, SIL Open Font License, see OFL-SpaceMono.txt
- `cc-*.json`: CloneCount's own faces, for its feature card. Shrikhand (`cc-sign`), Courier Prime (`cc-type`, `cc-type-bold`),
  Anek Latin (`cc-ui` 500, `cc-ui-bold` 700, `cc-ui-wide` 800 at 118% width, `cc-ui-cond` 800 at 84% width), Doto (`cc-dot`, 900),
  and Anek Kannada / Anek Devanagari (`cc-kannada`, `cc-hindi`: whole shaped words only). SIL Open Font License, see
  OFL-Shrikhand.txt, OFL-CourierPrime.txt, OFL-Anek.txt and OFL-Doto.txt

Regenerate with `python scripts/make_atlas.py`, or name the atlases to rebuild: `python scripts/make_atlas.py cc-sign cc-type`.
