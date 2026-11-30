//!OPTION COUNT = 1

/*
 * Script Name: Generar diagrama de trazabilidad
 * Author: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Descripcion:
 *   Se ejecuta (clic derecho > Specialize > Scripts) sobre una Aplicacion (paquete con
 *   estereotipo "Aplicacion") o sobre un Servidor (elemento con estereotipo "Servidor").
 *   Crea dentro del objeto un diagrama "Trazabilidad - <nombre>" con tres columnas:
 *     1. El objeto.
 *     2. Los elementos conectados al objeto (primer nivel).
 *     3. Los elementos conectados a los de la columna 2 (segundo nivel).
 *   Solo se usan conectores reales del modelo, asi que todo lo que aparece en las columnas
 *   queda unido por una linea. Si el diagrama ya existe, lo borra y lo vuelve a generar.
 *
 *   - Un Servicio (interfaz) incrustado en un Nodo Servicio se dibuja sobre el borde de su
 *     Nodo Servicio. Solo se dibujan las interfaces que participan en la trazabilidad, y el
 *     nodo se agranda verticalmente para repartirlas sin que queden montadas.
 *   - Relacion por diagramas de despliegue (no es un conector): se muestra en un recuadro
 *     aparte, sin lineas. Servidor: "Aparece en el despliegue de" (aplicaciones).
 *     Aplicacion: "Servidores en su despliegue".
 */

// ---------------- Configuracion ----------------
var ESTEREOTIPO_APLICACION = "Aplicación";
var ESTEREOTIPO_SERVIDOR = "Servidor";
var PREFIJO_DIAGRAMA = "Trazabilidad - ";
var TIPO_DIAGRAMA_MDG = "Caracol::Diagrama General Caracol";
var ALIAS_GENERADO = "Trazabilidad (generado)";

// Paquetes cuyo contenido nunca se muestra (Metamodelo, Sandbox y cualquier "Plantillas")
var PAQUETES_EXCLUIDOS = {
    "{C64E9B1E-8907-4b1f-B2F5-EDC25B765C6C}": true,  // Metamodelo
    "{1514A859-197C-4785-AE3A-953E39A984F2}": true   // Sandbox
};
var NOMBRES_PAQUETES_EXCLUIDOS = { "plantillas": true };

// Tipos de elemento que no se dibujan
var TIPOS_IGNORADOS = {
    "Note": true, "Text": true, "Boundary": true, "Constraint": true,
    "ProxyConnector": true, "ExpansionRegion": true, "InteractionFragment": true
};
var CONECTORES_IGNORADOS = { "NoteLink": true };

// Orden de grupos dentro de cada columna
var ORDEN_ESTEREOTIPOS = ["Aplicación", "Nodo Servicio Nube", "Nodo Servicio", "Servicio",
    "Componente", "Servidor", "Base de datos"];

// Geometria
var ALTO = 60, ANCHO_MIN = 150, ANCHO_MAX = 280, SEP_Y = 30, SEP_X = 230;
var PASO_IF = 40, TAM_IF = 16;          // separacion y tamanno de las interfaces incrustadas
var X0 = 40, Y0 = 110, TAMANO_LOTE = 300;
var ALTO_GRUPO_ITEM = 50, SEP_GRUPO = 12;

var otPackage = 5, otElement = 4;

// ---------------- Utilidades ----------------
function out(msg) { Session.Output(msg); }

function sql(q) {
    var xml = Repository.SQLQuery(q);
    var doc = new ActiveXObject("MSXML2.DOMDocument.6.0");
    doc.async = false;
    doc.loadXML(xml);
    var rows = doc.getElementsByTagName("Row");
    var res = [];
    for (var i = 0; i < rows.length; i++) {
        var r = {};
        var cs = rows.item(i).childNodes;
        for (var j = 0; j < cs.length; j++) {
            var c = cs.item(j);
            if (c.nodeType == 1) r[c.nodeName.toLowerCase()] = c.text;
        }
        res.push(r);
    }
    return res;
}

// Ejecuta la consulta en lotes; plantilla con {IDS}
function sqlLotes(plantilla, ids) {
    var res = [];
    for (var i = 0; i < ids.length; i += TAMANO_LOTE) {
        var lote = ids.slice(i, i + TAMANO_LOTE).join(",");
        var filas = sql(plantilla.replace(/\{IDS\}/g, lote));
        for (var j = 0; j < filas.length; j++) res.push(filas[j]);
    }
    return res;
}

function claves(mapa) { var r = []; for (var k in mapa) if (mapa.hasOwnProperty(k)) r.push(k); return r; }

function fechaHoy() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return p(d.getDate()) + "/" + p(d.getMonth() + 1) + "/" + d.getFullYear() + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

// ---------------- Estructura de paquetes ----------------
var PKG = {};        // id -> {parent, name, guid, oid, st}
var APP_DE_PKG = {}; // cache id -> object id de la aplicacion que lo contiene ("" si ninguna)
var EXCL_DE_PKG = {};
var HIJOS = null;

function cargarPaquetes() {
    var filas = sql("SELECT t_package.Package_ID AS pid, t_package.Parent_ID AS par, t_package.Name AS pname, t_package.ea_guid AS pguid, " +
        "t_object.Object_ID AS oid, t_object.Stereotype AS st FROM t_package LEFT JOIN t_object ON t_object.ea_guid = t_package.ea_guid");
    for (var i = 0; i < filas.length; i++) {
        var f = filas[i];
        PKG[f.pid] = { parent: f.par, name: f.pname, guid: f.pguid, oid: f.oid || "", st: f.st || "" };
    }
}

function appDePaquete(pid) {
    if (APP_DE_PKG.hasOwnProperty(pid)) return APP_DE_PKG[pid];
    var r = "", p = pid, guard = 0;
    while (p && PKG[p] && guard++ < 100) {
        if (PKG[p].st == ESTEREOTIPO_APLICACION) { r = PKG[p].oid; break; }
        p = PKG[p].parent;
    }
    APP_DE_PKG[pid] = r;
    return r;
}

function paqueteExcluido(pid) {
    if (EXCL_DE_PKG.hasOwnProperty(pid)) return EXCL_DE_PKG[pid];
    var r = false, p = pid, guard = 0;
    while (p && PKG[p] && guard++ < 100) {
        if (PAQUETES_EXCLUIDOS[PKG[p].guid] || NOMBRES_PAQUETES_EXCLUIDOS[(PKG[p].name || "").toLowerCase()]) { r = true; break; }
        p = PKG[p].parent;
    }
    EXCL_DE_PKG[pid] = r;
    return r;
}

// Paquete de una aplicacion (object id) y todos sus subpaquetes
function paquetesDeApp(appOid) {
    var raiz = null;
    for (var id in PKG) if (PKG.hasOwnProperty(id) && PKG[id].oid == appOid) { raiz = id; break; }
    var lista = [];
    if (!raiz) return lista;
    if (!HIJOS) {
        HIJOS = {};
        for (var k in PKG) if (PKG.hasOwnProperty(k)) {
            if (!HIJOS[PKG[k].parent]) HIJOS[PKG[k].parent] = [];
            HIJOS[PKG[k].parent].push(k);
        }
    }
    var pila = [raiz];
    while (pila.length) {
        var x = pila.pop();
        lista.push(x);
        var hs = HIJOS[x] || [];
        for (var i = 0; i < hs.length; i++) pila.push(hs[i]);
    }
    return lista;
}

// ---------------- Informacion de elementos ----------------
var OBJ = {}; // id -> {name, type, st, pkg, par}
function cargarObjetos(ids) {
    var faltan = [];
    for (var i = 0; i < ids.length; i++) if (!OBJ[ids[i]]) faltan.push(ids[i]);
    var guard = 0;
    while (faltan.length && guard++ < 10) {
        var filas = sqlLotes("SELECT Object_ID AS oid, Name AS nm, Object_Type AS ot, Stereotype AS st, Package_ID AS pk, ParentID AS par " +
            "FROM t_object WHERE Object_ID IN ({IDS})", faltan);
        var padres = {};
        for (var j = 0; j < filas.length; j++) {
            var f = filas[j];
            var par = (f.par && f.par != "0") ? f.par : "";
            OBJ[f.oid] = { name: f.nm, type: f.ot, st: f.st || "", pkg: f.pk, par: par };
            if (par && !OBJ[par]) padres[par] = true;
        }
        faltan = claves(padres); // tambien se cargan los contenedores
    }
}

function esAplicacion(oid) { return OBJ[oid] && OBJ[oid].type == "Package" && OBJ[oid].st == ESTEREOTIPO_APLICACION; }
function esServidor(oid) { return OBJ[oid] && OBJ[oid].st == ESTEREOTIPO_SERVIDOR; }
function esIncrustado(oid) { return OBJ[oid] && OBJ[oid].par && OBJ[OBJ[oid].par]; }

// Elemento que se dibuja en la columna (el contenedor, si el elemento esta incrustado)
function contenedor(oid) {
    var guard = 0;
    while (esIncrustado(oid) && guard++ < 20) oid = OBJ[oid].par;
    return oid;
}

function visible(oid) {
    var o = OBJ[oid];
    if (!o) return false;
    if (paqueteExcluido(o.pkg)) return false;
    if (TIPOS_IGNORADOS[o.type]) return false;
    if (o.type == "Package" && !esAplicacion(oid)) return false;
    return true;
}

// ---------------- Relaciones por conectores (en lote) ----------------
// Devuelve una lista de aristas {de: nodo, a: nodo, finDe: elemento real, finA: elemento real}
function conectados(nodos) {
    var miembroDe = {}, miembros = [], i;
    for (i = 0; i < nodos.length; i++) { miembroDe[nodos[i]] = nodos[i]; miembros.push(nodos[i]); }

    // Elementos incrustados en los nodos (p. ej. los Servicios de un Nodo Servicio)
    var nivel = [];
    for (i = 0; i < nodos.length; i++) if (!esAplicacion(nodos[i])) nivel.push(nodos[i]);
    for (var prof = 0; prof < 3 && nivel.length; prof++) {
        var hijos = sqlLotes("SELECT Object_ID AS oid, ParentID AS par FROM t_object WHERE ParentID IN ({IDS})", nivel);
        nivel = [];
        for (i = 0; i < hijos.length; i++) {
            if (!miembroDe[hijos[i].oid]) { miembroDe[hijos[i].oid] = miembroDe[hijos[i].par]; miembros.push(hijos[i].oid); nivel.push(hijos[i].oid); }
        }
    }

    var cons = sqlLotes("SELECT Connector_Type AS ct, Start_Object_ID AS s, End_Object_ID AS e FROM t_connector " +
        "WHERE Start_Object_ID IN ({IDS}) OR End_Object_ID IN ({IDS})", miembros);
    var crudas = [], otros = {};
    for (i = 0; i < cons.length; i++) {
        var c = cons[i];
        if (CONECTORES_IGNORADOS[c.ct] || c.s == c.e) continue;
        if (miembroDe[c.s] && !(miembroDe[c.e] == miembroDe[c.s])) { crudas.push([miembroDe[c.s], c.s, c.e]); otros[c.e] = true; }
        if (miembroDe[c.e] && !(miembroDe[c.s] == miembroDe[c.e])) { crudas.push([miembroDe[c.e], c.e, c.s]); otros[c.s] = true; }
    }
    cargarObjetos(claves(otros));
    var aristas = [];
    for (i = 0; i < crudas.length; i++) {
        var otro = contenedor(crudas[i][2]);
        if (!visible(otro)) continue;
        aristas.push({ de: crudas[i][0], a: otro, finDe: crudas[i][1], finA: crudas[i][2] });
    }
    return aristas;
}

// ---------------- Relaciones por diagramas de despliegue (sin conector) ----------------
// Servidor -> aplicaciones en cuyos diagramas aparece
function appsQueDespliegan(srv) {
    var ds = sql("SELECT t_diagram.Package_ID AS pk, t_diagram.Name AS dn FROM t_diagramobjects " +
        "INNER JOIN t_diagram ON t_diagram.Diagram_ID = t_diagramobjects.Diagram_ID WHERE t_diagramobjects.Object_ID = " + srv);
    var r = {};
    for (var i = 0; i < ds.length; i++) {
        if ((ds[i].dn || "").indexOf(PREFIJO_DIAGRAMA) == 0) continue;
        var app = appDePaquete(ds[i].pk);
        if (app && !paqueteExcluido(ds[i].pk)) r[app] = true;
    }
    var l = claves(r);
    cargarObjetos(l);
    return l;
}

// Aplicacion -> servidores que aparecen en sus diagramas
function servidoresDeApp(app) {
    var pk = paquetesDeApp(app);
    if (!pk.length) return [];
    var dobj = sqlLotes("SELECT t_diagramobjects.Object_ID AS oid, t_diagram.Name AS dn FROM t_diagramobjects " +
        "INNER JOIN t_diagram ON t_diagram.Diagram_ID = t_diagramobjects.Diagram_ID WHERE t_diagram.Package_ID IN ({IDS})", pk);
    var cand = {};
    for (var i = 0; i < dobj.length; i++) if ((dobj[i].dn || "").indexOf(PREFIJO_DIAGRAMA) != 0) cand[dobj[i].oid] = true;
    var ids = claves(cand);
    cargarObjetos(ids);
    var r = [];
    for (i = 0; i < ids.length; i++) if (esServidor(ids[i]) && visible(ids[i]) && !esIncrustado(ids[i])) r.push(ids[i]);
    return r;
}

// ---------------- Layout ----------------
function rangoEstereotipo(oid) {
    var st = OBJ[oid] ? OBJ[oid].st : "";
    for (var i = 0; i < ORDEN_ESTEREOTIPOS.length; i++) if (ORDEN_ESTEREOTIPOS[i] == st) return i;
    return ORDEN_ESTEREOTIPOS.length;
}
function nombre(oid) { return OBJ[oid] ? (OBJ[oid].name || "") : ""; }
function anchoDe(oid) {
    var w = nombre(oid).length * 7 + 50;
    return Math.max(ANCHO_MIN, Math.min(ANCHO_MAX, w));
}
function compararGrupo(a, b) {
    var d = rangoEstereotipo(a) - rangoEstereotipo(b);
    if (d) return d;
    var na = nombre(a).toLowerCase(), nb = nombre(b).toLowerCase();
    return na < nb ? -1 : (na > nb ? 1 : 0);
}

// Coloca la lista (ya ordenada) lo mas cerca posible de su centro ideal, sin solapes:
// agrupa en bloques los que chocan y centra cada bloque en el promedio. Alturas variables.
function ubicar(lista, ideal, alto, y0) {
    var bloques = [], i, k;
    for (i = 0; i < lista.length; i++) {
        var h = alto[lista[i]];
        var b = { ini: i, n: 1, largo: h + SEP_Y, suma: ideal[lista[i]] - h / 2 };
        b.top = Math.max(y0, b.suma);
        bloques.push(b);
        while (bloques.length > 1) {
            var ult = bloques[bloques.length - 1], ant = bloques[bloques.length - 2];
            if (ult.top >= ant.top + ant.largo) break;
            ant.suma += ult.suma - ult.n * ant.largo;
            ant.n += ult.n;
            ant.largo += ult.largo;
            ant.top = Math.max(y0, ant.suma / ant.n);
            bloques.pop();
        }
    }
    var pos = {};
    for (i = 0; i < bloques.length; i++) {
        var y = bloques[i].top;
        for (k = 0; k < bloques[i].n; k++) {
            var id = lista[bloques[i].ini + k];
            pos[id] = Math.round(y);
            y += alto[id] + SEP_Y;
        }
    }
    return pos;
}

// ---------------- Diagrama ----------------
function borrarDiagramasPrevios(coleccion, nombreObjeto, idsGenerados) {
    var borrados = 0;
    for (var i = coleccion.Count - 1; i >= 0; i--) {
        var d = coleccion.GetAt(i);
        var n = (d.Name || "").toLowerCase();
        if (n.indexOf("trazabilidad -") == 0 && n.indexOf(nombreObjeto.toLowerCase()) >= 0) {
            // notas y recuadros que este script creo en el diagrama
            var gen = sql("SELECT t_object.Object_ID AS oid FROM t_diagramobjects INNER JOIN t_object ON t_object.Object_ID = t_diagramobjects.Object_ID " +
                "WHERE t_diagramobjects.Diagram_ID = " + d.DiagramID + " AND (t_object.Alias = '" + ALIAS_GENERADO + "' OR " +
                "(t_object.Object_Type = 'Note' AND t_object.Note LIKE 'Diagrama de trazabilidad generado%'))");
            for (var k = 0; k < gen.length; k++) idsGenerados.push(gen[k].oid);
            try { Repository.CloseDiagram(d.DiagramID); } catch (e) { }
            coleccion.DeleteAt(i, false);
            borrados++;
        }
    }
    coleccion.Refresh();
    return borrados;
}

function borrarElementos(ids) {
    for (var i = 0; i < ids.length; i++) {
        var el = Repository.GetElementByID(parseInt(ids[i], 10));
        if (!el) continue;
        var col = el.ParentID ? Repository.GetElementByID(el.ParentID).Elements : Repository.GetPackageByID(el.PackageID).Elements;
        for (var j = col.Count - 1; j >= 0; j--) {
            if (col.GetAt(j).ElementID == el.ElementID) { col.DeleteAt(j, false); break; }
        }
        col.Refresh();
    }
}

function agregarObjeto(diag, id, l, t, r, b) {
    var o = diag.DiagramObjects.AddNew("l=" + Math.round(l) + ";r=" + Math.round(r) + ";t=" + Math.round(t) + ";b=" + Math.round(b) + ";", "");
    o.ElementID = parseInt(id, 10);
    o.Update();
    return o;
}

function nuevoElemento(raizEl, esApp, raizPkg, nombreEl, tipo) {
    var el;
    if (esApp) el = raizPkg.Elements.AddNew(nombreEl, tipo);
    else el = raizEl.Elements.AddNew(nombreEl, tipo); // queda dentro del servidor en el navegador
    el.Alias = ALIAS_GENERADO;
    el.Update();
    return el;
}

function OnProjectBrowserScript() {
    Repository.EnsureOutputVisible("Script");
    Repository.ClearOutput("Script");

    // 1. Objeto seleccionado
    var tipo = Repository.GetTreeSelectedItemType();
    var raizEl = null, raizPkg = null;
    if (tipo == otPackage) {
        raizPkg = Repository.GetTreeSelectedPackage();
        raizEl = raizPkg ? raizPkg.Element : null;
    } else if (tipo == otElement) {
        raizEl = Repository.GetTreeSelectedObject();
        if (raizEl && raizEl.Type == "Package") raizPkg = Repository.GetPackageByGuid(raizEl.ElementGUID);
    }
    var st = raizEl ? raizEl.Stereotype : "";
    var esApp = raizPkg != null && st == ESTEREOTIPO_APLICACION;
    var esSrv = raizPkg == null && raizEl != null && st == ESTEREOTIPO_SERVIDOR;
    if (!esApp && !esSrv) {
        Session.Prompt("Este script solo se ejecuta sobre una Aplicación (paquete con estereotipo '" + ESTEREOTIPO_APLICACION +
            "') o sobre un Servidor (estereotipo '" + ESTEREOTIPO_SERVIDOR + "').\n\nEl objeto seleccionado " +
            (raizEl ? "'" + raizEl.Name + "' tiene estereotipo '" + st + "'" : "no es válido") + ". No se ejecutará.", 1);
        return;
    }

    var nombreObj = raizEl.Name;
    var raiz = "" + raizEl.ElementID;
    out(">>> Trazabilidad de " + (esApp ? "la aplicación" : "el servidor") + " '" + nombreObj + "'");

    // 2. Relaciones
    cargarPaquetes();
    cargarObjetos([raiz]);
    var i, j, k;

    var usados = {};          // nodo -> {interfaz incrustada: "izq"|"der"}
    function usarInterfaz(nodo, el, lado) {
        if (el == nodo) return;
        if (!usados[nodo]) usados[nodo] = {};
        if (!usados[nodo][el]) usados[nodo][el] = lado;
    }

    var a1 = conectados([raiz]);
    var enCol2 = {}, col2 = [];
    for (i = 0; i < a1.length; i++) {
        var n2 = a1[i].a;
        if (n2 == raiz) continue;
        if (!enCol2[n2]) { enCol2[n2] = true; col2.push(n2); }
        usarInterfaz(raiz, a1[i].finDe, "der");
        usarInterfaz(n2, a1[i].finA, "izq");
    }
    out("Relaciones de primer nivel: " + col2.length);

    var padres3 = {}, hijos2 = {}, col3 = [];
    var a2 = col2.length ? conectados(col2) : [];
    for (i = 0; i < col2.length; i++) hijos2[col2[i]] = [];
    for (i = 0; i < a2.length; i++) {
        var p = a2[i].de, h = a2[i].a;
        if (h == raiz || enCol2[h]) continue;
        if (!padres3[h]) { padres3[h] = []; col3.push(h); }
        var ya = false;
        for (k = 0; k < padres3[h].length; k++) if (padres3[h][k] == p) ya = true;
        if (!ya) { padres3[h].push(p); hijos2[p].push(h); }
        usarInterfaz(p, a2[i].finDe, "der");
        usarInterfaz(h, a2[i].finA, "izq");
    }
    out("Relaciones de segundo nivel: " + col3.length);

    // Relacion por despliegue (sin conector), en recuadro aparte
    var grupo = esSrv ? appsQueDespliegan(raiz) : servidoresDeApp(raiz);
    var grupoFiltrado = [];
    for (i = 0; i < grupo.length; i++) if (grupo[i] != raiz && !enCol2[grupo[i]]) grupoFiltrado.push(grupo[i]);
    grupo = grupoFiltrado;
    grupo.sort(compararGrupo);
    var tituloGrupo = esSrv ? "Aparece en el despliegue de" : "Servidores en su despliegue";
    out(tituloGrupo + ": " + grupo.length);

    // 3. Tamannos: los nodos con interfaces incrustadas se agrandan verticalmente
    var alto = {}, todos = [raiz].concat(col2).concat(col3);
    for (i = 0; i < todos.length; i++) {
        var u = usados[todos[i]] || {}, izq = 0, der = 0;
        for (var e in u) if (u.hasOwnProperty(e)) { if (u[e] == "izq") izq++; else der++; }
        alto[todos[i]] = Math.max(ALTO, Math.max(izq, der) * PASO_IF + 20);
    }

    // 4. Posiciones (baricentros para reducir cruces)
    col2.sort(compararGrupo);
    var ideal = {}, y = Y0, pos2, pos3 = {};
    for (i = 0; i < col2.length; i++) { ideal[col2[i]] = y + alto[col2[i]] / 2; y += alto[col2[i]] + SEP_Y; }
    pos2 = ubicar(col2, ideal, alto, Y0);
    for (var it = 0; it < 3; it++) {
        var bary = {};
        for (i = 0; i < col3.length; i++) {
            var ps = padres3[col3[i]], s = 0;
            for (j = 0; j < ps.length; j++) s += pos2[ps[j]] + alto[ps[j]] / 2;
            bary[col3[i]] = s / ps.length;
        }
        col3.sort(function (a, b) { return (bary[a] - bary[b]) || compararGrupo(a, b); });
        pos3 = ubicar(col3, bary, alto, Y0);
        var ideal2 = {};
        for (i = 0; i < col2.length; i++) {
            var hs = hijos2[col2[i]], t = 0;
            for (j = 0; j < hs.length; j++) t += pos3[hs[j]] + alto[hs[j]] / 2;
            ideal2[col2[i]] = hs.length ? t / hs.length : pos2[col2[i]] + alto[col2[i]] / 2;
        }
        pos2 = ubicar(col2, ideal2, alto, Y0);
    }

    var w1 = anchoDe(raiz), w2 = ANCHO_MIN;
    for (i = 0; i < col2.length; i++) w2 = Math.max(w2, anchoDe(col2[i]));
    for (i = 0; i < grupo.length; i++) w2 = Math.max(w2, anchoDe(grupo[i]) + 40);
    var x1 = X0, x2 = x1 + w1 + SEP_X, x3 = x2 + w2 + SEP_X;

    var fin2 = Y0;
    for (i = 0; i < col2.length; i++) fin2 = Math.max(fin2, pos2[col2[i]] + alto[col2[i]]);
    var yRaiz;
    if (col2.length) {
        var primero = pos2[col2[0]], ultimo = pos2[col2[col2.length - 1]] + alto[col2[col2.length - 1]];
        yRaiz = Math.round((primero + ultimo) / 2 - alto[raiz] / 2);
    } else yRaiz = Y0;

    // 5. Borrar el diagrama anterior (si existe) y crear uno nuevo
    var duenno = esApp ? raizPkg.Diagrams : raizEl.Diagrams;
    var generadosViejos = [];
    var borrados = borrarDiagramasPrevios(duenno, nombreObj, generadosViejos);
    if (borrados) { borrarElementos(generadosViejos); out("Diagrama anterior borrado; se vuelve a generar."); }

    var diag = duenno.AddNew(PREFIJO_DIAGRAMA + nombreObj, "Logical");
    diag.Update();
    var sx = diag.StyleEx || "";
    if (sx.indexOf("MDGDgm=") < 0) diag.StyleEx = sx + "MDGDgm=" + TIPO_DIAGRAMA_MDG + ";";
    var fecha = fechaHoy();
    diag.Notes = "Diagrama de trazabilidad generado automáticamente el " + fecha + ". " +
        "Columna 1: " + nombreObj + ". Columna 2: elementos conectados. Columna 3: elementos conectados a los de la columna 2. " +
        "Para actualizarlo, vuelva a ejecutar el script 'Generar diagrama de trazabilidad'.";
    diag.Update();

    // Nota con la fecha
    var nota = nuevoElemento(raizEl, esApp, raizPkg, "", "Note");
    nota.Notes = "Diagrama de trazabilidad generado el " + fecha + " por " + Repository.GetCurrentLoginUser(false) +
        ".\r\nRefleja las relaciones a esa fecha. Para actualizarlo, vuelva a ejecutar el script sobre '" + nombreObj + "'.";
    nota.Update();
    agregarObjeto(diag, nota.ElementID, X0, 20, X0 + 560, 70);

    // 6. Elementos y sus interfaces incrustadas
    var colocados = 0;
    function colocar(id, x, yTop, w) {
        agregarObjeto(diag, id, x, yTop, x + w, yTop + alto[id]);
        colocados++;
        var u = usados[id];
        if (!u) return;
        var lados = { izq: [], der: [] };
        for (var e in u) if (u.hasOwnProperty(e)) lados[u[e]].push(e);
        for (var lado in lados) {
            var l = lados[lado];
            l.sort(function (a, b) { return nombre(a) < nombre(b) ? -1 : (nombre(a) > nombre(b) ? 1 : 0); });
            var paso = alto[id] / (l.length + 1);       // reparto uniforme sobre el borde
            var bx = lado == "izq" ? x : x + w;
            for (var q = 0; q < l.length; q++) {
                var cy = yTop + paso * (q + 1);
                agregarObjeto(diag, l[q], bx - TAM_IF / 2, cy - TAM_IF / 2, bx + TAM_IF / 2, cy + TAM_IF / 2);
            }
        }
    }
    colocar(raiz, x1, yRaiz, w1);
    for (i = 0; i < col2.length; i++) colocar(col2[i], x2, pos2[col2[i]], anchoDe(col2[i]));
    for (i = 0; i < col3.length; i++) colocar(col3[i], x3, pos3[col3[i]], anchoDe(col3[i]));

    // 7. Recuadro aparte con la relacion por despliegue (sin lineas)
    if (grupo.length) {
        var gTop = (col2.length ? fin2 : Y0) + 60;
        if (!col2.length) gTop = Math.max(gTop, yRaiz + alto[raiz] + 60);
        var gH = 40 + grupo.length * (ALTO_GRUPO_ITEM + SEP_GRUPO);
        var caja = nuevoElemento(raizEl, esApp, raizPkg, tituloGrupo, "Boundary");
        caja.Notes = "Relación tomada de los diagramas de despliegue (no hay conector en el modelo).";
        caja.Update();
        agregarObjeto(diag, caja.ElementID, x2 - 20, gTop, x2 + w2 + 20, gTop + gH);
        var yy = gTop + 35;
        for (i = 0; i < grupo.length; i++) {
            agregarObjeto(diag, grupo[i], x2, yy, x2 + anchoDe(grupo[i]), yy + ALTO_GRUPO_ITEM);
            yy += ALTO_GRUPO_ITEM + SEP_GRUPO;
        }
    }

    diag.DiagramObjects.Refresh();
    duenno.Refresh();
    Repository.RefreshModelView(esApp ? raizPkg.PackageID : raizEl.PackageID);
    Repository.OpenDiagram(diag.DiagramID);
    out(">>> Listo: '" + diag.Name + "' con " + colocados + " elementos conectados y " + grupo.length + " en el recuadro de despliegue.");
}

OnProjectBrowserScript();
