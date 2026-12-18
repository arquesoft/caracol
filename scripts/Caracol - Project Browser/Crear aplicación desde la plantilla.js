!INC Local Scripts.EAConstants-JScript
!INC Caracol.Caracol-Versionamiento-Lib

/**
 * Crear aplicación desde la plantilla   (nueva aplicación en el TO-BE)
 * @Author: Mauricio Moya (mmoya@arquesoft.com)
 * Empresa: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Se ejecuta (clic derecho > Specialize > Scripts) sobre la carpeta Proyectos › En curso.
 *
 * Qué hace:
 *   1. Pide el nombre de la aplicación y su categoría (IT o Analítica).
 *   2. Verifica que no exista ya una aplicación con ese nombre en En curso ni en el AS-IS.
 *      Si ya está en el AS-IS, lo que corresponde es "Hacer versión editable de la aplicación".
 *   3. Copia la plantilla Proyectos › Plantillas › Aplicación a Proyectos › En curso con ese nombre.
 *   4. Renombra carpetas y diagramas internos al formato "Nombre original - Nombre de la aplicación"
 *      (lo mismo que hace "Renombrar contenido de una Aplicación").
 *   5. Deja el tag "Categoría Aplicación" con la categoría elegida.
 */

function main() {
	if (Repository.GetTreeSelectedItemType() != otPackage) {
		Session.Prompt("Seleccione en el Project Browser la carpeta Proyectos › En curso antes de ejecutar este script.", promptOK);
		return;
	}
	if (!vPuedeEjecutar()) {
		Session.Prompt("Acceso denegado. Solo el grupo '" + GRUPO_VERSIONAMIENTO + "' puede crear aplicaciones.", promptOK);
		return;
	}

	vCargarPaquetes();
	var sel = Repository.GetTreeSelectedPackage();
	var idEnCurso = vIdPorGuid(GUID_PAQUETE_PROYECTOS_EN_CURSO);
	var idPlantilla = vIdPorGuid(GUID_PAQUETE_PLANTILLA_APLICACION);
	if (idEnCurso == null || idPlantilla == null) {
		Session.Prompt("No se encontró la carpeta En curso o la plantilla de Aplicación. Revise los GUID en Caracol-Constantes.", promptOK);
		return;
	}
	if (String(sel.PackageID) != idEnCurso) {
		Session.Prompt("Este script se ejecuta sobre la carpeta " + vRuta(idEnCurso) + ".\n\n" +
			"Usted seleccionó '" + sel.Name + "'.", promptOK);
		return;
	}

	// 1. Nombre
	var nombre = Session.Input("Nombre de la nueva aplicación:");
	nombre = String(nombre == null ? "" : nombre).replace(/^\s+|\s+$/g, "");
	if (nombre == "") return;

	// 2. Categoría
	var categoria = "";
	var resp = Session.Prompt("¿La aplicación '" + nombre + "' es de categoría IT?\n\n" +
		"Sí = " + VALOR_CATEGORIA_IT + "\nNo = " + VALOR_CATEGORIA_ANALITICA + "\nCancelar = no crear nada", promptYESNOCANCEL);
	if (resp == resultYes) categoria = VALOR_CATEGORIA_IT;
	else if (resp == resultNo) categoria = VALOR_CATEGORIA_ANALITICA;
	else return;

	// 3. Que no exista
	var homonimo = vHomonimoEn(idEnCurso, nombre, null);
	if (homonimo) {
		Session.Prompt("Ya existe en " + vRuta(idEnCurso) + " una aplicación llamada '" + V_PKG[homonimo].name + "'.\n\nNo se creó nada.", promptOK);
		return;
	}
	var idIT = vIdPorGuid(GUID_PAQUETE_APLICACIONES_IT), idAna = vIdPorGuid(GUID_PAQUETE_APLICACIONES_ANALITICA);
	var enAsis = (idIT && vHomonimoEn(idIT, nombre, null)) || (idAna && vHomonimoEn(idAna, nombre, null));
	if (enAsis) {
		Session.Prompt("La aplicación '" + V_PKG[enAsis].name + "' ya existe en el AS-IS:\n" + vRuta(enAsis) + "\n\n" +
			"Para modificarla, selecciónela allí y ejecute 'Hacer versión editable de la aplicación'.\n\nNo se creó nada.", promptOK);
		return;
	}

	if (Session.Prompt("Se va a crear la aplicación '" + nombre + "' (" + categoria + ") en " + vRuta(idEnCurso) +
		" a partir de la plantilla " + vRuta(idPlantilla) + ".\n\n¿Continuar?", promptYESNO) != resultYes) return;

	startScript("Crear aplicación desde la plantilla");
	vLog("Aplicación: " + nombre + "  |  Categoría: " + categoria);
	try {
		// 4. Copiar la plantilla
		vLog("  Copiando la plantilla...");
		var plantilla = Repository.GetPackageByID(parseInt(idPlantilla, 10));
		var copia = plantilla.Clone();
		copia = Repository.GetPackageByID(copia.PackageID);
		copia.ParentID = parseInt(idEnCurso, 10);
		copia.Name = nombre;
		copia.Update();
		copia = Repository.GetPackageByID(copia.PackageID);
		if (copia.Element != null) {
			copia.Element.Name = nombre;
			copia.Element.Update();
		}

		// 5. Renombrar carpetas y diagramas internos
		vLog("  Renombrando carpetas y diagramas al formato 'Nombre original - " + nombre + "'...");
		var n = cRenombrarContenido(copia, " - " + nombre);
		vLog("    " + n + " carpeta(s) y diagrama(s) renombrados.");

		// 6. Propiedades de la aplicación
		if (copia.Element != null) {
			vSetTag(copia.Element, TAG_CATEGORIA_APLICACION, categoria, null);
			// La plantilla nunca debe traer datos de control de versión, pero por si acaso
			var tagsControl = [TAG_VERSION_EN_EDICION, TAG_VERSION_ORIGEN, TAG_MAPA_VERSION, TAG_REEMPLAZADA_POR];
			for (var i = 0; i < tagsControl.length; i++) {
				if (vTag(copia.Element, tagsControl[i]) != "" || vTagNotas(copia.Element, tagsControl[i]) != "")
					vSetTag(copia.Element, tagsControl[i], "", "");
			}
			vLog("  Tag '" + TAG_CATEGORIA_APLICACION + "' = " + categoria);
		} else {
			vLog("  " + V_WARN + " La copia no tiene elemento de paquete; ponga la categoría a mano.");
		}

		Repository.RefreshModelView(parseInt(idEnCurso, 10));
		vLog("");
		vLog(V_CHECK + " Aplicación creada: " + vRuta(idEnCurso) + " › " + nombre);
		vLog("  Siguiente paso: diligenciar las propiedades y la documentación de la aplicación.");
		endScript();
		Repository.ShowInProjectView(copia);
		Session.Prompt("Aplicación '" + nombre + "' creada en " + vRuta(idEnCurso) + ".\n\n" +
			"Siguiente paso: diligencie sus propiedades y su documentación.", promptOK);
	} catch (e) {
		vLog(V_CROSS + " Error: " + e.message);
		endScript();
		Session.Prompt("Ocurrió un error creando la aplicación. Revise la salida del script.\n\n" +
			"Si alcanzó a quedar una copia de la plantilla en En curso, muévala a la Papelera de Reciclaje.", promptOK);
	}
}

// Agrega el sufijo a todos los subpaquetes y diagramas (recursivo); devuelve cuántos cambió
function cRenombrarContenido(pkg, sufijo) {
	var count = 0;
	for (var i = 0; i < pkg.Diagrams.Count; i++) {
		var d = pkg.Diagrams.GetAt(i);
		if (!cTermina(d.Name, sufijo)) { d.Name = d.Name + sufijo; d.Update(); count++; }
	}
	for (var j = 0; j < pkg.Packages.Count; j++) {
		var sp = pkg.Packages.GetAt(j);
		if (!cTermina(sp.Name, sufijo)) { sp.Name = sp.Name + sufijo; sp.Update(); count++; }
		count += cRenombrarContenido(sp, sufijo);
	}
	return count;
}

function cTermina(s, sufijo) {
	s = String(s || "");
	return s.length >= sufijo.length && s.substring(s.length - sufijo.length) == sufijo;
}

main();