"""Rebuild decks/data/index.json from every deck file in decks/data/. Run: python3 decks/build-index.py

Each entry carries `track`, the Training Directory card it shows on (programs.html, the topics table's key),
and `pptx`, whether decks/pptx/<slug>.pptx exists (built by decks/build-pptx.js) for the Download PowerPoint button.
A deck can name its card itself with "track" in its JSON; otherwise its course is looked up in TRACKS."""
import json, pathlib
here = pathlib.Path(__file__).parent
d = here / 'data'
TRACKS = {
    'foundational': 'STANDARD TRAINING', 'standard': 'STANDARD TRAINING', 'legal va foundational': 'STANDARD TRAINING',
    'lien negotiator': 'LIEN NEGOTIATION', 'lien negotiation': 'LIEN NEGOTIATION',
    'lien verification': 'LIEN VERIFICATION',
    'medsum': 'MEDSUM AND DEMAND', 'medsum and demand': 'MEDSUM AND DEMAND', 'medsum & demand': 'MEDSUM AND DEMAND',
    'case management': 'CM TRAINING', 'cm': 'CM TRAINING',
    'property damage': 'PROPERTY DAMAGE', 'pd claims': 'PROPERTY DAMAGE',
    'health subro': 'HEALTH SUBRO', 'closing specialist': 'SETTLEMENTS CLOSING', 'settlements closing': 'SETTLEMENTS CLOSING',
    'litigation': 'LITIGATION', 'mass tort': 'MASS TORT', 'business law': 'BUSINESS LAW', 'estate planning': 'ESTATE PLANNING',
    'family law': 'FAMILY LAW', 'immigration law': 'IMMIGRATION LAW', 'intellectual property law': 'INTELLECTUAL PROPERTY LAW',
    'real estate law': 'REAL ESTATE LAW', 'ea / pa': 'EA  PA TRAINING-OUTSOURCED MANP', 'ea pa': 'EA  PA TRAINING-OUTSOURCED MANP',
    'executive assistant': 'EA  PA TRAINING-OUTSOURCED MANP', 'communication mastery': 'FREE UPSKILL PROGRAMS',
    'client matching': 'CLIENT INTERVIEW PREP', 'intellectual property': 'INTELLECTUAL PROPERTY LAW', 'immigration': 'IMMIGRATION LAW',
    'real estate': 'REAL ESTATE LAW', 'medsum & demand': 'MEDSUM AND DEMAND', 'ea/pa': 'EA  PA TRAINING-OUTSOURCED MANP', 'client interview prep': 'CLIENT INTERVIEW PREP',
}
out = []
for f in sorted(d.glob('*.json')):
    if f.name == 'index.json':
        continue
    j = json.loads(f.read_text(encoding='utf-8'))
    course = j.get('course', 'Other')
    out.append({'slug': f.stem, 'title': j['title'], 'course': course, 'slides': len(j['slides']),
                'track': j.get('track') or TRACKS.get(course.strip().lower(), ''),
                'pptx': (here / 'pptx' / (f.stem + '.pptx')).exists()})
(d / 'index.json').write_text(json.dumps(out, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
print(len(out), 'decks;', sum(1 for o in out if not o['track']), 'with no track card')
