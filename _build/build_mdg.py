"""Rebuild 'MDG Caracol.xml' from MTS.mts + profile/toolbox XMLs, same layout as EA's MTS wizard.
Usage: python3 build_mdg.py <carpeta> <salida> [version]
The <Icon> block (bitmap) is reused from the existing MDG file in <carpeta>.
If 'Tagged Value Types.xml' exists in <carpeta>, its <TaggedValueTypes> block is added after the toolboxes."""
import sys, re, os
base, out = sys.argv[1], sys.argv[2]
version = sys.argv[3] if len(sys.argv) > 3 else None
rd = lambda fn: open(os.path.join(base, fn), 'rb').read().decode('cp1252')
mts = rd('MTS.mts')
attr = dict(re.findall(r'(\w+)="([^"]*)"', re.search(r'<Technology ([^>]*)/>', mts).group(1)))
if version: attr['version'] = version
prev = rd('MDG Caracol.xml')
icon = re.search(r'<Icon>.*?</Icon>', prev, re.S).group(0)
def body(fn):
    t = re.sub(r'^<\?xml[^>]*\?>\r?\n', '', rd(fn))
    return t.rstrip('\r\n')
def files(tag):
    return re.search(r'<%s directory="[^"]*" files="([^"]*)"' % tag, mts).group(1).split(',')
x = ("<?xml  version='1.0' encoding='windows-1252' ?>\r\n"
     '<MDG.Technology version="1.0"><Documentation id="%s" name="%s" version="%s" notes="%s" supportURI="%s"/>'
     % (attr['id'], attr['name'], attr['version'], attr['notes'], attr['supportURI']))
x += icon
x += '<UMLProfiles>' + ''.join(body(f) for f in files('Profiles')) + '</UMLProfiles>'
x += '<DiagramProfile>' + ''.join(body(f) for f in files('DiagramProfile')) + '</DiagramProfile>'
x += '<UIToolboxes>' + ''.join(body(f) for f in files('UIToolboxes')) + '</UIToolboxes>'
if os.path.exists(os.path.join(base, 'Tagged Value Types.xml')):
    x += body('Tagged Value Types.xml')   # <TaggedValueTypes><RefData>... (tipos de tagged value del modelo)
x += '</MDG.Technology>'
open(out, 'wb').write(x.encode('cp1252'))
print('ok', out, len(x))
