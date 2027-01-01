#!/usr/bin/env python3
"""Run after changing any file:  python3 tools/release.py
Raises the version number and rewrites sw.js, which is how installed copies find out that there is something new.
python3 tools/release.py --check  only says whether sw.js matches the files."""
import hashlib, json, pathlib, re, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
def files():
    out = ['index.html', 'manifest.webmanifest', *(p.relative_to(ROOT).as_posix() for d, k in (('.', 'icon*.*'), ('js', '*.js'), ('textures', '*.jpg')) for p in (ROOT / d).glob(k))]
    return {f: hashlib.sha256((ROOT / f).read_bytes()).hexdigest()[:16] for f in sorted(out)}
def worker(n, f): return (ROOT / 'sw.template.js').read_text().replace('/*VERSION*/', str(n)).replace('/*FILES*/', json.dumps(f, indent=1), 1)
v = ROOT / 'js/version.js'; n = int(re.search(r"'(\d+)'", v.read_text())[1]); sw = ROOT / 'sw.js'; now = sw.read_text() if sw.exists() else ''
same = now == worker(n, files())
if '--check' in sys.argv: print('sw.js matches version', n) if same else sys.exit('Files changed since version %d. Run tools/release.py.' % n)
elif same: print('Nothing changed since version', n)
else:
    if now: n += 1
    v.write_text("// Written by tools/release.py.\nconst VERSION = '%d'\n" % n); sw.write_text(worker(n, files())); print('Version', n, 'is ready. Commit and push it.')
