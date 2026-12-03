"""Rebuild decks/data/index.json from every deck file in decks/data/. Run: python3 decks/build-index.py"""
import json, pathlib
d = pathlib.Path(__file__).parent / 'data'
out = []
for f in sorted(d.glob('*.json')):
    if f.name == 'index.json':
        continue
    j = json.loads(f.read_text(encoding='utf-8'))
    out.append({'slug': f.stem, 'title': j['title'], 'course': j.get('course', 'Other'), 'slides': len(j['slides'])})
(d / 'index.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print(len(out), 'decks')
