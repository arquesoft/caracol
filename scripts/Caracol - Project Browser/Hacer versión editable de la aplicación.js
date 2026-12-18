!INC Local Scripts.EAConstants-JScript
!INC Caracol.Caracol-Versionamiento-Lib

/**
 * Hacer versión editable de la aplicación   (AS-IS -> TO-BE)
 * @Author: Mauricio Moya (mmoya@arquesoft.com)
 * Empresa: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Se ejecuta (clic derecho > Specialize > Scripts) sobre una aplicación del AS-IS:
 *   Inventario de Arquitectura › Capa de Aplicaciones › Aplicaciones (o Aplicaciones Analítica).
 *
 * Qué hace:
 *   1. Verifica que la aplicación no tenga ya una versión en edición en Proyectos › En curso
 *      (tag "Versión en edición"). Solo puede haber una a la vez.
 *   2. Copia la aplicación completa (carpetas, documentación, diagramas, componentes y demás
 *      objetos propios) a Proyectos › En curso. Los objetos externos que aparecen en los
 *      diagramas (servidores, bases de datos, servicios de otras aplicaciones...) NO se copian:
 *      la copia los sigue referenciando.
 *   3. Garantiza que la copia tenga los mismos conectores hacia objetos externos que el original.
 *   4. Marca el original con "Versión en edición" = GUID de la copia, y la copia con
 *      "Versión productiva origen" = GUID del original y el "Mapa de versión" (equivalencias),
 *      que usa después "Paso a producción de la aplicación".
 *
 * Caídas de la VPN: el original del AS-IS solo se marca en el último paso. Si la ejecución se
 * corta antes, al volver a ejecutar el script detecta la copia incompleta, la mueve a la
 * Papelera de Reciclaje (no se borra) y crea la versión editable de nuevo.
 */

function main() {
	var pkg = vAplicacionSeleccionada();
	if (pkg == null) return;

	if (!vPuedeEjecutar()) {
		Session.Prompt("Acceso denegado. Solo el grupo '" + GRUPO_VERSIONAMIENTO + "' puede crear versiones editables.", promptOK);
		return;
	}

	vCargarPaquetes();
	var pid = String(pkg.PackageID);
	var idIT = vIdPorGuid(GUID_PAQUETE_APLICACIONES_IT), idAna = vIdPorGuid(GUID_PAQUETE_APLICACIONES_ANALITICA);
	var idEnCurso = vIdPorGuid(GUID_PAQUETE_PROYECTOS_EN_CURSO);
	if (V_PKG[pid].par != idIT && V_PKG[pid].par != idAna) {
		Session.Prompt("Este script se ejecuta sobre una aplicación del AS-IS (" + vRuta(idIT) + " o " + vRuta(idAna) + ").\n\n" +
			"'" + pkg.Name + "' está en " + vRuta(V_PKG[pid].par) + ".", promptOK);
		return;
	}

	// Solo una versión en edición a la vez
	var guidEdicion = vTag(pkg.Element, TAG_VERSION_EN_EDICION);
	var avisoObsoleto = "";
	if (guidEdicion != "") {
		var enEdicion = vPaquetePorGuid(guidEdicion);
		if (enEdicion != null && vEsDescendiente(String(enEdicion.PackageID), idEnCurso)) {
			Session.Prompt("No se puede crear otra versión editable de '" + pkg.Name + "'.\n\n" +
				"Ya hay una versión en edición:\n" + vRuta(String(enEdicion.PackageID)) + "\n\n" +
				"Solo puede haber una a la vez. Cuando termine, ejecute 'Paso a producción de la aplicación' sobre esa versión.", promptOK);
			return;
		}
		avisoObsoleto = "El tag '" + TAG_VERSION_EN_EDICION + "' apuntaba a una versión que ya no está en En curso; se reemplaza.";
	}
	// Copias incompletas de una ejecución anterior que no terminó
	var restos = vCopiasIncompletas(pkg, idEnCurso, guidEdicion), esResto = {};
	for (var r = 0; r < restos.length; r++) esResto[restos[r]] = true;
	var idPapelera = vIdPorGuid(GUID_PAQUETE_PAPELERA_APLICACIONES);
	if (restos.length && !idPapelera) {
		Session.Prompt("Hay copias incompletas de '" + pkg.Name + "' pero no se encontró la carpeta Sandbox › Papelera de reciclaje › Capa de Aplicaciones › Aplicaciones. Revise Caracol-Constantes.", promptOK);
		return;
	}

	var homonimo = vHomonimoEn(idEnCurso, pkg.Name, null);
	if (homonimo && !esResto[homonimo]) {
		Session.Prompt("Ya existe en " + vRuta(idEnCurso) + " una aplicación llamada '" + V_PKG[homonimo].name + "' que no está enlazada con esta.\n\n" +
			"Resuelva ese caso a mano antes de crear la versión editable.", promptOK);
		return;
	}

	if (restos.length) {
		var lista = "";
		for (var q = 0; q < restos.length; q++) lista += "\n  - " + vRuta(restos[q]);
		if (Session.Prompt("Se encontraron copias incompletas de '" + pkg.Name + "' de una ejecución anterior que no terminó " +
			"(por ejemplo, porque se cayó la VPN):" + lista + "\n\n" +
			"Se moverán a la Papelera de Reciclaje (no se borran) y se creará la versión editable de nuevo en " + vRuta(idEnCurso) + ". ¿Continuar?", promptYESNO) != resultYes) return;
	} else if (Session.Prompt("Se va a crear una versión editable de '" + pkg.Name + "' en " + vRuta(idEnCurso) + ".\n\n" +
		"Mientras esa versión exista, no se podrá crear otra. ¿Continuar?", promptYESNO) != resultYes) return;

	startScript("Hacer versión editable de la aplicación");
	vLog("Aplicación: " + vRuta(pid));
	if (avisoObsoleto != "") vLog("  " + V_WARN + " " + avisoObsoleto);
	try {
		if (restos.length) {
			vLog("Moviendo copias incompletas a la Papelera de Reciclaje...");
			vArchivarCopiasIncompletas(restos, idPapelera);
		}
		var copia = vClonarAplicacion(pkg);
		vLog("");
		vLog(V_CHECK + " Versión editable creada: " + vRuta(String(copia.PackageID)));
		endScript();
		Repository.ShowInProjectView(copia);
		Session.Prompt("Versión editable creada en " + vRuta(String(copia.PackageID)) + ".\n\nRevise la salida del script para el detalle.", promptOK);
	} catch (e) {
		vLog(V_CROSS + " Error: " + e.message);
		vLog("   El original del AS-IS no quedó marcado. Si se cayó la conexión, vuelva a ejecutar el script cuando vuelva:");
		vLog("   detecta la copia incompleta, la mueve a la Papelera de Reciclaje y empieza de nuevo.");
		endScript();
		Session.Prompt("Ocurrió un error creando la versión editable. Revise la salida del script.", promptOK);
	}
}

main();
