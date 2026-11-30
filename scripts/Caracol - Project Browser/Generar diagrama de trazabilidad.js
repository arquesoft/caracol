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
 *     2. Lo que esta relacionado con el objeto (primer nivel).
 *     3. Lo que esta relacionado con los de la columna 2 (segundo nivel).
 *   Si el diagrama ya existe, lo borra y lo vuelve a generar con la informacion actual.
 *
 *   Que se considera "relacionado":
 *     - Cualquier conector del objeto (excepto enlaces a notas).
 *     - Aplicacion: tambien los conectores de los elementos que estan DENTRO de la aplicacion
 *       (componentes, etc.) hacia afuera, y los Servidores / Bases de datos / servicios que
 *       aparecen en sus diagramas (p. ej. el diagrama de despliegue).
 *     - Servidor: tambien las aplicaciones en cuyos diagramas (p. ej. despliegue) aparece.
 *     - Todo elemento que vive dentro de una aplicacion se muestra como la aplicacion.
 *     - Un elemento incrustado en otro (p. ej. un Servicio dentro de su Nodo Servicio) se
 *       muestra como su contenedor, y los conectores de los incrustados cuentan para el contenedor.
 *   Los diagramas que empiezan por "Trazabilidad - " no cuentan como relacion.
 */

// ---------------- Configuracion ----------------
var ESTEREOTIPO_APLICACION = "Aplicación";
var ESTEREOTIPO_SERVIDOR = "Servidor";
var PREFIJO_DIAGRAMA = "Trazabilidad - ";
var TIPO_DIAGRAMA_MDG = "Caracol::Diagrama General Caracol";

// Paquetes cuyo contenido nunca se muestra (Metamodelo, Plantillas, Sandbox)
var PAQUETES_EXCLUIDOS = {
    "{C64E9B1E-8907-4b1f-B2F5-EDC25B765C6C}": true,  // Metamodelo
    "{1514A859-197C-4785-AE3A-953E39A984F2}": true   // Sandbox
};
var NOMBRES_PAQUETES_EXCLUIDOS = { "plantillas": true };

// Estereotipos que cuentan cuando aparecen en un diagrama de la aplicacion
var ESTEREOTIPOS_EN_DIAGRAMAS = {
    "Servidor": true, "Base de datos": true, "Nodo Servicio": true,
    "Nodo Servicio Nube": true, "Servicio": true, "Aplicación": true
};

// Tipos de elemento que no se dibujan
var TIPOS_IGNORADOS = {
    "Note": true, "Text": true, "Boundary": true, "Constraint": true,
    "ProxyConnector": true, "Port": true, "ExpansionRegion": true, "InteractionFragment": true
};
var CONECTORES_IGNORADOS = { "NoteLink": true };

// Orden de grupos dentro de cada columna
var ORDEN_ESTEREOTIPOS = ["Aplicación", "Nodo Servicio Nube", "Nodo Servicio", "Servicio",
    "Componente", "Servidor", "Base de datos"];

// Geometria
var ALTO = 60, ANCHO_MIN = 150, ANCHO_MAX = 280, SEP_Y = 24, SEP_X = 170;
var X0 = 40, Y0 = 110, TAMANO_LOTE = 300;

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
var PKG = {};      // id -> {parent, name, guid, oid, st}
var APP_DE_PKG = {}; // cache id -> object id de la aplicacion que lo contiene ("" si ninguna)
var EXCL_DE_PKG = {};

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
var PKG_DE_APP = {};
var HIJOS = null;
function paquetesDeApp(appOid) {
    if (PKG_DE_APP[appOid]) return PKG_DE_APP[appOid];
    var raiz = null;
    for (var id in PKG) if (PKG.hasOwnProperty(id) && PKG[id].oid == appOid) { raiz = id; break; }
    var lista = [];
    if (raiz) {
        if (!HIJOS) {
            HIJOS = {};
            for (var k in PKG) if (PKG.hasOwnProperty(k)) {
                var par = PKG[k].parent;
                if (!HIJOS[par]) HIJOS[par] = [];
                HIJOS[par].push(k);
            }
        }
        var hijos = HIJOS;
        var pila = [raiz];
        while (pila.length) {
            var x = pila.pop();
            lista.push(x);
            var hs = hijos[x] || [];
            for (var i = 0; i < hs.length; i++) pila.push(hs[i]);
        }
    }
    PKG_DE_APP[appOid] = lista;
    return lista;
}

// ---------------- Informacion de elementos ----------------
var OBJ = {}; // id -> {name, type, st, pkg}
function cargarObjetos(ids) {
    var faltan = [];
    for (var i = 0; i < ids.length; i++) if (!OBJ[ids[i]]) faltan.push(ids[i]);
    if (!faltan.length) return;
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
        faltan = claves(padres); // tambien se cargan los elementos que contienen a los anteriores
    }
}

// Un elemento incrustado en otro (p. ej. un Servicio dentro de su Nodo Servicio) se muestra como su contenedor
function contenedor(oid) {
    var guard = 0;
    while (OBJ[oid] && OBJ[oid].par && OBJ[OBJ[oid].par] && guard++ < 20) oid = OBJ[oid].par;
    return oid;
}

function esAplicacion(oid) { return OBJ[oid] && OBJ[oid].type == "Package" && OBJ[oid].st == ESTEREOTIPO_APLICACION; }
function esServidor(oid) { return OBJ[oid] && OBJ[oid].st == ESTEREOTIPO_SERVIDOR; }

// Convierte un elemento en el nodo que se dibuja ("" = no se dibuja)
function nodoVisible(oid) {
    oid = contenedor(oid);
    var o = OBJ[oid];
    if (!o) return "";
    if (paqueteExcluido(o.pkg)) return "";
    if (esAplicacion(oid)) return oid;
    var app = appDePaquete(o.pkg);
    if (app) return app;
    if (TIPOS_IGNORADOS[o.type]) return "";
    if (o.type == "Package") return "";
    return oid;
}

// ---------------- Relaciones (en lote) ----------------
// Devuelve mapa nodo -> {relacionado: true}
function relacionados(nodos) {
    var res = {};
    var miembroDe = {};   // object id -> nodo duenno
    var miembros = [];
    var pkgDeNodo = {};   // package id -> nodo (para aplicaciones)
    var pkgsApps = [];
    var servidores = [];
    var i, j;

    for (i = 0; i < nodos.length; i++) {
        var n = nodos[i];
        res[n] = {};
        miembroDe[n] = n; miembros.push(n);
        if (esAplicacion(n)) {
            var pk = paquetesDeApp(n);
            for (j = 0; j < pk.length; j++) { pkgDeNodo[pk[j]] = n; pkgsApps.push(pk[j]); }
        } else if (esServidor(n)) {
            servidores.push(n);
        }
    }

    // Elementos dentro de las aplicaciones
    if (pkgsApps.length) {
        var filas = sqlLotes("SELECT Object_ID AS oid, Package_ID AS pk FROM t_object WHERE Package_ID IN ({IDS})", pkgsApps);
        for (i = 0; i < filas.length; i++) {
            if (!miembroDe[filas[i].oid]) { miembroDe[filas[i].oid] = pkgDeNodo[filas[i].pk]; miembros.push(filas[i].oid); }
        }
    }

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

    // Conectores
    var cons = sqlLotes("SELECT Connector_Type AS ct, Start_Object_ID AS s, End_Object_ID AS e FROM t_connector " +
        "WHERE Start_Object_ID IN ({IDS}) OR End_Object_ID IN ({IDS})", miembros);
    var pares = [], otros = {};
    for (i = 0; i < cons.length; i++) {
        var c = cons[i];
        if (CONECTORES_IGNORADOS[c.ct]) continue;
        if (miembroDe[c.s]) { pares.push([miembroDe[c.s], c.e]); otros[c.e] = true; }
        if (miembroDe[c.e]) { pares.push([miembroDe[c.e], c.s]); otros[c.s] = true; }
    }

    // Servidor -> aplicaciones en cuyos diagramas aparece
    if (servidores.length) {
        var ds = sqlLotes("SELECT t_diagramobjects.Object_ID AS oid, t_diagram.Package_ID AS pk, t_diagram.Name AS dn FROM t_diagramobjects " +
            "INNER JOIN t_diagram ON t_diagram.Diagram_ID = t_diagramobjects.Diagram_ID WHERE t_diagramobjects.Object_ID IN ({IDS})", servidores);
        for (i = 0; i < ds.length; i++) {
            if ((ds[i].dn || "").indexOf(PREFIJO_DIAGRAMA) == 0) continue;
            var app = appDePaquete(ds[i].pk);
            if (app && !paqueteExcluido(ds[i].pk)) { pares.push([ds[i].oid, app]); otros[app] = true; }
        }
    }

    // Aplicacion -> elementos de afuera que aparecen en sus diagramas
    if (pkgsApps.length) {
        var dobj = sqlLotes("SELECT t_diagramobjects.Object_ID AS oid, t_diagram.Package_ID AS pk, t_diagram.Name AS dn FROM t_diagramobjects " +
            "INNER JOIN t_diagram ON t_diagram.Diagram_ID = t_diagramobjects.Diagram_ID WHERE t_diagram.Package_ID IN ({IDS})", pkgsApps);
        var cand = [];
        for (i = 0; i < dobj.length; i++) {
            if ((dobj[i].dn || "").indexOf(PREFIJO_DIAGRAMA) == 0) continue;
            cand.push(dobj[i]);
            otros[dobj[i].oid] = true;
        }
        cargarObjetos(claves(otros));
        for (i = 0; i < cand.length; i++) {
            var oid = cand[i].oid, o = OBJ[oid];
            if (o && ESTEREOTIPOS_EN_DIAGRAMAS[o.st]) pares.push([pkgDeNodo[cand[i].pk], oid]);
        }
    }

    cargarObjetos(claves(otros));
    for (i = 0; i < pares.length; i++) {
        var duenno = pares[i][0];
        var v = nodoVisible(pares[i][1]);
        if (v && v != duenno && !(miembroDe[pares[i][1]] == duenno)) res[duenno][v] = true;
    }
    return res;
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

// Coloca la lista (ya ordenada) lo mas cerca posible de su posicion ideal (centro),
// sin solapes: agrupa en bloques los que chocan y centra cada bloque en el promedio.
function ubicar(lista, ideal, y0) {
    var paso = ALTO + SEP_Y, bloques = [], i, k;
    for (i = 0; i < lista.length; i++) {
        var b = { ini: i, n: 1, suma: ideal[lista[i]] - ALTO / 2 };
        b.top = Math.max(y0, b.suma);
        bloques.push(b);
        while (bloques.length > 1) {
            var ult = bloques[bloques.length - 1], ant = bloques[bloques.length - 2];
            if (ult.top >= ant.top + ant.n * paso) break;
            ant.suma += ult.suma - ult.n * ant.n * paso;
            ant.n += ult.n;
            ant.top = Math.max(y0, ant.suma / ant.n);
            bloques.pop();
        }
    }
    var pos = {};
    for (i = 0; i < bloques.length; i++)
        for (k = 0; k < bloques[i].n; k++) pos[lista[bloques[i].ini + k]] = Math.round(bloques[i].top + k * paso);
    return pos;
}

function calcularLayout(raiz, col2, col3, padres3, hijos2) {
    var i, j, pos2 = {}, pos3 = {}, ideal = {};
    col2.sort(compararGrupo);
    for (i = 0; i < col2.length; i++) ideal[col2[i]] = Y0 + ALTO / 2 + i * (ALTO + SEP_Y);
    pos2 = ubicar(col2, ideal, Y0);

    for (var it = 0; it < 3; it++) {
        // columna 3: baricentro de sus padres
        var bary = {};
        for (i = 0; i < col3.length; i++) {
            var ps = padres3[col3[i]], s = 0;
            for (j = 0; j < ps.length; j++) s += pos2[ps[j]] + ALTO / 2;
            bary[col3[i]] = ps.length ? s / ps.length : Y0;
        }
        col3.sort(function (a, b) { return (bary[a] - bary[b]) || compararGrupo(a, b); });
        pos3 = ubicar(col3, bary, Y0);
        // columna 2: acercar cada uno al centro de sus hijos (manteniendo el orden)
        var ideal2 = {};
        for (i = 0; i < col2.length; i++) {
            var hs = hijos2[col2[i]], t = 0;
            for (j = 0; j < hs.length; j++) t += pos3[hs[j]] + ALTO / 2;
            ideal2[col2[i]] = hs.length ? t / hs.length : pos2[col2[i]] + ALTO / 2;
        }
        pos2 = ubicar(col2, ideal2, Y0);
    }

    var w1 = anchoDe(raiz), w2 = ANCHO_MIN, w3 = ANCHO_MIN;
    for (i = 0; i < col2.length; i++) w2 = Math.max(w2, anchoDe(col2[i]));
    for (i = 0; i < col3.length; i++) w3 = Math.max(w3, anchoDe(col3[i]));
    var x1 = X0, x2 = x1 + w1 + SEP_X, x3 = x2 + w2 + SEP_X;

    var bottom = Y0 + ALTO;
    for (i = 0; i < col2.length; i++) bottom = Math.max(bottom, pos2[col2[i]] + ALTO);
    for (i = 0; i < col3.length; i++) bottom = Math.max(bottom, pos3[col3[i]] + ALTO);
    var yRaiz = col2.length ? Math.round((pos2[col2[0]] + pos2[col2[col2.length - 1]]) / 2) : Y0;

    var items = [{ id: raiz, x: x1, y: yRaiz, w: w1 }];
    for (i = 0; i < col2.length; i++) items.push({ id: col2[i], x: x2, y: pos2[col2[i]], w: anchoDe(col2[i]) });
    for (i = 0; i < col3.length; i++) items.push({ id: col3[i], x: x3, y: pos3[col3[i]], w: anchoDe(col3[i]) });
    return { items: items, ancho: x3 + w3 + X0 };
}

// ---------------- Diagrama ----------------
function borrarDiagramasPrevios(coleccion, nombreObjeto, idsNotas) {
    var borrados = 0;
    for (var i = coleccion.Count - 1; i >= 0; i--) {
        var d = coleccion.GetAt(i);
        var n = (d.Name || "").toLowerCase();
        if (n.indexOf("trazabilidad -") == 0 && n.indexOf(nombreObjeto.toLowerCase()) >= 0) {
            // notas generadas por este script en el diagrama
            var notas = sql("SELECT t_object.Object_ID AS oid FROM t_diagramobjects INNER JOIN t_object ON t_object.Object_ID = t_diagramobjects.Object_ID " +
                "WHERE t_diagramobjects.Diagram_ID = " + d.DiagramID + " AND t_object.Object_Type = 'Note' AND t_object.Note LIKE 'Diagrama de trazabilidad generado%'");
            for (var k = 0; k < notas.length; k++) idsNotas.push(notas[k].oid);
            try { Repository.CloseDiagram(d.DiagramID); } catch (e) { }
            coleccion.DeleteAt(i, false);
            borrados++;
        }
    }
    coleccion.Refresh();
    return borrados;
}

function borrarNotas(ids) {
    for (var i = 0; i < ids.length; i++) {
        var el = Repository.GetElementByID(parseInt(ids[i], 10));
        if (!el) continue;
        var pkg = Repository.GetPackageByID(el.PackageID);
        for (var j = pkg.Elements.Count - 1; j >= 0; j--) {
            if (pkg.Elements.GetAt(j).ElementID == el.ElementID) { pkg.Elements.DeleteAt(j, false); break; }
        }
        pkg.Elements.Refresh();
    }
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

    // 2. Calcular relaciones
    cargarPaquetes();
    cargarObjetos([raiz]);
    var r1 = relacionados([raiz])[raiz];
    var col2 = claves(r1);
    out("Relaciones de primer nivel: " + col2.length);
    cargarObjetos(col2);

    var r2 = col2.length ? relacionados(col2) : {};
    var enCol2 = {}, i, j;
    for (i = 0; i < col2.length; i++) enCol2[col2[i]] = true;
    var padres3 = {}, hijos2 = {}, col3 = [];
    for (i = 0; i < col2.length; i++) {
        hijos2[col2[i]] = [];
        var hs = claves(r2[col2[i]] || {});
        for (j = 0; j < hs.length; j++) {
            var h = hs[j];
            if (h == raiz || enCol2[h]) continue;
            if (!padres3[h]) { padres3[h] = []; col3.push(h); }
            padres3[h].push(col2[i]);
            hijos2[col2[i]].push(h);
        }
    }
    cargarObjetos(col3);
    out("Relaciones de segundo nivel: " + col3.length);

    // 3. Borrar el diagrama anterior (si existe) y crear uno nuevo
    var duenno = esApp ? raizPkg.Diagrams : raizEl.Diagrams;
    var notasViejas = [];
    var borrados = borrarDiagramasPrevios(duenno, nombreObj, notasViejas);
    if (borrados) { borrarNotas(notasViejas); out("Diagrama anterior borrado; se vuelve a generar."); }

    var diag = duenno.AddNew(PREFIJO_DIAGRAMA + nombreObj, "Logical");
    diag.Update();
    var sx = diag.StyleEx || "";
    if (sx.indexOf("MDGDgm=") < 0) { diag.StyleEx = sx + "MDGDgm=" + TIPO_DIAGRAMA_MDG + ";"; }
    var fecha = fechaHoy();
    diag.Notes = "Diagrama de trazabilidad generado automáticamente el " + fecha + ". " +
        "Columna 1: " + nombreObj + ". Columna 2: relaciones de primer nivel. Columna 3: relaciones de segundo nivel. " +
        "Para actualizarlo, vuelva a ejecutar el script 'Generar diagrama de trazabilidad'.";
    diag.Update();

    // 4. Nota con la fecha
    var pkgNota = esApp ? raizPkg : Repository.GetPackageByID(raizEl.PackageID);
    var nota = pkgNota.Elements.AddNew("", "Note");
    nota.Notes = "Diagrama de trazabilidad generado el " + fecha + " por " + Repository.GetCurrentLoginUser(false) +
        ".\r\nRefleja las relaciones a esa fecha. Para actualizarlo, vuelva a ejecutar el script sobre '" + nombreObj + "'.";
    if (!esApp) nota.ParentID = raizEl.ElementID; // la nota queda dentro del servidor en el navegador
    nota.Update();
    var dn = diag.DiagramObjects.AddNew("l=" + X0 + ";r=" + (X0 + 520) + ";t=20;b=70;", "");
    dn.ElementID = nota.ElementID; dn.Update();

    // 5. Ubicar elementos
    var lay = calcularLayout(raiz, col2, col3, padres3, hijos2);
    for (i = 0; i < lay.items.length; i++) {
        var it = lay.items[i];
        var o = diag.DiagramObjects.AddNew("l=" + it.x + ";r=" + (it.x + it.w) + ";t=" + it.y + ";b=" + (it.y + ALTO) + ";", "");
        o.ElementID = parseInt(it.id, 10);
        o.Update();
    }
    diag.DiagramObjects.Refresh();
    duenno.Refresh();

    Repository.RefreshModelView(esApp ? raizPkg.PackageID : raizEl.PackageID);
    Repository.OpenDiagram(diag.DiagramID);
    out(">>> Listo: '" + diag.Name + "' con " + lay.items.length + " elementos.");
}

OnProjectBrowserScript();
