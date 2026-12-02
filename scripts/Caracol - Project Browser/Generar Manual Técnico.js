//!OPTION COUNT = 1

/*
 * Script Name: Generar Manual Técnico
 * Author: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Descripción:
 *   Se ejecuta (clic derecho > Specialize > Scripts) sobre una Aplicación (paquete con
 *   estereotipo "Aplicación") o sobre cualquiera de sus carpetas. Arma en Word el Manual
 *   Técnico de la aplicación sin mostrar Word, lo guarda en el escritorio como PDF (y .docx si
 *   GENERAR_WORD = true) y abre el PDF al terminar.
 *   No usa master documents, model documents ni plantillas RTF de EA.
 *
 * Cómo funciona:
 *   1. CAPITULOS (más abajo) es la lista ordenada de capítulos. Cada uno dice de qué carpeta
 *      de la aplicación sale ("Proceso de Negocio" encuentra "Proceso de Negocio" o
 *      "Proceso de Negocio - <Aplicación>", sin importar mayúsculas ni tildes; "" = el paquete
 *      de la aplicación) y qué muestra (bloques).
 *   2. Las carpetas de la aplicación que no están en CAPITULOS se agregan al final con el
 *      formato de CAPITULO_GENERICO (si INCLUIR_OTRAS_CARPETAS = true).
 *   3. Un capítulo se omite si la aplicación no tiene su carpeta o (con OMITIR_VACIOS) si no
 *      tiene nada que mostrar. La numeración (1, 1.1, 1.1.1) la pone Word con estilos de
 *      título, así que siempre queda consecutiva aunque falten capítulos.
 *   4. El encabezado y el pie de página están definidos en este script (ENCABEZADO, PIE_TEXTO,
 *      funciones construirEncabezado y construirPie). El logo está en el script
 *      "Caracol - Normal / Logo Manual Técnico" (LOGO_BASE64). La tabla de contenido se
 *      inserta después del capítulo marcado con tablaContenidoDespues (Control de Cambios).
 *   5. Las imágenes de los diagramas se insertan como EMF (vectoriales), igual que en los
 *      documentos que genera EA: no se pixelan al hacer zoom.
 *
 * Para cambiar el documento: editar CAPITULOS (títulos, niveles, bloques) o la configuración.
 */

// ===================================================================== Configuración
var ESTEREOTIPO_APLICACION = "Aplicación";
var INCLUIR_OTRAS_CARPETAS = true;  // carpetas que no están en CAPITULOS: al final, con formato genérico
var ESTEREOTIPOS_EXCLUIDOS = ["master document", "model document"];   // carpetas que nunca son capítulos

var OMITIR_VACIOS = true;          // omitir capítulos sin contenido (además de los que no tienen paquete)
var GENERAR_PDF = true;            // generar el PDF
var GENERAR_WORD = false;          // guardar también el .docx (Word nunca se muestra en pantalla)
var ABRIR_AL_TERMINAR = true;      // abrir el resultado (PDF, o el .docx si no hay PDF) con el programa predeterminado
var CARPETA_SALIDA = "";           // "" = escritorio del usuario
var TITULO_TABLA_CONTENIDO = "TABLA DE CONTENIDO";
var NIVELES_TABLA_CONTENIDO = 3;
var FORMATO_IMAGEN = ".emf";       // imágenes de diagramas: ".emf" vectorial (no se pixela), ".png" mapa de bits

// Página A4. Márgenes en cm (los de las plantillas RTF de Caracol)
var MARGENES = { superior: 1.27, inferior: 1.27, izquierda: 1.9, derecha: 1.9 };

// Encabezado y pie de página (los arman construirEncabezado y construirPie)
//   Encabezado: tabla de 3 columnas
//   | logo | titulo                | datos[0] |
//   |      | subtitulo             | datos[1] |
//   |      |                       | datos[2] |
var ENCABEZADO = {
	titulo: "MANUAL TÉCNICO",
	subtitulo: "MACROPROCESO CICLO DE VIDA DE APLICACIONES",
	datos: ["Código Documento: GTI-CVA-003", "Vigencia desde: 01/02/2021", "Versión 4.0"],
	anchos: [22, 48, 30],          // % del ancho útil de cada columna
	logoAltoCm: 1.5,               // alto del logo
	tamTitulo: 12, tamTexto: 9     // puntos
};
var PIE_TEXTO = "Documento: {ARCHIVO}";   // {ARCHIVO} = nombre del archivo generado; a la derecha va "Página X de Y"
var TAM_PIE = 8;
// Logo del encabezado: LOGO_BASE64 (imagen PNG o JPG en base64) está en este otro script
!INC Caracol - Normal.Logo Manual Técnico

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
 * Capítulos del manual, en orden.
 *   nombre   : (opcional) nombre del capítulo en la salida del script; si falta se usa titulo.
 *   carpeta  : carpeta de la aplicación de donde sale el capítulo ("" = el paquete de la aplicación).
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
var CAPITULOS = [
	{
		nombre: "Control de Cambios", carpeta: "", titulo: "", bloques: [{ tipo: "documento" }], tablaContenidoDespues: true, nuncaOmitir: true
	},
	{
		carpeta: "", titulo: "PROPÓSITO", nivel: 1, nuncaOmitir: true,
		bloques: [{ tipo: "texto", texto: "Este documento tiene como propósito visualizar cada uno de los componentes técnicos que hacen parte de la aplicación {APLICACION}." }]
	},
	{
		carpeta: "Proceso de Negocio", titulo: "PROCESO DE NEGOCIO INVOLUCRADO", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	{
		carpeta: "Modelo de Datos", titulo: "MODELO DE DATOS", nivel: 1,
		bloques: [{ tipo: "notas" },
			{ tipo: "titulo", texto: "Modelo Entidad Relación", nivel: 2 },
			{ tipo: "diagramas", tituloDiagrama: 3, imagen: true }]
	},
	{
		carpeta: "Modelo de Datos", titulo: "Definición de las tablas", nivel: 2, padre: { titulo: "MODELO DE DATOS", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Tabla", campo: "Name", ancho: 35 }, { titulo: "Descripción", campo: "Notes", ancho: 65 }] }]
	},
	{
		carpeta: "", titulo: "APLICACIÓN", nivel: 1, nuncaOmitir: true, bloques: [{ tipo: "notas" }]
	},
	{
		carpeta: "Diagrama de Componentes", titulo: "Diagrama de componentes", nivel: 2, padre: { titulo: "APLICACIÓN", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: true }]
	},
	{
		carpeta: "Diagrama de Despliegue", titulo: "Diagrama de despliegue", nivel: 2, padre: { titulo: "APLICACIÓN", nivel: 1 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: true }]
	},
	{
		carpeta: "Inventario de Proyectos", titulo: "Proyectos", nivel: 3, padre: { titulo: "Inventario de la solución", nivel: 2 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 28 }, { titulo: "Tipo", campo: "tag:Tipo de Componente", ancho: 22 },
				{ titulo: "Descripción", campo: "Notes", ancho: 50 }] }]
	},
	{
		carpeta: "Inventario de Servicios", titulo: "Servicios", nivel: 3, padre: { titulo: "Inventario de la solución", nivel: 2 },
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 28 }, { titulo: "Tipo", campo: "", ancho: 22 },
				{ titulo: "Descripción", campo: "", ancho: 50 }] }]
	},
	{
		carpeta: "Interfaces y Servicios", titulo: "INTERFACES Y SERVICIOS", nivel: 1,
		bloques: [{ tipo: "diagramas", tituloDiagrama: 0, imagen: false,
			tabla: [{ titulo: "Nombre", campo: "Name", ancho: 22 }, { titulo: "Tipo", campo: "tag:Petición HTTP", ancho: 22 },
				{ titulo: "Descripción Detallada", campo: "Notes", ancho: 56 }] }]
	},
	{
		carpeta: "Proceso de instalación", titulo: "PROCESO DE INSTALACIÓN", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	{
		carpeta: "Consideraciones especiales", titulo: "CONSIDERACIONES ESPECIALES", nivel: 1, bloques: [{ tipo: "documento" }]
	},
	{
		carpeta: "Respaldo de la Aplicación", titulo: "RESPALDO DE LA APLICACIÓN", nivel: 1, bloques: [{ tipo: "documento" }]
	}
];

// Para carpetas de la aplicación que no estén en CAPITULOS: título = nombre de la carpeta en mayúsculas
var CAPITULO_GENERICO = {
	nivel: 1,
	bloques: [{ tipo: "notas" }, { tipo: "documento" }, { tipo: "diagramas", tituloDiagrama: 2, imagen: true }]
};

// ===================================================================== Constantes EA / Word
var otPackage = 5;
var wdCollapseEnd = 0, wdReplaceAll = 2, wdFindStop = 0, wdPageBreak = 7, wdLineBreak = 6;
var wdFormatDocumentDefault = 16, wdExportFormatPDF = 17, wdAlertsNone = 0, wdDoNotSaveChanges = 0;
var wdStyleNormal = -1, wdStyleHeading = [0, -2, -3, -4];
var wdHeaderFooterPrimary = 1, wdListNumberStyleArabic = 0, wdTrailingTab = 0;
var wdAutoFitWindow = 2, wdCellAlignVerticalCenter = 1;
var wdPaperA4 = 7, wdCharacter = 1, wdFieldPage = 33, wdFieldNumPages = 26;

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

// Inserta un documento enlazado (RTF). nivelBase = nivel del título del capítulo (0 = sin título)
function insertarRtf(rtf, nivelBase) {
	var ruta = archivoTemp(".rtf");
	guardarTexto(ruta, rtf);
	var r = parrafoNuevo();
	var inicio = r.Start;
	r.InsertFile(ruta, "", false, false, false);
	normalizarTitulos(doc.Range(inicio, doc.Content.End), nivelBase || 0);
	parrafoNuevo();
}

// Los títulos que traen los documentos enlazados vienen con su propia numeración (p. ej. "3.1"
// de la plantilla vieja). Se les quita y se ponen con los estilos de título del manual, un nivel
// por debajo del capítulo, para que la numeración y la tabla de contenido queden consecutivas.
// Los títulos vacíos pasan a texto normal. Si el capítulo no tiene título (nivelBase 0) o el
// nivel pasaría de 3, quedan como texto en negrita sin número.
function normalizarTitulos(rango, nivelBase) {
	var titulos = [], minimo = 10;
	for (var en = new Enumerator(rango.Paragraphs); !en.atEnd(); en.moveNext()) {
		var p = en.item();
		var nv = p.OutlineLevel;                            // 1..9 = título, 10 = texto
		if (nv >= 1 && nv <= 9) { titulos.push({ p: p, nv: nv }); if (nv < minimo) minimo = nv; }
	}
	for (var i = 0; i < titulos.length; i++) {
		var par = titulos[i].p;
		par.Range.ListFormat.RemoveNumbers();
		quitarNumeroEscrito(par);
		var vacio = ("" + par.Range.Text).replace(/[\s\x07\x0b\x0c]+/g, "") == "";
		par.Reset();                                        // quita formato de párrafo propio (sangrías, nivel de esquema)
		if (vacio) { par.Style = doc.Styles(wdStyleNormal); continue; }
		par.Range.Font.Reset();                             // fuente/color del manual
		var nivel = nivelBase ? nivelBase + 1 + titulos[i].nv - minimo : 0;
		if (nivel >= 1 && nivel <= 3) par.Style = doc.Styles(wdStyleHeading[nivel]);
		else { par.Style = doc.Styles(wdStyleNormal); par.Range.Font.Bold = true; }
	}
}

// Número escrito a mano al principio de un título ("3.1 Texto", "2. Texto")
function quitarNumeroEscrito(par) {
	var m = /^[ \t]*\d+(\.\d+)*\.?[ \t]+/.exec("" + par.Range.Text);
	if (!m) return;
	var r = par.Range;
	r.SetRange(r.Start, r.Start + m[0].length);
	r.Delete();
}

function insertarImagenDiagrama(dia) {
	var ruta = archivoTemp(FORMATO_IMAGEN);
	var yaAbierto = false;
	try { yaAbierto = Repository.IsTabOpen(dia.Name) > 0; } catch (e0) { yaAbierto = true; }
	try {
		Repository.GetProjectInterface().PutDiagramImageToFile(dia.DiagramGUID, ruta, 1);
	} catch (e) { avisos.push("No se pudo exportar el diagrama '" + dia.Name + "'"); return; }
	if (!yaAbierto) { try { Repository.CloseDiagram(dia.DiagramID); } catch (e1) { } }   // EA abre el diagrama al exportarlo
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

function finCelda(celda) {
	var r = celda.Range;
	r.MoveEnd(wdCharacter, -1);    // sin la marca de fin de celda
	r.Collapse(wdCollapseEnd);
	return r;
}

function textoCelda(celda, texto, negrita, tam, alineacion) {
	celda.Range.Text = texto;
	celda.Range.Font.Bold = negrita ? true : false;
	celda.Range.Font.Size = tam;
	celda.Range.ParagraphFormat.Alignment = alineacion;   // 0 izquierda, 1 centro, 2 derecha
	celda.VerticalAlignment = wdCellAlignVerticalCenter;
}

function tablaEn(rango, filas, columnas, anchos) {
	var t = rango.Tables.Add(rango, filas, columnas);
	t.Range.Font.Name = FUENTE_TABLAS;
	t.Range.ParagraphFormat.SpaceBefore = 0;
	t.Range.ParagraphFormat.SpaceAfter = 0;
	for (var c = 0; c < columnas; c++) {
		t.Columns(c + 1).PreferredWidthType = 3;            // puntos
		t.Columns(c + 1).PreferredWidth = anchoUtil * anchos[c] / 100;
	}
	return t;
}

// Encabezado: tabla con logo, título, subtítulo y datos del documento (ver ENCABEZADO)
function construirEncabezado(sec) {
	var enc = sec.Headers(wdHeaderFooterPrimary);
	enc.Range.Text = "";
	var t = tablaEn(enc.Range, 3, 3, ENCABEZADO.anchos);
	t.Borders.Enable = true;
	t.Borders.OutsideColor = rgb(COLOR_BORDES_TABLA);
	t.Borders.InsideColor = rgb(COLOR_BORDES_TABLA);
	textoCelda(t.Cell(1, 2), ENCABEZADO.titulo, true, ENCABEZADO.tamTitulo, 1);
	textoCelda(t.Cell(2, 2), ENCABEZADO.subtitulo, true, ENCABEZADO.tamTexto, 1);
	for (var i = 0; i < 3; i++) textoCelda(t.Cell(i + 1, 3), ENCABEZADO.datos[i] || "", false, ENCABEZADO.tamTexto, 0);
	t.Cell(2, 2).Merge(t.Cell(3, 2));
	t.Cell(1, 1).Merge(t.Cell(3, 1));
	var celdaLogo = t.Cell(1, 1);
	celdaLogo.VerticalAlignment = wdCellAlignVerticalCenter;
	celdaLogo.Range.ParagraphFormat.Alignment = 1;
	if (LOGO_BASE64) {
		var ruta = archivoTemp(LOGO_BASE64.indexOf("/9j/") == 0 ? ".jpg" : ".png");   // Word necesita la extensión correcta
		guardarBase64(ruta, LOGO_BASE64);
		try {
			// En el encabezado Word no deja cambiar el tamaño de la imagen ("Command failed"):
			// se inserta y se ajusta al final del cuerpo y luego se pasa a la celda.
			var temp = doc.Content;
			temp.Collapse(wdCollapseEnd);
			var img = temp.InlineShapes.AddPicture(ruta, false, true);
			var proporcion = img.Width / img.Height;
			var alto = cm(ENCABEZADO.logoAltoCm);
			var maxAncho = anchoUtil * ENCABEZADO.anchos[0] / 100 - cm(0.4);
			if (alto * proporcion > maxAncho) alto = maxAncho / proporcion;
			img.Height = alto;
			img.Width = alto * proporcion;
			var rImg = img.Range;
			finCelda(celdaLogo).FormattedText = rImg.FormattedText;
			rImg.Delete();
		} catch (e) { avisos.push("No se pudo insertar el logo del encabezado: " + (e.message || e)); }
	}
	// párrafo vacío que Word deja después de la tabla: lo más pequeño posible
	var ultimo = enc.Range.Paragraphs.Last.Range;
	ultimo.Font.Size = 2;
	ultimo.ParagraphFormat.SpaceAfter = 0;
}

// Pie: "Documento: <archivo>" a la izquierda y "Página X de Y" a la derecha
function construirPie(sec, nombreArchivo) {
	var pie = sec.Footers(wdHeaderFooterPrimary);
	pie.Range.Text = "";
	var t = tablaEn(pie.Range, 1, 2, [70, 30]);
	t.Borders.Enable = false;
	textoCelda(t.Cell(1, 1), PIE_TEXTO.replace("{ARCHIVO}", nombreArchivo), false, TAM_PIE, 0);
	var c = t.Cell(1, 2);
	textoCelda(c, "Página ", false, TAM_PIE, 2);
	doc.Fields.Add(finCelda(c), wdFieldPage);
	finCelda(c).InsertAfter(" de ");
	doc.Fields.Add(finCelda(c), wdFieldNumPages);
	t.Range.Font.Size = TAM_PIE;
	t.Range.Font.Name = FUENTE_TABLAS;
}

// Documento nuevo A4 con encabezado y pie
function crearDocumento(nombreArchivo) {
	doc = word.Documents.Add();
	var ps = doc.Sections(1).PageSetup;
	ps.PaperSize = wdPaperA4;
	ps.PageWidth = cm(21);
	ps.PageHeight = cm(29.7);
	ajustarPagina();
	construirEncabezado(doc.Sections(1));
	construirPie(doc.Sections(1), nombreArchivo);
}

// ===================================================================== Capítulos de la aplicación
// Texto en minúsculas, sin tildes y sin espacios repetidos, para comparar nombres de carpetas
function clave(texto) {
	var de = "áéíóúüñàèìòù", a = "aeiouunaeiou", t = ("" + texto).toLowerCase(), r = "";
	for (var i = 0; i < t.length; i++) {
		var k = de.indexOf(t.charAt(i));
		r += k >= 0 ? a.charAt(k) : t.charAt(i);
	}
	return r.replace(/\s+/g, " ").replace(/^ | $/g, "");
}

// Nombre de la carpeta sin el sufijo " - <Aplicación>"
function sinSufijo(nombre, nombreApp) {
	var suf = " - " + nombreApp;
	return clave(nombre).length > suf.length && clave(nombre).substr(clave(nombre).length - suf.length) == clave(suf)
		? nombre.substr(0, nombre.length - suf.length) : nombre;
}

// Carpeta hija de la aplicación llamada "<nombre>" o "<nombre> - <lo que sea>"
function buscarCarpeta(appPkg, nombre) {
	var k = clave(nombre);
	for (var i = 0; i < appPkg.Packages.Count; i++) {
		var p = appPkg.Packages.GetAt(i);
		var n = clave(p.Name);
		if (n == k || n.indexOf(k + " -") == 0) return p;
	}
	return null;
}

function excluida(pkg) {
	if (!pkg.Element) return false;
	for (var i = 0; i < ESTEREOTIPOS_EXCLUIDOS.length; i++)
		if (tieneEstereotipo(pkg.Element, ESTEREOTIPOS_EXCLUIDOS[i])) return true;
	return false;
}

// Lista de capítulos: los de CAPITULOS en su orden y luego las demás carpetas de la aplicación
function leerCapitulos(appPkg) {
	var lista = [], usadas = {};
	for (var i = 0; i < CAPITULOS.length; i++) {
		var def = CAPITULOS[i];
		var pkg = def.carpeta ? buscarCarpeta(appPkg, def.carpeta) : appPkg;
		if (pkg) usadas[pkg.PackageGUID] = true;
		lista.push({ nombre: def.nombre || def.titulo || def.carpeta, paquete: pkg, def: def });
	}
	if (!INCLUIR_OTRAS_CARPETAS) return lista;
	var otras = [];
	for (var j = 0; j < appPkg.Packages.Count; j++) {
		var p = appPkg.Packages.GetAt(j);
		if (!usadas[p.PackageGUID] && !excluida(p)) otras.push(p);
	}
	otras.sort(function (a, b) { return (a.TreePos - b.TreePos) || (a.Name < b.Name ? -1 : 1); });
	for (var o = 0; o < otras.length; o++) {
		var nombre = sinSufijo(otras[o].Name, appPkg.Name);
		lista.push({ nombre: nombre, paquete: otras[o],
			def: { titulo: nombre.toUpperCase(), nivel: CAPITULO_GENERICO.nivel, bloques: CAPITULO_GENERICO.bloques } });
		avisos.push("La carpeta '" + otras[o].Name + "' no está en CAPITULOS: se agregó al final con el formato genérico.");
	}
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
		else if (b.tipo == "documento") { var rtf = documentoEnlazado(pkg.Element); if (rtf) insertarRtf(rtf, def.titulo ? def.nivel : 0); }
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

	// 1. Aplicación seleccionada (o la aplicación de la carpeta seleccionada)
	var appPkg = null;
	if (Repository.GetTreeSelectedItemType() == otPackage) appPkg = Repository.GetTreeSelectedPackage();
	while (appPkg && !(appPkg.Element && tieneEstereotipo(appPkg.Element, ESTEREOTIPO_APLICACION)))
		appPkg = appPkg.ParentID ? Repository.GetPackageByID(appPkg.ParentID) : null;
	if (!appPkg) {
		Session.Prompt("Este script se ejecuta sobre una Aplicación (paquete con estereotipo '" + ESTEREOTIPO_APLICACION +
			"') o una de sus carpetas. Seleccione la aplicación en el navegador y vuelva a ejecutarlo.", 1);
		return;
	}
	var nombreApp = appPkg.Name;
	out(">>> Manual Técnico de '" + nombreApp + "'");

	// 2. Capítulos a escribir
	var capitulos = leerCapitulos(appPkg), plan = [];
	for (var i = 0; i < capitulos.length; i++) {
		var cap = capitulos[i], def = cap.def;
		if (!cap.paquete) { out("  - " + cap.nombre + ": se omite (la aplicación no tiene la carpeta '" + def.carpeta + "')"); continue; }
		if (OMITIR_VACIOS && !def.nuncaOmitir && !tieneContenido(cap, def)) { out("  - " + cap.nombre + ": se omite (sin contenido)"); continue; }
		plan.push({ cap: cap, def: def });
		out("  + " + cap.nombre);
	}
	if (!plan.length) { Session.Prompt("No hay capítulos con contenido para generar.", 1); return; }

	// 3. Word
	var carpeta = CARPETA_SALIDA || new ActiveXObject("WScript.Shell").SpecialFolders("Desktop");
	var base = carpeta + "\\Manual Técnico - " + limpiarNombre(nombreApp) + " - " + fechaArchivo();
	if (!GENERAR_PDF && !GENERAR_WORD) GENERAR_PDF = true;
	var rutaFinal = base + (GENERAR_PDF ? ".pdf" : ".docx");
	var nombreArchivo = FSO.GetFileName(rutaFinal);         // el que aparece en el pie de página
	TEMP = FSO.GetSpecialFolder(2) + "\\ManualTecnico_" + new Date().getTime();
	FSO.CreateFolder(TEMP);

	word = new ActiveXObject("Word.Application");
	word.Visible = false;
	word.DisplayAlerts = wdAlertsNone;
	try {
		crearDocumento(nombreArchivo);
		configurarEstilos();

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

		if (GENERAR_WORD) {
			doc.SaveAs2(base + ".docx", wdFormatDocumentDefault);
			out("  Guardado: " + base + ".docx");
		}
		if (GENERAR_PDF) {
			doc.ExportAsFixedFormat(base + ".pdf", wdExportFormatPDF, false);
			out("  Guardado: " + base + ".pdf");
		}
	} catch (e) {
		out("ERROR: " + (e.message || e.description || e));
		avisos.push("La generación se detuvo por un error: " + (e.message || e.description || e));
	} finally {
		// Word se cierra sin mostrarse y sin guardar nada más
		try { if (doc) doc.Close(wdDoNotSaveChanges); } catch (e3) { }
		try { word.Quit(wdDoNotSaveChanges); } catch (e5) { }
		doc = null; word = null;
		try { FSO.DeleteFolder(TEMP, true); } catch (e4) { }
	}
	for (var w = 0; w < avisos.length; w++) out("  Aviso: " + avisos[w]);
	out(">>> Listo: " + plan.length + " capítulos.");
	if (ABRIR_AL_TERMINAR && FSO.FileExists(rutaFinal)) {
		try { new ActiveXObject("WScript.Shell").Run("\"" + rutaFinal + "\"", 1, false); }
		catch (e6) { out("  No se pudo abrir " + rutaFinal + ": " + (e6.message || e6)); }
	}
}

OnProjectBrowserScript();
