!INC Local Scripts.EAConstants-JScript
!INC Caracol.Caracol-Versionamiento-Lib

/**
 * Paso a producción de la aplicación   (TO-BE -> AS-IS)
 * @Author: Mauricio Moya (mmoya@arquesoft.com)
 * Empresa: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Se ejecuta (clic derecho > Specialize > Scripts) sobre una aplicación de Proyectos › En curso.
 *
 * Primero VALIDA todo sin escribir nada. Si hay un solo problema, no mueve nada y lista los
 * problemas en la salida del script. Si todo está bien:
 *   1. Saca de la aplicación los objetos que no son propios y los ubica en el inventario:
 *        «Servidor»            -> Servidores/<tag "Ubicación Servidor">   (no puede estar repetido)
 *        «Nodo Servicio»       -> Capa de Aplicaciones › Servicios          (con sus servicios)
 *        «Nodo Servicio Nube»  -> Capa de Aplicaciones › Servicios Nube
 *        «Servicio» incrustado en un nodo del AS-IS -> junto a ese nodo
 *        «Base de datos»       -> Bases de Datos/<tag "Motor base de datos">/<nombre de la base>
 *        «Tabla»               -> la carpeta de la base del tag "Base de datos" (no puede estar repetida)
 *      Componentes, perfiles, notas, documentos y demás objetos propios se quedan en la aplicación.
 *   2a. Escenario inicial (la aplicación no viene de una versión del AS-IS):
 *        mueve la aplicación a Capa de Aplicaciones › Aplicaciones (IT) o Aplicaciones Analítica,
 *        según el tag "Categoría Aplicación". Si allá ya hay una con el mismo nombre, se bloquea.
 *   2b. Escenario normal (viene de "Hacer versión editable de la aplicación"):
 *        - En los diagramas de fuera de la aplicación, cambia la versión vieja por la nueva.
 *        - Conectores de la versión vieja hacia afuera: si la nueva ya tiene su copia, se borran;
 *          si no, se pasan a la nueva.
 *        - La versión vieja va a Papelera de Reciclaje › Capa de Aplicaciones › Aplicaciones
 *          y la nueva queda en su lugar.
 */

function main() {
	var pkg = vAplicacionSeleccionada();
	if (pkg == null) return;

	if (!vPuedeEjecutar()) {
		Session.Prompt("Acceso denegado. Solo el grupo '" + GRUPO_VERSIONAMIENTO + "' puede pasar aplicaciones a producción.", promptOK);
		return;
	}

	vCargarPaquetes();
	var pid = String(pkg.PackageID);
	var idEnCurso = vIdPorGuid(GUID_PAQUETE_PROYECTOS_EN_CURSO);
	var idIT = vIdPorGuid(GUID_PAQUETE_APLICACIONES_IT), idAna = vIdPorGuid(GUID_PAQUETE_APLICACIONES_ANALITICA);
	var idPapelera = vIdPorGuid(GUID_PAQUETE_PAPELERA_APLICACIONES);
	if (V_PKG[pid].par != idEnCurso) {
		Session.Prompt("Este script se ejecuta sobre una aplicación de " + vRuta(idEnCurso) + ".\n\n'" + pkg.Name + "' está en " + vRuta(V_PKG[pid].par) + ".", promptOK);
		return;
	}
	if (!idPapelera) {
		Session.Prompt("No se encontró la carpeta de histórico (Papelera de Reciclaje › Capa de Aplicaciones › Aplicaciones). Revise Caracol-Constantes.", promptOK);
		return;
	}

	if (Session.Prompt("Se va a validar y pasar a producción la aplicación '" + pkg.Name + "'.\n\n" +
		"Si la validación encuentra problemas, no se cambia nada. ¿Continuar?", promptYESNO) != resultYes) return;

	startScript("Paso a producción de la aplicación");
	vLog("Aplicación: " + vRuta(pid));
	vLog("Validando...");

	var errores = [];
	var el = pkg.Element;

	// --- Destino según la categoría
	var categoria = vNorm(vTag(el, TAG_CATEGORIA_APLICACION));
	var destinoId = null;
	if (categoria == vNorm(VALOR_CATEGORIA_IT)) destinoId = idIT;
	else if (categoria == vNorm(VALOR_CATEGORIA_ANALITICA)) destinoId = idAna;
	else errores.push("La aplicación no tiene el tag '" + TAG_CATEGORIA_APLICACION + "' en " + VALOR_CATEGORIA_IT + " o " + VALOR_CATEGORIA_ANALITICA + ".");

	// --- Versión anterior en el AS-IS
	var guidOrigen = vTag(el, TAG_VERSION_ORIGEN);
	var anterior = null, mapa = null;
	if (guidOrigen != "") {
		anterior = vPaquetePorGuid(guidOrigen);
		if (anterior == null) {
			errores.push("El tag '" + TAG_VERSION_ORIGEN + "' apunta a una aplicación que ya no existe (" + guidOrigen + ").");
		} else {
			var aid = String(anterior.PackageID);
			if (V_PKG[aid].par != idIT && V_PKG[aid].par != idAna) errores.push("La versión productiva de origen ya no está en el AS-IS: " + vRuta(aid) + ".");
			else if (vTag(anterior.Element, TAG_VERSION_EN_EDICION) != pkg.PackageGUID) errores.push("La versión productiva '" + vRuta(aid) + "' no tiene registrada esta aplicación como su versión en edición.");
			mapa = vLeerMapa(vTagNotas(el, TAG_MAPA_VERSION));
		}
	} else if (destinoId) {
		var homIT = vHomonimoEn(idIT, pkg.Name, null), homAna = vHomonimoEn(idAna, pkg.Name, null);
		if (homIT || homAna) errores.push("Ya existe en el AS-IS una aplicación llamada '" + pkg.Name + "' (" + vRuta(homIT || homAna) + ") y esta no viene de ella. " +
			"Si es una nueva versión, debió crearse con 'Hacer versión editable de la aplicación'.");
	}

	// --- Objetos que salen de la aplicación
	var plan = vPlanificarIntegracion(pid);
	for (var i = 0; i < plan.errores.length; i++) errores.push(plan.errores[i]);

	if (errores.length > 0) {
		vInformarErrores("No se pasó a producción. Corrija estos puntos y vuelva a ejecutar el script", errores);
		endScript();
		Session.Prompt("No se pasó a producción '" + pkg.Name + "': hay " + errores.length + " punto(s) por corregir.\n\nRevise la salida del script.", promptOK);
		return;
	}

	vLog("  " + V_CHECK + " Validación correcta. Objetos a ubicar en el inventario: " + plan.acciones.length + ".");
	vLog("  Escenario: " + (anterior ? "reemplazo de " + vRuta(String(anterior.PackageID)) : "inicial (no hay versión en el AS-IS)") + ".");

	try {
		// 1. Objetos externos al inventario
		if (plan.acciones.length) {
			vLog("Ubicando objetos en el inventario...");
			vEjecutarIntegracion(plan);
		}

		var fecha = vFecha(), usuario = vUsuario();
		if (anterior) {
			// 2b. Reemplazo de la versión anterior
			var aid2 = String(anterior.PackageID);
			var posAnterior = anterior.TreePos, padreAnterior = V_PKG[aid2].par;
			vLog("Reemplazando la versión anterior en diagramas y conectores...");
			var r = vReemplazarVersion(aid2, pid, mapa);
			vLog("  Diagramas actualizados: " + r.diagramas + ". Conectores borrados (copias): " + r.conectoresBorrados +
				", re-apuntados: " + r.conectoresReapuntados + ", en la versión archivada: " + r.conectoresQuedan + ".");

			vSetTag(anterior.Element, TAG_VERSION_EN_EDICION, "", null);
			vSetTag(anterior.Element, TAG_REEMPLAZADA_POR, pkg.PackageGUID, "Reemplazada el " + fecha + " por " + usuario);
			vMoverPaquete(aid2, idPapelera, null);
			vLog("  Versión anterior archivada en " + vRuta(aid2) + ".");

			var destinoFinal = (destinoId == padreAnterior) ? padreAnterior : destinoId;
			vMoverPaquete(pid, destinoFinal, destinoFinal == padreAnterior ? posAnterior : null);
		} else {
			// 2a. Escenario inicial
			vMoverPaquete(pid, destinoId, null);
		}

		// 3. Limpieza de los tags de control en la nueva versión productiva
		vSetTag(el, TAG_VERSION_ORIGEN, "", "");
		vSetTag(el, TAG_MAPA_VERSION, "", "Pasó a producción el " + fecha + " por " + usuario);
		vSetTag(el, TAG_VERSION_EN_EDICION, "", "");

		Repository.RefreshModelView(parseInt(idEnCurso, 10));
		Repository.RefreshModelView(parseInt(V_PKG[pid].par, 10));
		if (anterior) Repository.RefreshModelView(parseInt(idPapelera, 10));

		vLog("");
		vLog(V_CHECK + " '" + pkg.Name + "' quedó en producción: " + vRuta(pid));
		endScript();
		Repository.ShowInProjectView(Repository.GetPackageByID(parseInt(pid, 10)));
		Session.Prompt("'" + pkg.Name + "' quedó en producción en " + vRuta(V_PKG[pid].par) + ".\n\nRevise la salida del script para el detalle.", promptOK);
	} catch (e) {
		vLog(V_CROSS + " Error durante el paso a producción: " + e.message);
		vLog("   Revise el estado de la aplicación: una parte de los cambios pudo quedar aplicada.");
		endScript();
		Session.Prompt("Ocurrió un error durante el paso a producción. Revise la salida del script.", promptOK);
	}
}

main();
