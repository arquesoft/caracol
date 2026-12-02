//!OPTION COUNT = 1

/*
 * Script Name: Generar Manual Técnico
 * Author: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Descripción:
 *   Se ejecuta (clic derecho > Specialize > Scripts) sobre una Aplicación (paquete con
 *   estereotipo "Aplicación"). Arma en Word el Manual Técnico de la aplicación, igual al que
 *   genera EA con su master document "Generación de Documento - Manual Técnico", y lo guarda
 *   en el escritorio como .docx y .pdf.
 *
 * Cómo funciona:
 *   1. Lee el master document de la aplicación (paquete con estereotipo "master document").
 *      Sus model documents, en el orden del navegador, son los capítulos. Cada model document
 *      dice qué plantilla RTF usa (tagged value RTFTemplate) y sobre qué paquete (su atributo).
 *   2. Cada plantilla RTF se traduce a "bloques" en CAPITULOS (más abajo). Si una plantilla no
 *      está en CAPITULOS, se usa CAPITULO_GENERICO.
 *   3. Un capítulo se omite si su paquete ya no existe o (con OMITIR_VACIOS) si no tiene nada
 *      que mostrar. La numeración (1, 1.1, 1.1.1) la pone Word con estilos de título, así que
 *      siempre queda consecutiva aunque se borren capítulos.
 *   4. El encabezado y el pie de página se toman de la plantilla RTF del master document
 *      (logo, tablas y textos), y el campo {ReportFilenameShort} se reemplaza por el nombre
 *      del archivo. La tabla de contenido se inserta después del capítulo marcado con
 *      tablaContenidoDespues (Control de Cambios).
 *
 * Para cambiar el documento: editar CAPITULOS (títulos, niveles, bloques) o la configuración.
 */

// ===================================================================== Configuración
var ESTEREOTIPO_APLICACION = "Aplicación";
var ESTEREOTIPO_MASTER = "master document";
var ESTEREOTIPO_MODELDOC = "model document";

var OMITIR_VACIOS = true;          // omitir capítulos sin contenido (además de los que no tienen paquete)
var GENERAR_PDF = true;            // además del .docx, exportar a PDF
var CARPETA_SALIDA = "";           // "" = escritorio del usuario
var TITULO_TABLA_CONTENIDO = "TABLA DE CONTENIDO";
var NIVELES_TABLA_CONTENIDO = 3;
var FORMATO_IMAGEN = ".png";       // imágenes de diagramas

// Márgenes de página en cm. null = los que trae la plantilla del master document.
// Ejemplo: { superior: 2, inferior: 2, izquierda: 2.5, derecha: 2 }
var MARGENES = null;

// Apariencia (tomada de las plantillas RTF de Caracol)
var FUENTE_TITULOS = "Trebuchet MS";
var FUENTE_TEXTO = "Trebuchet MS";
var FUENTE_TABLAS = "Calibri";
var TAM_TITULO = [12, 12, 11];               // puntos para nivel 1, 2, 3
var COLOR_TITULO = [[0, 0, 128], [0, 0, 128], [31, 56, 100]];
var TAM_TEXTO = 11;
var TAM_TABLA = 10;
var COLOR_ENCABEZADO_TABLA = [68, 114, 196];  // fondo del encabezado (texto blanco)
var COLOR_FILAS_TABLA = [217, 226, 243];
var COLOR_BORDES_TABLA = [142, 170, 219];

// Elementos que no se listan en las tablas de los diagramas
var TIPOS_IGNORADOS = { "Note": true, "Text": true, "Boundary": true, "Constraint": true };

/*
 * Capítulos, por nombre de plantilla RTF del model document.
 *   titulo   : texto del título (vacío = sin título). nivel: 1, 2 o 3. sinNumero: título sin numerar.
 *   padre    : {titulo, nivel} que debe preceder al capítulo (se agrega si no está ya abierto).
 *   bloques  : lo que se escribe, en orden. Tipos:
 *     {tipo:"texto", texto:"... {APLICACION} ..."}
 *     {tipo:"documento"}           documento enlazado (Linked Document) del paquete
 *     {tipo:"notas"}               notas del paquete
 *     {tipo:"titulo", texto, nivel}
 *     {tipo:"diagramas", tituloDiagrama: nivel|0, imagen: true|false,
 *        tabla: [ {titulo, campo: "Name"|"Notes"|"tag:<nombre>"|""} ... ] }
 *   tablaContenidoDespues: true para insertar la tabla de contenido después del capítulo.
 *   nuncaOmitir: true para escribirlo aunque esté vacío.
 */
var CAPITULOS = {
	"Manual Técnico - Control de Cambios": {
		titulo: "", bloques: [{ tipo: "documento" }], tablaContenidoDespues: true, nuncaOmitir: true
	},
	"Manual Técnico - Propósito": {
		titulo: "PROPÓSITO", nivel: 1, nuncaOmitir: true,
		bloques: [{ tipo: "texto", texto: "Este documento tiene como propósito visualizar cada uno de los componentes técnicos que hacen parte de la aplicación {APLICACION}." }]
	},
	"Manual Técnico - Proceso de Negocio": {
		titulo: "PROCESO DE NEGOCIO INVOLUCRADO", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	"Manual Técnico - Modelo de Datos": {
		titulo: "MODELO DE DATOS", nivel: 1,
		bloques: [{ tipo: "notas" },
			{ tipo: "titulo", texto: "Modelo Entidad Relación", nivel: 2 },
			{ tipo: "diagramas", tituloDiagrama: 3, imagen: true }]
	},
	"Manual Técnico - Definición de Tablas": {
		titulo: "Definición de las tablas", nivel: 2, padre: { titulo: "MODELO DE DATOS", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 3, imagen: false,
			tabla: [{ titulo: "Tabla", campo: "Name", ancho: 35 }, { titulo: "Descripción", campo: "Notes", ancho: 65 }] }]
	},
	"Manual Técnico - Aplicación": {
		titulo: "APLICACIÓN", nivel: 1, nuncaOmitir: true, bloques: [{ tipo: "notas" }]
	},
	"Manual Técnico - Diagrama de Componentes": {
		titulo: "Diagrama de componentes", nivel: 2, padre: { titulo: "APLICACIÓN", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: true }]
	},
	"Manual Técnico - Diagrama de Despliegue": {
		titulo: "Diagrama de despliegue", nivel: 2, padre: { titulo: "APLICACIÓN", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: true }]
	},
	"Manual Técnico - Inventario de Proyectos": {
		titulo: "Proyectos", nivel: 3, padre: { titulo: "Inventario de la solución", nivel: 2 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 28 }, { titulo: "Tipo", campo: "tag:Tipo de Componente", ancho: 22 },
				{ titulo: "Descripción", campo: "Notes", ancho: 50 }] }]
	},
	"Manual Técnico - Inventario Servicios": {
		titulo: "Servicios", nivel: 3, padre: { titulo: "Inventario de la solución", nivel: 2 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 28 }, { titulo: "Tipo", campo: "", ancho: 22 },
				{ titulo: "Descripción", campo: "", ancho: 50 }] }]
	},
	"Manual Técnico - Interfaces y Servicios": {
		titulo: "INTERFACES Y SERVICIOS", nivel: 1,
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 22 }, { titulo: "Tipo", campo: "tag:Petición HTTP", ancho: 22 },
				{ titulo: "Descripción Detallada", campo: "Notes", ancho: 56 }] }]
	},
	"Manual Técnico - Proceso de instalación": {
		titulo: "PROCESO DE INSTALACIÓN", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	"Manual Técnico - Consideraciones especiales": {
		titulo: "CONSIDERACIONES ESPECIALES", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	"Manual Técnico - Respaldo": {
		titulo: "RESPALDO DE LA APLICACIÓN", nivel: 1, bloques: [{ tipo: "documento" }]
	}
};
// Para plantillas que no estén en CAPITULOS: título = nombre del model document en mayúsculas
var CAPITULO_GENERICO = {
	nivel: 1,
	bloques: [{ tipo: "notas" }, { tipo: "documento" }, { tipo: "diagramas", tituloDiagrama: 2, imagen: true }]
};

// ===================================================================== Constantes EA / Word
var otPackage = 5;
var wdCollapseEnd = 0, wdReplaceAll = 2, wdFindStop = 0, wdPageBreak = 7, wdLineBreak = 6;
var wdFormatDocumentDefault = 16, wdExportFormatPDF = 17, wdAlertsNone = 0;
var wdStyleNormal = -1, wdStyleHeading = [0, -2, -3, -4];
var wdHeaderFooterPrimary = 1, wdListNumberStyleArabic = 0, wdTrailingTab = 0;
var wdAutoFitWindow = 2, wdCellAlignVerticalCenter = 1;

// ===================================================================== Utilidades
var FSO = new ActiveXObject("Scripting.FileSystemObject");
var TEMP = "";
var avisos = [];

function out(msg) { Session.Output(msg); }
function rgb(c) { return c[0] + c[1] * 256 + c[2] * 65536; }
function cm(v) { return v * 28.3465; }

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

function fechaArchivo() {
	var d = new Date();
	function p(n) { return (n < 10 ? "0" : "") + n; }
	return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes());
}

function limpiarNombre(s) { return ("" + s).replace(/[\\\/:\*\?"<>\|]/g, "_"); }

function tieneEstereotipo(objeto, st) {
	var lista = ("" + (objeto.StereotypeEx || objeto.Stereotype || "")).split(",");
	for (var i = 0; i < lista.length; i++) {
		var s = lista[i];
		if (s.indexOf("::") >= 0) s = s.substr(s.indexOf("::") + 2);
		if (s.toLowerCase() == st.toLowerCase()) return true;
	}
	return false;
}

function textoPlano(notas) {
	if (!notas) return "";
	var t;
	try { t = Repository.GetFormatFromField("TXT", notas); } catch (e) { t = notas; }
	return ("" + t).replace(/\r\n/g, "\r").replace(/\n/g, "\r").replace(/^\s+|\s+$/g, "");
}

function guardarTexto(ruta, texto) {
	var st = new ActiveXObject("ADODB.Stream");
	st.Type = 2;
	st.Charset = "windows-1252";
	st.Open();
	st.WriteText(texto);
	st.SaveToFile(ruta, 2);
	st.Close();
}

function guardarBase64(ruta, b64) {
	var x = new ActiveXObject("MSXML2.DOMDocument.6.0");
	var el = x.createElement("b");
	el.dataType = "bin.base64";
	el.text = b64;
	var st = new ActiveXObject("ADODB.Stream");
	st.Type = 1;
	st.Open();
	st.Write(el.nodeTypedValue);
	st.SaveToFile(ruta, 2);
	st.Close();
}

var contadorTemp = 0;
function archivoTemp(ext) { contadorTemp++; return TEMP + "\\t" + contadorTemp + ext; }

// RTF de una plantilla de documentos de EA (solo SQL Server): se descomprime en el servidor
function rtfDePlantilla(nombre) {
	var n = nombre.replace(/'/g, "''");
	var b = "CAST(BinContent AS varbinary(max))";
	var off = "31 + CAST(SUBSTRING(" + b + ",27,1) AS int) + 256*CAST(SUBSTRING(" + b + ",28,1) AS int) + CAST(SUBSTRING(" + b + ",29,1) AS int) + 256*CAST(SUBSTRING(" + b + ",30,1) AS int)";
	var csize = "CAST(SUBSTRING(" + b + ",19,1) AS bigint) + 256*CAST(SUBSTRING(" + b + ",20,1) AS bigint) + 65536*CAST(SUBSTRING(" + b + ",21,1) AS bigint) + 16777216*CAST(SUBSTRING(" + b + ",22,1) AS bigint)";
	var q = "SELECT REPLACE(REPLACE(SUBSTRING(d.u, CHARINDEX('bin.base64', d.u) + 12, CHARINDEX('</SSDocument.Document>', d.u) - CHARINDEX('bin.base64', d.u) - 12), CHAR(10), ''), CHAR(13), '') AS b64 " +
		"FROM (SELECT CAST(DECOMPRESS(0x1F8B08000000000000FF + SUBSTRING(" + b + ", " + off + ", " + csize + ") + SUBSTRING(" + b + ",15,4) + SUBSTRING(" + b + ",23,4)) AS nvarchar(max)) AS u " +
		"FROM t_document WHERE DocName = '" + n + "' AND DocType = 'SSDOCSTYLE') d";
	var filas = [];
	try { filas = sql(q); } catch (e) { filas = []; }
	if (!filas.length || !filas[0].b64) return "";
	var ruta = archivoTemp(".rtf");
	guardarBase64(ruta, filas[0].b64);
	return ruta;
}

function valorTag(el, nombre) {
	try {
		var tv = el.TaggedValues.GetByName(nombre);
		if (tv) return "" + tv.Value;
	} catch (e) { }
	return "";
}

function campoElemento(el, campo) {
	if (!campo) return "";
	if (campo == "Name") return el.Name;
	if (campo == "Notes") return textoPlano(el.Notes);
	if (campo == "Alias") return el.Alias;
	if (campo == "Stereotype") return el.Stereotype;
	if (campo.indexOf("tag:") == 0) return valorTag(el, campo.substr(4));
	return "";
}

// Diagramas del paquete y sus subpaquetes, en el orden del navegador
function diagramasDe(pkg, lista) {
	if (!lista) lista = [];
	var ds = [];
	for (var i = 0; i < pkg.Diagrams.Count; i++) ds.push(pkg.Diagrams.GetAt(i));
	ds.sort(function (a, b) { return (a.TreePos - b.TreePos) || (a.Name < b.Name ? -1 : (a.Name > b.Name ? 1 : 0)); });
	for (var j = 0; j < ds.length; j++) lista.push(ds[j]);
	var ps = [];
	for (var k = 0; k < pkg.Packages.Count; k++) ps.push(pkg.Packages.GetAt(k));
	ps.sort(function (a, b) { return (a.TreePos - b.TreePos) || (a.Name < b.Name ? -1 : 1); });
	for (var m = 0; m < ps.length; m++) diagramasDe(ps[m], lista);
	return lista;
}

function elementosDe(dia) {
	var res = [];
	for (var i = 0; i < dia.DiagramObjects.Count; i++) {
		var el = Repository.GetElementByID(dia.DiagramObjects.GetAt(i).ElementID);
		if (el && !TIPOS_IGNORADOS[el.Type]) res.push(el);
	}
	res.sort(function (a, b) { return a.Name < b.Name ? -1 : (a.Name > b.Name ? 1 : 0); });
	return res;
}

function documentoEnlazado(objeto) {
	try { return "" + (objeto.GetLinkedDocument() || ""); } catch (e) { return ""; }
}

// ===================================================================== Construcción en Word
var word = null, doc = null, anchoUtil = 0, altoUtil = 0, titulosAbiertos = ["", "", "", ""];

function finDoc() {
	var r = doc.Content;
	r.Collapse(wdCollapseEnd);
	return r;
}

// Deja el documento terminado en un párrafo vacío y devuelve su rango
function parrafoNuevo() {
	var ultimo = doc.Paragraphs.Last.Range;
	if (ultimo.Text != "\r") {
		doc.Content.InsertParagraphAfter();
		ultimo = doc.Paragraphs.Last.Range;
	}
	ultimo.Style = doc.Styles(wdStyleNormal);
	ultimo.ParagraphFormat.Alignment = 0;
	return ultimo;
}

function escribirParrafo(texto, estilo) {
	var r = parrafoNuevo();
	r.InsertBefore(texto);
	r = doc.Paragraphs.Last.Range;
	if (estilo != null) r.Style = doc.Styles(estilo);
	doc.Content.InsertParagraphAfter();
	return r;
}

function titulo(texto, nivel, sinNumero) {
	if (!texto) return;
	if (sinNumero) {
		var r = escribirParrafo(texto, wdStyleNormal);
		r.Font.Name = FUENTE_TITULOS;
		r.Font.Size = TAM_TITULO[0];
		r.Font.Bold = true;
		r.Font.Color = rgb(COLOR_TITULO[0]);
	} else {
		escribirParrafo(texto, wdStyleHeading[nivel]);
	}
	titulosAbiertos[nivel] = texto;
	for (var i = nivel + 1; i < titulosAbiertos.length; i++) titulosAbiertos[i] = "";
}

function texto(t) {
	var lineas = ("" + t).split("\r");
	for (var i = 0; i < lineas.length; i++) escribirParrafo(lineas[i], wdStyleNormal);
}

function insertarRtf(rtf) {
	var ruta = archivoTemp(".rtf");
	guardarTexto(ruta, rtf);
	var r = parrafoNuevo();
	r.InsertFile(ruta, "", false, false, false);
	parrafoNuevo();
}

function insertarImagenDiagrama(dia) {
	var ruta = archivoTemp(FORMATO_IMAGEN);
	try {
		Repository.GetProjectInterface().PutDiagramImageToFile(dia.DiagramGUID, ruta, 1);
	} catch (e) { avisos.push("No se pudo exportar el diagrama '" + dia.Name + "'"); return; }
	if (!FSO.FileExists(ruta)) { avisos.push("No se pudo exportar el diagrama '" + dia.Name + "'"); return; }
	var r = parrafoNuevo();
	r.ParagraphFormat.Alignment = 1;
	var img = doc.InlineShapes.AddPicture(ruta, false, true, r);
	img.LockAspectRatio = -1;
	if (img.Width > anchoUtil) img.Width = anchoUtil;
	if (img.Height > altoUtil) img.Height = altoUtil;
	doc.Content.InsertParagraphAfter();
}

function insertarTabla(columnas, elementos) {
	var r = parrafoNuevo();
	var t = doc.Tables.Add(r, elementos.length + 1, columnas.length);
	t.Borders.Enable = true;
	t.Borders.OutsideColor = rgb(COLOR_BORDES_TABLA);
	t.Borders.InsideColor = rgb(COLOR_BORDES_TABLA);
	t.Range.Font.Name = FUENTE_TABLAS;
	t.Range.Font.Size = TAM_TABLA;
	t.Range.ParagraphFormat.SpaceAfter = 0;
	t.Range.ParagraphFormat.SpaceBefore = 0;
	var total = 0, c;
	for (c = 0; c < columnas.length; c++) total += columnas[c].ancho || 1;
	for (c = 0; c < columnas.length; c++) {
		t.Columns(c + 1).PreferredWidthType = 3;     // puntos
		t.Columns(c + 1).PreferredWidth = anchoUtil * (columnas[c].ancho || 1) / total;
		var cel = t.Cell(1, c + 1);
		cel.Range.Text = columnas[c].titulo;
		cel.Range.Font.Bold = true;
		cel.Range.Font.Color = rgb([255, 255, 255]);
		cel.Shading.BackgroundPatternColor = rgb(COLOR_ENCABEZADO_TABLA);
		cel.VerticalAlignment = wdCellAlignVerticalCenter;
	}
	t.Rows(1).HeadingFormat = true;
	for (var f = 0; f < elementos.length; f++) {
		for (c = 0; c < columnas.length; c++) {
			var celda = t.Cell(f + 2, c + 1);
			celda.Range.Text = campoElemento(elementos[f], columnas[c].campo);
			celda.Shading.BackgroundPatternColor = rgb(COLOR_FILAS_TABLA);
			if (columnas[c].campo == "Name") celda.Range.Font.Bold = true;
		}
	}
	doc.Content.InsertParagraphAfter();
}

function configurarEstilos() {
	var normal = doc.Styles(wdStyleNormal);
	normal.Font.Name = FUENTE_TEXTO;
	normal.Font.Size = TAM_TEXTO;
	normal.ParagraphFormat.SpaceAfter = 6;

	var lt = doc.ListTemplates.Add(true);
	var formatos = ["", "%1.", "%1.%2", "%1.%2.%3"];
	for (var n = 1; n <= 3; n++) {
		var est = doc.Styles(wdStyleHeading[n]);
		est.Font.Name = FUENTE_TITULOS;
		est.Font.Size = TAM_TITULO[n - 1];
		est.Font.Bold = true;
		est.Font.Italic = false;
		est.Font.Color = rgb(COLOR_TITULO[n - 1]);
		est.ParagraphFormat.SpaceBefore = 12;
		est.ParagraphFormat.SpaceAfter = 6;
		est.ParagraphFormat.KeepWithNext = true;
		var lv = lt.ListLevels(n);
		lv.NumberFormat = formatos[n];
		lv.NumberStyle = wdListNumberStyleArabic;
		lv.TrailingCharacter = wdTrailingTab;
		lv.StartAt = 1;
		lv.NumberPosition = 0;
		lv.TextPosition = cm(0.6 + 0.4 * n);
		lv.TabPosition = cm(0.6 + 0.4 * n);
		lv.ResetOnHigher = n - 1;
		lv.LinkedStyle = est.NameLocal;
	}
}

function ajustarPagina() {
	var ps = doc.Sections(1).PageSetup;
	if (MARGENES) {
		ps.TopMargin = cm(MARGENES.superior);
		ps.BottomMargin = cm(MARGENES.inferior);
		ps.LeftMargin = cm(MARGENES.izquierda);
		ps.RightMargin = cm(MARGENES.derecha);
	}
	anchoUtil = ps.PageWidth - ps.LeftMargin - ps.RightMargin;
	altoUtil = (ps.PageHeight - ps.TopMargin - ps.BottomMargin) * 0.8;
}

function reemplazarEnRango(rango, buscar, poner) {
	var f = rango.Find;
	f.ClearFormatting();
	f.Replacement.ClearFormatting();
	f.Execute(buscar, false, false, false, false, false, true, wdFindStop, false, poner, wdReplaceAll);
}

function prepararEncabezadoPie(nombreArchivo) {
	for (var s = 1; s <= doc.Sections.Count; s++) {
		var sec = doc.Sections(s);
		var rangos = [sec.Headers(wdHeaderFooterPrimary).Range, sec.Footers(wdHeaderFooterPrimary).Range];
		for (var k = 0; k < rangos.length; k++) {
			var rg = rangos[k];
			for (var i = rg.Fields.Count; i >= 1; i--) {
				var fld = rg.Fields(i);
				if (("" + fld.Code.Text).indexOf("ReportFilenameShort") >= 0) fld.Unlink();
			}
			reemplazarEnRango(rg, "{ReportFilenameShort}", nombreArchivo);
			reemplazarEnRango(rg, "«ReportFilenameShort»", nombreArchivo);
			reemplazarEnRango(rg, "ReportFilenameShort", nombreArchivo);
		}
	}
}

// Documento nuevo con el encabezado/pie de la plantilla del master document
function crearDocumento(plantillaMaster) {
	var rtf = plantillaMaster ? rtfDePlantilla(plantillaMaster) : "";
	if (rtf) {
		doc = word.Documents.Open(rtf, false, false, false);
		doc.Content.Delete();
	} else {
		if (plantillaMaster) avisos.push("No se pudo leer la plantilla '" + plantillaMaster + "': el documento queda sin el encabezado y pie de la plantilla.");
		doc = word.Documents.Add();
		var ps = doc.Sections(1).PageSetup;
		ps.PaperSize = 7;                                   // A4
		var pie = doc.Sections(1).Footers(wdHeaderFooterPrimary).Range;
		pie.Text = "Documento: ReportFilenameShort\tPágina ";
		pie.Collapse(wdCollapseEnd);
		pie.Fields.Add(pie, 33);                            // PAGE
	}
}

// ===================================================================== Lectura del master document
function buscarMaster(appPkg) {
	for (var i = 0; i < appPkg.Packages.Count; i++) {
		var p = appPkg.Packages.GetAt(i);
		if (p.Element && tieneEstereotipo(p.Element, ESTEREOTIPO_MASTER)) return p;
	}
	return null;
}

function leerCapitulos(master) {
	var lista = [];
	for (var i = 0; i < master.Elements.Count; i++) {
		var el = master.Elements.GetAt(i);
		if (!tieneEstereotipo(el, ESTEREOTIPO_MODELDOC)) continue;
		var plantilla = valorTag(el, "RTFTemplate");
		var paquete = null;
		for (var a = 0; a < el.Attributes.Count; a++) {
			var at = el.Attributes.GetAt(a);
			var oid = parseInt(at.ClassifierID, 10);
			if (oid > 0) {
				var obj = null;
				try { obj = Repository.GetElementByID(oid); } catch (e) { obj = null; }
				if (obj && obj.Type == "Package") {
					try { paquete = Repository.GetPackageByGuid(obj.ElementGUID); } catch (e2) { paquete = null; }
				}
			}
			if (paquete) break;
		}
		lista.push({ nombre: el.Name, orden: el.TreePos, plantilla: plantilla, paquete: paquete });
	}
	lista.sort(function (a, b) { return a.orden - b.orden; });
	return lista;
}

// ¿El capítulo tiene algo que mostrar?
function tieneContenido(cap, def) {
	var pkg = cap.paquete;
	for (var i = 0; i < def.bloques.length; i++) {
		var b = def.bloques[i];
		if (b.tipo == "texto") return true;
		if (b.tipo == "documento" && documentoEnlazado(pkg.Element).length > 0) return true;
		if (b.tipo == "notas" && textoPlano(pkg.Notes).length > 0) return true;
		if (b.tipo == "diagramas") {
			var ds = diagramasDe(pkg);
			for (var d = 0; d < ds.length; d++) if (ds[d].DiagramObjects.Count > 0) return true;
		}
	}
	return false;
}

function escribirCapitulo(cap, def, nombreApp) {
	if (def.padre && titulosAbiertos[def.padre.nivel] != def.padre.titulo) titulo(def.padre.titulo, def.padre.nivel);
	titulo(def.titulo, def.nivel, def.sinNumero);
	var pkg = cap.paquete;
	for (var i = 0; i < def.bloques.length; i++) {
		var b = def.bloques[i];
		if (b.tipo == "texto") texto(b.texto.replace(/\{APLICACION\}/g, nombreApp));
		else if (b.tipo == "titulo") titulo(b.texto, b.nivel);
		else if (b.tipo == "notas") { var nt = textoPlano(pkg.Notes); if (nt) texto(nt); }
		else if (b.tipo == "documento") { var rtf = documentoEnlazado(pkg.Element); if (rtf) insertarRtf(rtf); }
		else if (b.tipo == "diagramas") {
			var ds = diagramasDe(pkg);
			for (var d = 0; d < ds.length; d++) {
				var dia = ds[d];
				if (dia.DiagramObjects.Count == 0) continue;
				if (b.tituloDiagrama) titulo(dia.Name, b.tituloDiagrama);
				if (b.imagen) insertarImagenDiagrama(dia);
				if (b.tabla) {
					var els = elementosDe(dia);
					if (els.length) insertarTabla(b.tabla, els);
				}
			}
		}
	}
}

function insertarTablaContenido() {
	var r = escribirParrafo(TITULO_TABLA_CONTENIDO, wdStyleNormal);
	r.Font.Name = FUENTE_TITULOS;
	r.Font.Size = TAM_TITULO[0];
	r.Font.Bold = true;
	r.Font.Color = rgb(COLOR_TITULO[0]);
	var rr = parrafoNuevo();
	doc.TablesOfContents.Add(rr, true, 1, NIVELES_TABLA_CONTENIDO);
	var fin = parrafoNuevo();
	fin.InsertBreak(wdPageBreak);
}

// ===================================================================== Principal
function OnProjectBrowserScript() {
	Repository.EnsureOutputVisible("Script");
	Repository.ClearOutput("Script");

	// 1. Aplicación seleccionada (o su master document)
	var appPkg = null;
	if (Repository.GetTreeSelectedItemType() == otPackage) appPkg = Repository.GetTreeSelectedPackage();
	if (appPkg && appPkg.Element && tieneEstereotipo(appPkg.Element, ESTEREOTIPO_MASTER) && appPkg.ParentID)
		appPkg = Repository.GetPackageByID(appPkg.ParentID);
	if (!appPkg || !appPkg.Element || !tieneEstereotipo(appPkg.Element, ESTEREOTIPO_APLICACION)) {
		Session.Prompt("Este script se ejecuta sobre una Aplicación (paquete con estereotipo '" + ESTEREOTIPO_APLICACION +
			"'). Seleccione la aplicación en el navegador y vuelva a ejecutarlo.", 1);
		return;
	}
	var nombreApp = appPkg.Name;
	var master = buscarMaster(appPkg);
	if (!master) {
		Session.Prompt("La aplicación '" + nombreApp + "' no tiene un paquete con estereotipo '" + ESTEREOTIPO_MASTER + "'.", 1);
		return;
	}
	out(">>> Manual Técnico de '" + nombreApp + "' (master document: " + master.Name + ")");

	// 2. Capítulos a escribir
	var capitulos = leerCapitulos(master), plan = [];
	for (var i = 0; i < capitulos.length; i++) {
		var cap = capitulos[i];
		var def = CAPITULOS[cap.plantilla];
		if (!def) {
			def = { titulo: cap.nombre.toUpperCase(), nivel: CAPITULO_GENERICO.nivel, bloques: CAPITULO_GENERICO.bloques };
			avisos.push("La plantilla '" + cap.plantilla + "' de '" + cap.nombre + "' no está en CAPITULOS: se usa el formato genérico.");
		}
		if (!cap.paquete) { out("  - " + cap.nombre + ": se omite (el paquete ya no existe)"); continue; }
		if (OMITIR_VACIOS && !def.nuncaOmitir && !tieneContenido(cap, def)) { out("  - " + cap.nombre + ": se omite (sin contenido)"); continue; }
		plan.push({ cap: cap, def: def });
		out("  + " + cap.nombre);
	}
	if (!plan.length) { Session.Prompt("No hay capítulos con contenido para generar.", 1); return; }

	// 3. Word
	var carpeta = CARPETA_SALIDA || new ActiveXObject("WScript.Shell").SpecialFolders("Desktop");
	var base = carpeta + "\\Manual Técnico - " + limpiarNombre(nombreApp) + " - " + fechaArchivo();
	var nombreArchivo = FSO.GetFileName(base + ".docx");
	TEMP = FSO.GetSpecialFolder(2) + "\\ManualTecnico_" + new Date().getTime();
	FSO.CreateFolder(TEMP);

	var plantillaMaster = master.Element ? valorTag(master.Element, "RTFTemplate") : "";
	word = new ActiveXObject("Word.Application");
	word.Visible = false;
	word.DisplayAlerts = wdAlertsNone;
	try {
		crearDocumento(plantillaMaster);
		ajustarPagina();
		configurarEstilos();
		prepararEncabezadoPie(nombreArchivo);

		var tocHecha = false;
		for (var k = 0; k < plan.length; k++) {
			out("  Escribiendo: " + plan[k].cap.nombre);
			escribirCapitulo(plan[k].cap, plan[k].def, nombreApp);
			if (plan[k].def.tablaContenidoDespues && !tocHecha) { insertarTablaContenido(); tocHecha = true; }
		}
		if (!tocHecha) {
			// sin Control de Cambios: la tabla de contenido va al principio
			var ini = doc.Range(0, 0);
			ini.InsertParagraphBefore();
			var r0 = doc.Paragraphs(1).Range;
			doc.TablesOfContents.Add(r0, true, 1, NIVELES_TABLA_CONTENIDO);
		}
		if (doc.TablesOfContents.Count) doc.TablesOfContents(1).Update();
		doc.Fields.Update();

		doc.SaveAs2(base + ".docx", wdFormatDocumentDefault);
		out("  Guardado: " + base + ".docx");
		if (GENERAR_PDF) {
			doc.ExportAsFixedFormat(base + ".pdf", wdExportFormatPDF, false);
			out("  Guardado: " + base + ".pdf");
		}
	} catch (e) {
		out("ERROR: " + (e.message || e.description || e));
		avisos.push("La generación se detuvo por un error: " + (e.message || e.description || e));
	} finally {
		word.Visible = true;
		try { if (doc) doc.Activate(); } catch (e3) { }
		try { FSO.DeleteFolder(TEMP, true); } catch (e4) { }
	}
	for (var w = 0; w < avisos.length; w++) out("  Aviso: " + avisos[w]);
	out(">>> Listo: " + plan.length + " capítulos.");
}

OnProjectBrowserScript();
