!INC Local Scripts.EAConstants-JScript
!INC Arquesoft.Arquesoft-Lib
!INC Caracol.Caracol-Constantes

/**
 * Caracol-Versionamiento-Lib
 * @Author: Mauricio Moya (mmoya@arquesoft.com)
 * Empresa: Arquesoft
 * Descripción:
 *   Funciones genéricas para versionar aplicaciones entre el AS-IS (Inventario de
 *   Arquitectura) y el TO-BE (Proyectos › En curso). La usan:
 *     - "Hacer versión editable de la aplicación"   (AS-IS -> TO-BE)
 *     - "Paso a producción de la aplicación"        (TO-BE -> AS-IS)
 *   JScript de EA (ES3): sin let/const, sin JSON, sin Array.indexOf.
 */

var V_CHECK = "✔";
var V_CROSS = "✖";
var V_WARN = "⚠";
var V_LOTE = 300;

// ========================================================================================
// Utilidades generales
// ========================================================================================
function vLog(msg) { Session.Output(msg); }

function vSql(q) {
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

// Consulta en lotes: la plantilla lleva {IDS}
function vSqlLotes(plantilla, ids) {
	var res = [];
	for (var i = 0; i < ids.length; i += V_LOTE) {
		var filas = vSql(plantilla.replace(/\{IDS\}/g, ids.slice(i, i + V_LOTE).join(",")));
		for (var j = 0; j < filas.length; j++) res.push(filas[j]);
	}
	return res;
}

function vExec(q) { Repository.Execute(q); }

function vSqlTexto(s) { return String(s).replace(/'/g, "''"); }

function vClaves(mapa) { var r = []; for (var k in mapa) if (mapa.hasOwnProperty(k)) r.push(k); return r; }

// Texto comparable: sin espacios extremos, minúsculas, sin tildes
function vNorm(s) {
	s = String(s == null ? "" : s).replace(/^\s+|\s+$/g, "").toLowerCase();
	return s.replace(/[áàä]/g, "a").replace(/[éèë]/g, "e").replace(/[íìï]/g, "i")
		.replace(/[óòö]/g, "o").replace(/[úùü]/g, "u");
}

// Estereotipo sin prefijo de perfil ("Caracol::Servicio" -> "Servicio")
function vEst(s) { s = String(s || ""); var p = s.lastIndexOf("::"); return p >= 0 ? s.substring(p + 2) : s; }

function vFecha() { return DTFormatDate(new Date()); }

function vUsuario() {
	var n = null;
	try { n = getUserFullName(); } catch (e) { n = null; }
	return n ? n : Repository.GetCurrentLoginUser(false);
}

function vPuedeEjecutar() {
	if (GRUPO_VERSIONAMIENTO == "") return true;
	return isUserInGroupByName(GRUPO_VERSIONAMIENTO);
}

function vPaquetePorGuid(guid) {
	if (!guid) return null;
	try { return Repository.GetPackageByGuid(guid); } catch (e) { return null; }
}

// ========================================================================================
// Tagged values (API)
// ========================================================================================
function vTag(el, nombre) {
	if (el == null) return "";
	for (var i = 0; i < el.TaggedValues.Count; i++) {
		var t = el.TaggedValues.GetAt(i);
		if (t.Name == nombre) return t.Value;
	}
	return "";
}

function vTagNotas(el, nombre) {
	if (el == null) return "";
	for (var i = 0; i < el.TaggedValues.Count; i++) {
		var t = el.TaggedValues.GetAt(i);
		if (t.Name == nombre) return t.Notes;
	}
	return "";
}

// Crea o actualiza un tag; notas == null deja las notas como están
function vSetTag(el, nombre, valor, notas) {
	var t = null;
	for (var i = 0; i < el.TaggedValues.Count; i++) {
		if (el.TaggedValues.GetAt(i).Name == nombre) { t = el.TaggedValues.GetAt(i); break; }
	}
	if (t == null) t = el.TaggedValues.AddNew(nombre, "");
	t.Value = valor;
	if (notas != null) t.Notes = notas;
	t.Update();
	el.TaggedValues.Refresh();
}

// ========================================================================================
// Árbol de paquetes (cargado una vez por SQL; el repositorio es lento)
// ========================================================================================
var V_PKG = null;      // id -> {id, par, name, guid}
var V_HIJOS = null;    // id -> [ids]

function vCargarPaquetes() {
	V_PKG = {}; V_HIJOS = {};
	var f = vSql("SELECT Package_ID AS id, Parent_ID AS par, Name AS name, ea_guid AS guid FROM t_package");
	for (var i = 0; i < f.length; i++) {
		V_PKG[f[i].id] = { id: f[i].id, par: f[i].par, name: f[i].name, guid: f[i].guid };
		if (!V_HIJOS[f[i].par]) V_HIJOS[f[i].par] = [];
		V_HIJOS[f[i].par].push(f[i].id);
	}
}

function vIdPorGuid(guid) {
	for (var k in V_PKG) if (V_PKG.hasOwnProperty(k) && V_PKG[k].guid == guid) return k;
	return null;
}

// Carpeta Histórico › Capa de Aplicaciones › Aplicaciones (por GUID o, si está vacío, por ruta desde la raíz)
function vIdHistorico() {
	if (GUID_PAQUETE_HISTORICO_APLICACIONES != "") return vIdPorGuid(GUID_PAQUETE_HISTORICO_APLICACIONES);
	var partes = String(RUTA_PAQUETE_HISTORICO_APLICACIONES).split("/");
	var raices = V_HIJOS["0"] || [];
	for (var i = 0; i < raices.length; i++) {
		if (vNorm(V_PKG[raices[i]].name) != vNorm(partes[0])) continue;
		var id = vBuscarRuta(raices[i], partes.slice(1).join("/"));
		if (id) return id;
	}
	return null;
}

// Ids del paquete y de todos sus subpaquetes
function vSubarbol(pid) {
	var lista = [], pila = [String(pid)];
	while (pila.length) {
		var x = pila.pop();
		lista.push(x);
		var h = V_HIJOS[x] || [];
		for (var i = 0; i < h.length; i++) pila.push(h[i]);
	}
	return lista;
}

function vEsDescendiente(pid, raizId) {
	var p = String(pid), guard = 0;
	while (p && V_PKG[p] && guard++ < 200) {
		if (p == String(raizId)) return true;
		p = V_PKG[p].par;
	}
	return false;
}

function vRuta(pid) {
	var partes = [], p = String(pid), guard = 0;
	while (p && V_PKG[p] && guard++ < 200) { partes.unshift(V_PKG[p].name); p = V_PKG[p].par; }
	return partes.join(" › ");
}

// Ruta relativa a una raíz (para emparejar original y copia)
function vRutaRelativa(pid, raizId) {
	var partes = [], p = String(pid), guard = 0;
	while (p && V_PKG[p] && p != String(raizId) && guard++ < 200) { partes.unshift(V_PKG[p].name); p = V_PKG[p].par; }
	return partes.join("/");
}

// Busca un subpaquete por ruta ("Floresta/Aplicaciones"); acepta / \ > › como separadores
function vBuscarRuta(raizId, ruta) {
	var partes = String(ruta).split(/[\/\\>›]+/);
	var actual = String(raizId);
	for (var i = 0; i < partes.length; i++) {
		var buscado = vNorm(partes[i]);
		if (buscado == "") continue;
		var h = V_HIJOS[actual] || [], hallado = null;
		for (var j = 0; j < h.length; j++) if (vNorm(V_PKG[h[j]].name) == buscado) { hallado = h[j]; break; }
		if (!hallado) return null;
		actual = hallado;
	}
	return actual == String(raizId) ? null : actual;
}

// ========================================================================================
// Objetos de un subárbol
// ========================================================================================
// Todos los t_object de los paquetes indicados + los objetos de paquete de esos paquetes
function vObjetosDe(pids) {
	var filas = vSqlLotes("SELECT o.Object_ID AS id, o.ea_guid AS guid, o.Name AS name, o.Object_Type AS tipo, " +
		"o.Stereotype AS st, o.ParentID AS par, o.Package_ID AS pkg, o.PDATA1 AS pdata1 FROM t_object o WHERE o.Package_ID IN ({IDS})", pids);
	// El objeto del paquete raíz vive en el paquete padre: se agrega aparte
	var guids = [];
	for (var i = 0; i < pids.length; i++) guids.push("'" + V_PKG[pids[i]].guid + "'");
	var raices = vSqlLotes("SELECT o.Object_ID AS id, o.ea_guid AS guid, o.Name AS name, o.Object_Type AS tipo, " +
		"o.Stereotype AS st, o.ParentID AS par, o.Package_ID AS pkg, o.PDATA1 AS pdata1 FROM t_object o WHERE o.ea_guid IN ({IDS})", guids);
	var vistos = {}, res = [];
	for (var a = 0; a < filas.length; a++) { vistos[filas[a].id] = true; res.push(filas[a]); }
	for (var b = 0; b < raices.length; b++) if (!vistos[raices[b].id]) { vistos[raices[b].id] = true; res.push(raices[b]); }
	return res;
}

function vIndicePorId(objs) { var m = {}; for (var i = 0; i < objs.length; i++) m[objs[i].id] = objs[i]; return m; }

// ========================================================================================
// Mover elementos (SQL recursivo: elemento, hijos incrustados y diagramas que cuelgan de ellos)
// ========================================================================================
function vMoverElemento(objId, nuevoPkgId, nuevoParentId) {
	vExec("UPDATE t_object SET Package_ID = " + nuevoPkgId + ", ParentID = " + nuevoParentId + " WHERE Object_ID = " + objId);
	vExec("UPDATE t_diagram SET Package_ID = " + nuevoPkgId + " WHERE ParentID = " + objId);
	var hijos = vSql("SELECT Object_ID AS id FROM t_object WHERE ParentID = " + objId);
	for (var i = 0; i < hijos.length; i++) vMoverElemento(hijos[i].id, nuevoPkgId, objId);
}

// Crea un paquete y devuelve su id (refresca el árbol en memoria)
function vCrearPaquete(padreId, nombre) {
	var padre = Repository.GetPackageByID(parseInt(padreId, 10));
	var p = padre.Packages.AddNew(nombre, "Package");
	p.Update();
	padre.Packages.Refresh();
	var id = String(p.PackageID);
	V_PKG[id] = { id: id, par: String(padreId), name: nombre, guid: p.PackageGUID };
	if (!V_HIJOS[String(padreId)]) V_HIJOS[String(padreId)] = [];
	V_HIJOS[String(padreId)].push(id);
	return id;
}

function vMoverPaquete(pkgId, nuevoPadreId, treePos) {
	var p = Repository.GetPackageByID(parseInt(pkgId, 10));
	p.ParentID = parseInt(nuevoPadreId, 10);
	if (treePos != null) p.TreePos = treePos;
	p.Update();
	V_PKG[String(pkgId)].par = String(nuevoPadreId);
}

// ========================================================================================
// Escritura en UNA transacción SQL (mismo patrón de Claro Datos, Datos-Lib.js):
// primero se arma la lista de sentencias sin escribir nada y luego se envían juntas con
// SET XACT_ABORT ON. Si la VPN o la base fallan a mitad, SQL Server revierte todo y el
// modelo queda como estaba, así que el script se puede volver a ejecutar.
// ========================================================================================
function vN(s) { return "N'" + vSqlTexto(s == null ? "" : s) + "'"; }

function vEnLotes(prefijo, ids, out) {
	for (var i = 0; i < ids.length; i += V_LOTE) out.push(prefijo + " (" + ids.slice(i, i + V_LOTE).join(",") + ")");
}

function vEjecutarTransaccion(sentencias) {
	if (!sentencias.length) return;
	Repository.Execute("SET XACT_ABORT ON; BEGIN TRANSACTION; " + sentencias.join("; ") + "; COMMIT TRANSACTION;");
}

// Ids de los elementos incrustados (hijos, nietos...) de un elemento. Solo lectura.
function vDescendientes(objId) {
	var todos = [], frontera = [String(objId)];
	while (frontera.length) {
		var sig = [];
		var f = vSqlLotes("SELECT Object_ID AS id FROM t_object WHERE ParentID IN ({IDS})", frontera);
		for (var i = 0; i < f.length; i++) { sig.push(f[i].id); todos.push(f[i].id); }
		frontera = sig;
	}
	return todos;
}

// Sentencias para mover un elemento con sus incrustados y los diagramas que cuelgan de ellos
function vSqlMoverElemento(objId, pkgId, parentId, out) {
	out.push("UPDATE t_object SET Package_ID = " + pkgId + ", ParentID = " + parentId + " WHERE Object_ID = " + objId);
	var desc = vDescendientes(objId);
	if (desc.length) vEnLotes("UPDATE t_object SET Package_ID = " + pkgId + " WHERE Object_ID IN", desc, out);
	vEnLotes("UPDATE t_diagram SET Package_ID = " + pkgId + " WHERE ParentID IN", [String(objId)].concat(desc), out);
}

// Sentencias para mover un paquete (el paquete y su elemento, que vive en el paquete padre)
function vSqlMoverPaquete(pkgId, nuevoPadreId, treePos, out) {
	out.push("UPDATE t_package SET Parent_ID = " + nuevoPadreId + (treePos != null ? ", TreePos = " + treePos : "") + " WHERE Package_ID = " + pkgId);
	out.push("UPDATE t_object SET Package_ID = " + nuevoPadreId + " WHERE ea_guid = '" + V_PKG[String(pkgId)].guid + "'");
}

// Sentencia para actualizar un tag. El tag debe existir antes (vAsegurarTag).
function vSqlTag(objId, nombre, valor, notas, out) {
	out.push("UPDATE t_objectproperties SET Value = " + vN(valor) + (notas != null ? ", Notes = " + vN(notas) : "") +
		" WHERE Object_ID = " + objId + " AND Property = " + vN(nombre));
}

// Crea el tag vacío si no existe. No cambia el significado: vTag devuelve "" en ambos casos.
function vAsegurarTag(el, nombre) {
	for (var i = 0; i < el.TaggedValues.Count; i++) if (el.TaggedValues.GetAt(i).Name == nombre) return;
	var t = el.TaggedValues.AddNew(nombre, "");
	t.Value = "";
	t.Update();
	el.TaggedValues.Refresh();
}

// Sentencias para borrar un conector con todo lo suyo (mismo patrón de DIAN AsIsToBe)
function vSqlBorrarConector(con, out) {
	out.push("DELETE FROM t_diagramlinks WHERE ConnectorID = " + con.id);
	out.push("DELETE FROM t_connectortag WHERE ElementID = " + con.id);
	out.push("DELETE FROM t_connectorconstraint WHERE ConnectorID = " + con.id);
	out.push("DELETE FROM t_roleconstraint WHERE ConnectorID = " + con.id);
	out.push("DELETE FROM t_xref WHERE Client = '" + vSqlTexto(con.guid) + "'");
	out.push("DELETE FROM t_connector WHERE Connector_ID = " + con.id);
}

// Padre de un paquete leído de la base (para verificar después de la transacción)
function vPadreEnBase(pkgId) {
	var f = vSql("SELECT Parent_ID AS par FROM t_package WHERE Package_ID = " + pkgId);
	return f.length ? String(f[0].par) : null;
}

// Object_ID del elemento de un paquete
function vIdObjetoPaquete(pkgId) {
	var f = vSql("SELECT Object_ID AS id FROM t_object WHERE ea_guid = '" + V_PKG[String(pkgId)].guid + "'");
	return f.length ? String(f[0].id) : null;
}

// Hijo directo con ese nombre (se reutiliza en un reintento) o uno nuevo
function vCarpetaHija(padreId, nombre) {
	var ya = vHomonimoEn(padreId, nombre, null);
	return ya ? ya : vCrearPaquete(padreId, nombre);
}

// ========================================================================================
// Mapa de versión (copia -> original) guardado en las notas del tag "Mapa de versión"
//   Formato: una línea por objeto: "E;<guid copia>;<guid original>" o "C;<guid copia>;<guid original>"
// ========================================================================================
function vSerializarMapa(mapaE, mapaC) {
	var lineas = ["# Mapa de versión generado el " + vFecha() + " por " + vUsuario()];
	for (var k in mapaE) if (mapaE.hasOwnProperty(k)) lineas.push("E;" + k + ";" + mapaE[k]);
	for (var c in mapaC) if (mapaC.hasOwnProperty(c)) lineas.push("C;" + c + ";" + mapaC[c]);
	return lineas.join("\r\n");
}

function vLeerMapa(texto) {
	var r = { E: {}, C: {} };  // guid original -> guid copia
	var lineas = String(texto || "").split(/\r?\n/);
	for (var i = 0; i < lineas.length; i++) {
		var p = lineas[i].split(";");
		if (p.length == 3 && (p[0] == "E" || p[0] == "C")) r[p[0]][p[2]] = p[1];
	}
	return r;
}

// ========================================================================================
// Emparejar objetos y conectores de un paquete original con los de su copia
// ========================================================================================
// Clave estable de un objeto: ruta relativa + cadena de padres + tipo + nombre + estereotipo
function vClaveObjeto(o, idx, raizId, esRaiz) {
	if (esRaiz) return "#RAIZ#";
	var cadena = [], p = o.par, guard = 0;
	while (p && p != "0" && idx[p] && guard++ < 50) { cadena.unshift(idx[p].tipo + ":" + idx[p].name); p = idx[p].par; }
	var pkgRel = (o.tipo == "Package") ? vRutaRelativa(o.pkg, raizId) + "/[" + o.name + "]" : vRutaRelativa(o.pkg, raizId);
	return pkgRel + "|" + cadena.join(">") + "|" + o.tipo + "|" + o.name + "|" + vEst(o.st);
}

function vAgruparPorClave(objs, raizId, guidRaiz) {
	var idx = vIndicePorId(objs), grupos = {};
	for (var i = 0; i < objs.length; i++) {
		var k = vClaveObjeto(objs[i], idx, raizId, objs[i].guid == guidRaiz);
		if (!grupos[k]) grupos[k] = [];
		grupos[k].push(objs[i]);
	}
	for (var g in grupos) if (grupos.hasOwnProperty(g)) grupos[g].sort(function (a, b) { return parseInt(a.id, 10) - parseInt(b.id, 10); });
	return grupos;
}

// Devuelve {idOrigACopia, guidCopiaAOrig, sinPareja}
function vEmparejarObjetos(objsOrig, raizOrigId, objsCopia, raizCopiaId) {
	var gO = vAgruparPorClave(objsOrig, raizOrigId, V_PKG[raizOrigId].guid);
	var gC = vAgruparPorClave(objsCopia, raizCopiaId, V_PKG[raizCopiaId].guid);
	var idOC = {}, guidCO = {}, sinPareja = 0;
	for (var k in gO) {
		if (!gO.hasOwnProperty(k)) continue;
		var lo = gO[k], lc = gC[k] || [];
		for (var i = 0; i < lo.length; i++) {
			if (i < lc.length) { idOC[lo[i].id] = lc[i].id; guidCO[lc[i].guid] = lo[i].guid; }
			else sinPareja++;
		}
	}
	return { idOrigACopia: idOC, guidCopiaAOrig: guidCO, sinPareja: sinPareja };
}

function vConectoresDe(ids) {
	if (ids.length == 0) return [];
	var res = [], vistos = {};
	var a = vSqlLotes("SELECT Connector_ID AS id, ea_guid AS guid, Connector_Type AS tipo, Stereotype AS st, Name AS name, " +
		"Direction AS dir, Start_Object_ID AS ini, End_Object_ID AS fin FROM t_connector WHERE Start_Object_ID IN ({IDS})", ids);
	var b = vSqlLotes("SELECT Connector_ID AS id, ea_guid AS guid, Connector_Type AS tipo, Stereotype AS st, Name AS name, " +
		"Direction AS dir, Start_Object_ID AS ini, End_Object_ID AS fin FROM t_connector WHERE End_Object_ID IN ({IDS})", ids);
	for (var i = 0; i < a.length; i++) if (!vistos[a[i].id]) { vistos[a[i].id] = true; res.push(a[i]); }
	for (var j = 0; j < b.length; j++) if (!vistos[b[j].id]) { vistos[b[j].id] = true; res.push(b[j]); }
	return res;
}

function vClaveConector(c, ini, fin) { return c.tipo + "|" + vEst(c.st) + "|" + (c.name || "") + "|" + ini + "|" + fin; }

// ========================================================================================
// Clonar una aplicación del AS-IS al TO-BE
// ========================================================================================
function vClonarAplicacion(pkgOrig) {
	var enCursoId = vIdPorGuid(GUID_PAQUETE_PROYECTOS_EN_CURSO);
	vLog("  Copiando la aplicación (puede tardar)...");
	var copia = pkgOrig.Clone();
	copia = Repository.GetPackageByID(copia.PackageID);
	// Marca inmediata: si la ejecución se corta desde aquí (p. ej. se cae la VPN), el reintento
	// reconoce esta copia como incompleta y la manda a la Papelera antes de empezar de nuevo.
	vSetTag(copia.Element, TAG_VERSION_ORIGEN, pkgOrig.PackageGUID, "Copia en proceso desde el " + vFecha() + ". Si quedó así, la ejecución no terminó.");
	copia.ParentID = parseInt(enCursoId, 10);
	copia.Update();

	vCargarPaquetes();
	var raizO = String(pkgOrig.PackageID), raizC = String(copia.PackageID);
	var pidsO = vSubarbol(raizO), pidsC = vSubarbol(raizC);
	var objsO = vObjetosDe(pidsO), objsC = vObjetosDe(pidsC);
	vLog("  Copia creada: " + objsC.length + " objetos (original: " + objsO.length + ").");

	// 1. Emparejar objetos
	var par = vEmparejarObjetos(objsO, raizO, objsC, raizC);
	if (par.sinPareja > 0) vLog("  " + V_WARN + " " + par.sinPareja + " objeto(s) del original sin pareja en la copia.");
	var enOrig = vIndicePorId(objsO), enCopia = vIndicePorId(objsC);

	// 2. Diagramas de la copia que aún apunten a objetos internos del original
	var diagsC = vSqlLotes("SELECT Diagram_ID AS id FROM t_diagram WHERE Package_ID IN ({IDS})", pidsC);
	var idsDiagC = []; for (var d = 0; d < diagsC.length; d++) idsDiagC.push(diagsC[d].id);
	var corregidos = 0;
	if (idsDiagC.length) {
		var dobs = vSqlLotes("SELECT Instance_ID AS inst, Object_ID AS obj FROM t_diagramobjects WHERE Diagram_ID IN ({IDS})", idsDiagC);
		for (var x = 0; x < dobs.length; x++) {
			var nuevo = par.idOrigACopia[dobs[x].obj];
			if (enOrig[dobs[x].obj] && nuevo) { vExec("UPDATE t_diagramobjects SET Object_ID = " + nuevo + " WHERE Instance_ID = " + dobs[x].inst); corregidos++; }
		}
	}
	if (corregidos) vLog("  " + corregidos + " objeto(s) de diagramas de la copia re-apuntados a la copia.");

	// 3. Conectores: emparejar y crear en la copia los externos que falten
	var idsO = [], idsC = [];
	for (var i = 0; i < objsO.length; i++) idsO.push(objsO[i].id);
	for (var j = 0; j < objsC.length; j++) idsC.push(objsC[j].id);
	var consO = vConectoresDe(idsO), consC = vConectoresDe(idsC);
	var porClaveC = {};
	for (var a = 0; a < consC.length; a++) {
		var kc = vClaveConector(consC[a], consC[a].ini, consC[a].fin);
		if (!porClaveC[kc]) porClaveC[kc] = [];
		porClaveC[kc].push(consC[a]);
	}
	var mapaC = {}, creados = 0, internosFaltantes = 0;
	for (var b = 0; b < consO.length; b++) {
		var c = consO[b];
		var ini = enOrig[c.ini] ? par.idOrigACopia[c.ini] : c.ini;
		var fin = enOrig[c.fin] ? par.idOrigACopia[c.fin] : c.fin;
		if (!ini || !fin) continue;
		var k = vClaveConector(c, ini, fin);
		if (porClaveC[k] && porClaveC[k].length) { mapaC[porClaveC[k].shift().guid] = c.guid; continue; }
		if (enOrig[c.ini] && enOrig[c.fin]) { internosFaltantes++; continue; }
		// Conector hacia un objeto externo que la copia no trae: se crea
		var cliente = Repository.GetElementByID(parseInt(ini, 10));
		var conOrig = Repository.GetConnectorByID(parseInt(c.id, 10));
		var nuevoCon = cliente.Connectors.AddNew(conOrig.Name, conOrig.Type);
		nuevoCon.SupplierID = parseInt(fin, 10);
		if (conOrig.StereotypeEx != "") nuevoCon.StereotypeEx = conOrig.StereotypeEx;
		nuevoCon.Direction = conOrig.Direction;
		nuevoCon.Notes = conOrig.Notes;
		nuevoCon.Update();
		cliente.Connectors.Refresh();
		mapaC[nuevoCon.ConnectorGUID] = c.guid;
		creados++;
	}
	vLog("  Conectores: " + consO.length + " en el original, " + creados + " externo(s) creados en la copia.");
	if (internosFaltantes) vLog("  " + V_WARN + " " + internosFaltantes + " conector(es) internos del original no aparecen en la copia.");

	// 4. Tags de control
	var mapaE = {};
	for (var g in par.guidCopiaAOrig) if (par.guidCopiaAOrig.hasOwnProperty(g)) mapaE[g] = par.guidCopiaAOrig[g];
	var elCopia = copia.Element;
	vSetTag(elCopia, TAG_VERSION_ORIGEN, pkgOrig.PackageGUID, "Copia de " + vRuta(raizO) + " hecha el " + vFecha() + " por " + vUsuario());
	vSetTag(elCopia, TAG_VERSION_EN_EDICION, "", "");
	vSetTag(elCopia, TAG_MAPA_VERSION, "(ver notas)", vSerializarMapa(mapaE, mapaC));
	if (vTag(elCopia, TAG_REEMPLAZADA_POR) != "") vSetTag(elCopia, TAG_REEMPLAZADA_POR, "", "");
	vSetTag(pkgOrig.Element, TAG_VERSION_EN_EDICION, copia.PackageGUID, "Versión editable creada el " + vFecha() + " por " + vUsuario());

	Repository.RefreshModelView(parseInt(enCursoId, 10));
	return copia;
}

// ========================================================================================
// Clasificación de lo que contiene una aplicación del TO-BE
// ========================================================================================
// Devuelve el tipo de objeto externo, o "" si es propio de la aplicación
function vTipoExterno(o, idxApp) {
	var st = vEst(o.st);
	if (o.tipo == "Package") return "";
	if (st == EST_SERVIDOR) return "servidor";
	if (st == EST_NODO_SERVICIO) return "nodo";
	if (st == EST_NODO_SERVICIO_NUBE) return "nodoNube";
	if (st == EST_BASE_DATOS) return "bd";
	if (st == EST_TABLA || st == EST_VISTA) return "tabla";   // tablas y vistas van a su base de datos
	if (EST_DATOS_NATIVOS[vNorm(st)]) return "datoNativo";
	if (st == EST_SERVICIO) {
		if (!o.par || o.par == "0") return "servicioSuelto";
		if (!idxApp[o.par]) return "servicioDeNodoExterno"; // incrustado en un nodo que ya está en el AS-IS
		return "";                                        // va con su nodo o con su componente
	}
	return "";
}

// Si el objeto está incrustado en otro objeto externo de la app, se mueve con él
function vViajaConPadre(o, idxApp, tipos) {
	var p = o.par, guard = 0;
	while (p && p != "0" && idxApp[p] && guard++ < 50) {
		if (tipos[p]) return true;
		p = idxApp[p].par;
	}
	return false;
}

// ========================================================================================
// Validación y plan del paso a producción
// ========================================================================================
// Devuelve {errores:[], avisos:[], acciones:[]}. No escribe nada.
function vPlanificarIntegracion(appPkgId) {
	var plan = { errores: [], avisos: [], acciones: [], destinoApp: null, anterior: null };
	var pids = vSubarbol(appPkgId);
	var objs = vObjetosDe(pids);
	var idx = vIndicePorId(objs);
	var appGuid = V_PKG[appPkgId].guid;

	var tipos = {};
	for (var i = 0; i < objs.length; i++) {
		if (objs[i].guid == appGuid) continue;
		var t = vTipoExterno(objs[i], idx);
		if (t != "") tipos[objs[i].id] = t;
	}

	var idServidores = vIdPorGuid(GUID_PAQUETE_SERVIDORES);
	var idServicios = vIdPorGuid(GUID_PAQUETE_SERVICIOS);
	var idServiciosNube = vIdPorGuid(GUID_PAQUETE_SERVICIOS_NUBE);
	var idBases = vIdPorGuid(GUID_PAQUETE_BASES_DATOS);

	// Catálogos existentes (para detectar repetidos)
	var catalogo = vCatalogoExistente(idServidores, idServicios, idServiciosNube, idBases);
	var nombresEnApp = {};          // tipo|nombre -> true (repetidos dentro de la misma app)
	var bdsNuevas = {};             // nombre normalizado -> acción de la base nueva

	// Primero las bases de datos (las tablas y vistas pueden apuntar a una base nueva de la misma app)
	var orden = ["bd", "servidor", "nodo", "nodoNube", "servicioDeNodoExterno", "tabla", "servicioSuelto", "datoNativo"];
	for (var n = 0; n < orden.length; n++) {
		for (var id in tipos) {
			if (!tipos.hasOwnProperty(id) || tipos[id] != orden[n]) continue;
			var o = idx[id], tipo = tipos[id];
			if (vViajaConPadre(o, idx, tipos)) continue;
			var el = Repository.GetElementByID(parseInt(id, 10));
			var nombre = o.name, nn = vNorm(nombre);
			var donde = "'" + nombre + "' (" + vRuta(o.pkg) + ")";
			var claveApp = tipo + "|" + nn;
			if (tipo != "servicioDeNodoExterno" && nombresEnApp[claveApp]) {
				plan.errores.push("Hay dos objetos «" + vEst(o.st) + "» llamados '" + nombre + "' dentro de la aplicación. Deje uno solo.");
				continue;
			}
			nombresEnApp[claveApp] = true;

			if (tipo == "servidor") {
				var ruta = vTag(el, TAG_UBICACION_SERVIDOR);
				if (ruta == "") { plan.errores.push("Servidor " + donde + ": falta el tag '" + TAG_UBICACION_SERVIDOR + "' (ruta bajo Servidores, p. ej. Floresta/Aplicaciones)."); continue; }
				var destS = vBuscarRuta(idServidores, ruta);
				if (!destS) { plan.errores.push("Servidor " + donde + ": la ruta '" + ruta + "' no existe bajo " + vRuta(idServidores) + "."); continue; }
				if (catalogo.servidor[nn]) { plan.errores.push("Servidor " + donde + ": ya existe un servidor con ese nombre en " + catalogo.servidor[nn] + ". Use ese en los diagramas y saque la copia de la aplicación."); continue; }
				plan.acciones.push({ tipo: tipo, id: id, nombre: nombre, destino: destS, padre: 0 });
			} else if (tipo == "nodo" || tipo == "nodoNube") {
				var destN = (tipo == "nodo") ? idServicios : idServiciosNube;
				var cat = (tipo == "nodo") ? catalogo.nodo : catalogo.nodoNube;
				if (cat[nn]) { plan.errores.push("«" + vEst(o.st) + "» " + donde + ": ya existe en " + cat[nn] + ". Use ese en los diagramas y saque la copia de la aplicación."); continue; }
				plan.acciones.push({ tipo: tipo, id: id, nombre: nombre, destino: destN, padre: 0 });
			} else if (tipo == "servicioDeNodoExterno") {
				var padre = Repository.GetElementByID(parseInt(o.par, 10));
				var repetido = false;
				for (var h = 0; h < padre.Elements.Count; h++) {
					var hermano = padre.Elements.GetAt(h);
					if (hermano.ElementID != parseInt(id, 10) && vNorm(hermano.Name) == nn && vEst(hermano.Stereotype) == EST_SERVICIO && !idx[String(hermano.ElementID)]) { repetido = true; break; }
				}
				if (repetido) { plan.errores.push("Servicio " + donde + ": el nodo '" + padre.Name + "' ya tiene un servicio con ese nombre."); continue; }
				plan.acciones.push({ tipo: tipo, id: id, nombre: nombre, destino: String(padre.PackageID), padre: o.par });
			} else if (tipo == "bd") {
				var motor = vTag(el, TAG_MOTOR_BASE_DATOS);
				if (motor == "") { plan.errores.push("Base de datos " + donde + ": falta el tag '" + TAG_MOTOR_BASE_DATOS + "' (carpeta bajo Bases de Datos, p. ej. SQLServer)."); continue; }
				var destM = vBuscarRuta(idBases, motor);
				if (!destM) { plan.errores.push("Base de datos " + donde + ": no existe la carpeta '" + motor + "' bajo " + vRuta(idBases) + "."); continue; }
				if (catalogo.bd[nn]) { plan.errores.push("Base de datos " + donde + ": ya existe en " + catalogo.bd[nn].ruta + "."); continue; }
				var acc = { tipo: tipo, id: id, nombre: nombre, destino: destM, padre: 0, crearPaquete: nombre };
				bdsNuevas[nn] = acc;
				plan.acciones.push(acc);
			} else if (tipo == "tabla") {
				var clase = vEst(o.st) == EST_VISTA ? "Vista" : "Tabla";
				var nomBd = vTag(el, TAG_BASE_DATOS_TABLA);
				if (nomBd == "") { plan.errores.push(clase + " " + donde + ": falta el tag '" + TAG_BASE_DATOS_TABLA + "' con el nombre de la base de datos."); continue; }
				var nb = vNorm(nomBd);
				if (bdsNuevas[nb]) {
					plan.acciones.push({ tipo: tipo, id: id, nombre: nombre, destinoBdNueva: bdsNuevas[nb], padre: 0 });
				} else if (catalogo.bd[nb]) {
					var bd = catalogo.bd[nb];
					if (bd.tablas[nn]) { plan.errores.push(clase + " " + donde + ": ya existe una tabla o vista '" + nombre + "' en la base " + nomBd + " (" + bd.ruta + "). Las versiones nuevas de tablas y vistas existentes no se pasan automáticamente."); continue; }
					plan.acciones.push({ tipo: tipo, id: id, nombre: nombre, destino: bd.pkgPropio, destinoCrear: bd.pkgPropio ? null : { padre: bd.pkg, nombre: bd.nombre }, padre: 0 });
				} else {
					plan.errores.push(clase + " " + donde + ": no existe la base de datos '" + nomBd + "' bajo " + vRuta(idBases) + ".");
				}
			} else if (tipo == "servicioSuelto") {
				plan.errores.push("Servicio " + donde + ": no está incrustado en un Nodo Servicio ni en un componente; no se sabe a dónde va.");
			} else if (tipo == "datoNativo") {
				plan.errores.push("Objeto de datos " + donde + " con estereotipo nativo «" + o.st + "»: cámbielo a «" + EST_TABLA + "» (o «" + EST_VISTA + "» si es una vista) y llene el tag '" + TAG_BASE_DATOS_TABLA + "'.");
			}
		}
	}
	return plan;
}

// Nombres normalizados de lo que ya existe en el AS-IS
function vCatalogoExistente(idServidores, idServicios, idServiciosNube, idBases) {
	var cat = { servidor: {}, nodo: {}, nodoNube: {}, bd: {} };
	var pS = vSubarbol(idServidores), pB = vSubarbol(idBases);
	var srv = vSqlLotes("SELECT Name AS name, Package_ID AS pkg, Stereotype AS st FROM t_object WHERE Package_ID IN ({IDS}) AND Stereotype LIKE '%" + EST_SERVIDOR + "'", pS);
	for (var i = 0; i < srv.length; i++) if (vEst(srv[i].st) == EST_SERVIDOR) cat.servidor[vNorm(srv[i].name)] = vRuta(srv[i].pkg);
	var nod = vSqlLotes("SELECT Name AS name, Package_ID AS pkg, Stereotype AS st FROM t_object WHERE Package_ID IN ({IDS}) AND Stereotype LIKE '%Nodo Servicio%'", [idServicios, idServiciosNube]);
	for (var j = 0; j < nod.length; j++) {
		var s = vEst(nod[j].st);
		if (s == EST_NODO_SERVICIO) cat.nodo[vNorm(nod[j].name)] = vRuta(nod[j].pkg);
		if (s == EST_NODO_SERVICIO_NUBE) cat.nodoNube[vNorm(nod[j].name)] = vRuta(nod[j].pkg);
	}
	var bds = vSqlLotes("SELECT Object_ID AS id, Name AS name, Package_ID AS pkg, Stereotype AS st FROM t_object WHERE Package_ID IN ({IDS}) AND Stereotype LIKE '%" + EST_BASE_DATOS + "'", pB);
	for (var k = 0; k < bds.length; k++) {
		if (vEst(bds[k].st) != EST_BASE_DATOS) continue;
		var nb = vNorm(bds[k].name);
		var propio = vNorm(V_PKG[bds[k].pkg].name) == nb;
		// Si hay varias, se prefiere la que tiene su propio paquete
		if (cat.bd[nb] && cat.bd[nb].pkgPropio && !propio) continue;
		cat.bd[nb] = { nombre: bds[k].name, pkg: bds[k].pkg, pkgPropio: propio ? bds[k].pkg : null, ruta: vRuta(bds[k].pkg), tablas: {} };
	}
	// Tablas existentes por base (paquete propio de la base)
	var pkgsBd = [];
	for (var b in cat.bd) if (cat.bd.hasOwnProperty(b) && cat.bd[b].pkgPropio) pkgsBd.push(cat.bd[b].pkgPropio);
	if (pkgsBd.length) {
		var tabs = vSqlLotes("SELECT Name AS name, Package_ID AS pkg, Stereotype AS st FROM t_object WHERE Package_ID IN ({IDS}) AND (Stereotype LIKE '%" + EST_TABLA + "' OR Stereotype LIKE '%" + EST_VISTA + "' OR Stereotype IN ('table', 'view'))", pkgsBd);
		var porPkg = {};
		for (var b2 in cat.bd) if (cat.bd.hasOwnProperty(b2) && cat.bd[b2].pkgPropio) porPkg[cat.bd[b2].pkgPropio] = cat.bd[b2];
		for (var t = 0; t < tabs.length; t++) if (porPkg[tabs[t].pkg]) porPkg[tabs[t].pkg].tablas[vNorm(tabs[t].name)] = true;
	}
	return cat;
}

// Preparación (antes de la transacción): crea por API las carpetas de destino que falten.
// Si se repite después de una caída, reutiliza las que ya habían quedado creadas.
function vPrepararIntegracion(plan) {
	var creadas = {};
	for (var i = 0; i < plan.acciones.length; i++) {
		var a = plan.acciones[i];
		if (a.crearPaquete) a.destinoFinal = vCarpetaHija(a.destino, a.crearPaquete);
		else if (a.destino) a.destinoFinal = a.destino;
		else if (a.destinoCrear) {
			var clave = a.destinoCrear.padre + "|" + a.destinoCrear.nombre;
			if (!creadas[clave]) {
				creadas[clave] = vCarpetaHija(a.destinoCrear.padre, a.destinoCrear.nombre);
				vLog("    Carpeta de la base '" + a.destinoCrear.nombre + "' lista en " + vRuta(a.destinoCrear.padre) + ".");
			}
			a.destinoFinal = creadas[clave];
		}
	}
	// Tablas y vistas de una base nueva de la misma aplicación: van a la carpeta de esa base
	for (var j = 0; j < plan.acciones.length; j++)
		if (plan.acciones[j].destinoBdNueva) plan.acciones[j].destinoFinal = plan.acciones[j].destinoBdNueva.destinoFinal;
}

// Sentencias para mover al catálogo los objetos del plan (no escribe nada)
function vSqlIntegracion(plan, out) {
	for (var i = 0; i < plan.acciones.length; i++) {
		var a = plan.acciones[i];
		vSqlMoverElemento(a.id, a.destinoFinal, a.padre, out);
		vLog("    " + a.nombre + " -> " + vRuta(a.destinoFinal));
	}
}

// ========================================================================================
// Reemplazo de la versión anterior (diagramas y conectores)
// ========================================================================================
// Solo se reemplaza la APLICACIÓN (el elemento del paquete «Aplicación»). Sus componentes no se
// tocan: los diagramas y conectores de fuera que usan componentes de la versión anterior siguen
// apuntando a ellos (decisión de Mauricio, 18-dic-2026).
// mapa: lo leído de "Mapa de versión" (guid original -> guid copia). No escribe: deja las sentencias en out.
function vReemplazarVersion(appViejaId, appNuevaId, mapa, out) {
	var r = { diagramas: 0, quitadosDeDiagrama: 0, conectoresBorrados: 0, conectoresReapuntados: 0, conectoresQuedan: 0 };
	var raizV = vIdObjetoPaquete(appViejaId), raizN = vIdObjetoPaquete(appNuevaId);
	if (!raizV || !raizN) { vLog("    " + V_WARN + " No se encontró el elemento de una de las dos versiones; no se reemplaza nada."); return r; }
	var pidsV = vSubarbol(appViejaId), pidsN = vSubarbol(appNuevaId);
	var excluidos = {};
	for (var i = 0; i < pidsV.length; i++) excluidos[pidsV[i]] = true;
	for (var j = 0; j < pidsN.length; j++) excluidos[pidsN[j]] = true;
	var enV = vIndicePorId(vObjetosDe(pidsV)), enN = vIndicePorId(vObjetosDe(pidsN));

	// 1. Diagramas de fuera de las dos versiones donde está la aplicación vieja
	var dobs = vSql("SELECT dob.Instance_ID AS inst, dob.Diagram_ID AS diag, dia.Package_ID AS pkg, dia.Name AS dname " +
		"FROM t_diagramobjects dob INNER JOIN t_diagram dia ON dia.Diagram_ID = dob.Diagram_ID WHERE dob.Object_ID = " + raizV);
	var yaTieneNueva = {}, revisado = {};
	for (var f = 0; f < dobs.length; f++) {
		var dg = dobs[f].diag;
		if (excluidos[dobs[f].pkg]) continue;
		if (!revisado[dg]) {
			revisado[dg] = true;
			yaTieneNueva[dg] = vSql("SELECT Instance_ID AS inst FROM t_diagramobjects WHERE Diagram_ID = " + dg + " AND Object_ID = " + raizN).length > 0;
			r.diagramas++;
			vLog("    Diagrama: " + dobs[f].dname);
		}
		if (!yaTieneNueva[dg]) {
			out.push("UPDATE t_diagramobjects SET Object_ID = " + raizN + " WHERE Instance_ID = " + dobs[f].inst);
			yaTieneNueva[dg] = true;
		} else {
			out.push("DELETE FROM t_diagramobjects WHERE Instance_ID = " + dobs[f].inst); // la nueva ya está pintada ahí
			r.quitadosDeDiagrama++;
		}
	}

	// 2. Conectores de la aplicación vieja hacia afuera
	var consV = vConectoresDe([raizV]), consN = vConectoresDe([raizN]);
	var existeConN = {};
	for (var m = 0; m < consN.length; m++) existeConN[consN[m].guid] = true;
	for (var n = 0; n < consV.length; n++) {
		var con = consV[n];
		var otro = (String(con.ini) == raizV) ? con.fin : con.ini;
		if (enV[otro] || enN[otro]) continue; // conector interno: se queda con su versión
		var copia = mapa.C[con.guid];
		if (copia && existeConN[copia]) {
			vSqlBorrarConector(con, out); // la versión nueva ya tiene su copia
			r.conectoresBorrados++;
			continue;
		}
		out.push("UPDATE t_connector SET " + (String(con.ini) == raizV ? "Start_Object_ID" : "End_Object_ID") + " = " + raizN + " WHERE Connector_ID = " + con.id);
		r.conectoresReapuntados++;
		vLog("    Conector " + con.tipo + " '" + (con.name || "") + "' pasa a la versión nueva.");
	}
	return r;
}

// ========================================================================================
// Selección y verificaciones comunes
// ========================================================================================
// Devuelve el paquete «Aplicación» seleccionado en el Project Browser, o null con mensaje
function vAplicacionSeleccionada() {
	if (Repository.GetTreeSelectedItemType() != otPackage) {
		Session.Prompt("Seleccione en el Project Browser el paquete de la aplicación (estereotipo «" + EST_APLICACION + "»).", promptOK);
		return null;
	}
	var pkg = Repository.GetTreeSelectedPackage();
	if (pkg.Element == null || vEst(pkg.Element.Stereotype) != EST_APLICACION) {
		Session.Prompt("El paquete '" + pkg.Name + "' no es una «" + EST_APLICACION + "».", promptOK);
		return null;
	}
	return pkg;
}

// Busca entre los hijos directos de un paquete uno con el mismo nombre (normalizado)
function vHomonimoEn(padreId, nombre, exceptoId) {
	var h = V_HIJOS[String(padreId)] || [], nn = vNorm(nombre);
	for (var i = 0; i < h.length; i++) if (h[i] != String(exceptoId) && vNorm(V_PKG[h[i]].name) == nn) return h[i];
	return null;
}

function vInformarErrores(titulo, errores) {
	vLog("");
	vLog(V_CROSS + " " + titulo + " (" + errores.length + "):");
	for (var i = 0; i < errores.length; i++) vLog("   " + (i + 1) + ". " + errores[i]);
}

// ========================================================================================
// Copias incompletas de "Hacer versión editable" (ejecución cortada, p. ej. por la VPN)
// ========================================================================================
// - paquetes con el mismo nombre que el original en su misma carpeta del AS-IS (Clone los deja ahí), y
// - paquetes de En curso o de esa carpeta cuyo tag "Versión productiva origen" apunta al original,
//   salvo la versión en edición vigente (guidVigente).
function vCopiasIncompletas(pkgOrig, idEnCurso, guidVigente) {
	var pid = String(pkgOrig.PackageID), padre = V_PKG[pid].par, res = {}, lista = [];
	var h = V_HIJOS[padre] || [];
	for (var i = 0; i < h.length; i++) if (h[i] != pid && vNorm(V_PKG[h[i]].name) == vNorm(pkgOrig.Name)) res[h[i]] = true;
	var f = vSql("SELECT p.Package_ID AS id FROM t_package p INNER JOIN t_object o ON o.ea_guid = p.ea_guid " +
		"INNER JOIN t_objectproperties t ON t.Object_ID = o.Object_ID WHERE p.Parent_ID IN (" + idEnCurso + "," + padre + ") " +
		"AND t.Property = " + vN(TAG_VERSION_ORIGEN) + " AND t.Value = '" + vSqlTexto(pkgOrig.PackageGUID) + "'");
	for (var j = 0; j < f.length; j++) {
		var id = String(f[j].id);
		if (id != pid && V_PKG[id] && V_PKG[id].guid != guidVigente) res[id] = true;
	}
	for (var k in res) if (res.hasOwnProperty(k)) lista.push(k);
	return lista;
}

// Mueve las copias incompletas a la Papelera (no se borran), en una sola transacción:
// les agrega "(copia incompleta <fecha>)" al nombre, les quita el tag de origen y borra sus
// conectores hacia objetos de fuera, que son duplicados que creó el script.
function vArchivarCopiasIncompletas(ids, idPapelera) {
	var sql = [], fecha = vFecha();
	for (var i = 0; i < ids.length; i++) {
		var objs = vObjetosDe(vSubarbol(ids[i])), idx = vIndicePorId(objs), idsO = [], externos = 0;
		for (var j = 0; j < objs.length; j++) idsO.push(objs[j].id);
		var cons = vConectoresDe(idsO);
		for (var k = 0; k < cons.length; k++) if (!idx[cons[k].ini] || !idx[cons[k].fin]) { vSqlBorrarConector(cons[k], sql); externos++; }
		var nombre = V_PKG[ids[i]].name + " (copia incompleta " + fecha + ")";
		var g = "'" + V_PKG[ids[i]].guid + "'";
		sql.push("UPDATE t_package SET Name = " + vN(nombre) + " WHERE Package_ID = " + ids[i]);
		sql.push("UPDATE t_object SET Name = " + vN(nombre) + " WHERE ea_guid = " + g);
		sql.push("UPDATE t_objectproperties SET Value = '' WHERE Property = " + vN(TAG_VERSION_ORIGEN) +
			" AND Object_ID IN (SELECT Object_ID FROM t_object WHERE ea_guid = " + g + ")");
		vSqlMoverPaquete(ids[i], idPapelera, null, sql);
		vLog("  " + vRuta(ids[i]) + " -> Papelera de Reciclaje (" + externos + " conector(es) duplicados hacia afuera quitados).");
	}
	vEjecutarTransaccion(sql);
	for (var m = 0; m < ids.length; m++)
		if (vPadreEnBase(ids[m]) != String(idPapelera)) throw new Error("No se pudo mover a la Papelera la copia incompleta " + vRuta(ids[m]) + ". No se cambió nada.");
	vCargarPaquetes();
	Repository.RefreshModelView(parseInt(idPapelera, 10));
}
