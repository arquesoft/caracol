//!OPTION COUNT = 1

/*
 * Script Name: Generar trazabilidad en lote
 * Author: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Descripcion:
 *   Se ejecuta (clic derecho > Specialize > Scripts) sobre un paquete. Genera (o regenera) el
 *   diagrama "Trazabilidad - <nombre>" de cada Servidor y de cada Nodo Servicio ("Nodo Servicio"
 *   o "Nodo Servicio Nube") que haya debajo del paquete, con la misma logica del script
 *   "Generar diagrama de trazabilidad".
 *   (Actualizado 4-dic-2026) Las Aplicaciones ya no llevan diagrama de trazabilidad. No se entra
 *   en las aplicaciones (sus subpaquetes no se recorren), asi que los Nodos Servicio que estan
 *   dentro de la documentacion de una aplicacion no se procesan: solo los del inventario.
 *   Si un objeto falla, lo informa y sigue con los demas.
 */

// Hace que el script incluido no se ejecute sobre la seleccion al cargarse.
function esModoLote() { return true; }

!INC Caracol - Project Browser.Generar diagrama de trazabilidad

function OnLote() {
    Repository.EnsureOutputVisible("Script");
    Repository.ClearOutput("Script");

    if (Repository.GetTreeSelectedItemType() != otPackage) {
        Session.Prompt("Seleccione un paquete en el navegador. El script generara la trazabilidad de los " +
            "servidores y nodos servicio que haya debajo de ese paquete.", 1);
        return;
    }
    var sel = Repository.GetTreeSelectedPackage();
    var selId = "" + sel.PackageID;
    cargarPaquetes();

    // Recorre los subpaquetes sin entrar en las aplicaciones
    var hijos = {};
    for (var k in PKG) if (PKG.hasOwnProperty(k)) {
        if (!hijos[PKG[k].parent]) hijos[PKG[k].parent] = [];
        hijos[PKG[k].parent].push(k);
    }
    var paquetes = [], pila = [selId], i;
    while (pila.length) {
        var p = pila.pop();
        if (!PKG[p] || paqueteExcluido(p)) continue;
        if (PKG[p].st == ESTEREOTIPO_APLICACION) continue;
        paquetes.push(p);
        var hs = hijos[p] || [];
        for (i = 0; i < hs.length; i++) pila.push(hs[i]);
    }
    var trabajos = [], nSrv = 0, nNodo = 0;
    if (paquetes.length) {
        var sts = [ESTEREOTIPO_SERVIDOR].concat(ESTEREOTIPOS_NODO_SERVICIO);
        var filas = sqlLotes("SELECT Object_ID AS oid, Stereotype AS st, Name AS nm FROM t_object WHERE Stereotype IN ('" + sts.join("','") +
            "') AND Object_Type <> 'Package' AND Package_ID IN ({IDS})", paquetes);
        for (i = 0; i < filas.length; i++) {
            var esSrv = filas[i].st == ESTEREOTIPO_SERVIDOR;
            if (esSrv) nSrv++; else nNodo++;
            trabajos.push({ id: filas[i].oid, srv: esSrv, nombre: filas[i].nm });
        }
    }
    if (!trabajos.length) {
        Session.Prompt("No hay servidores ni nodos servicio debajo de '" + sel.Name + "'.", 1);
        return;
    }
    var r = Session.Prompt("Se generara la trazabilidad de " + nSrv + " servidores y " + nNodo +
        " nodos servicio debajo de '" + sel.Name + "'. Los diagramas que ya existan se borran y se vuelven a generar." +
        "\n\nPuede tardar varios minutos. Desea continuar?", 2);
    if (r == 2 || r == 4) return; // Cancelar / No

    var ok = 0, fallas = [], inicio = new Date();
    for (i = 0; i < trabajos.length; i++) {
        var w = trabajos[i];
        try {
            var raizEl = Repository.GetElementByID(parseInt(w.id, 10));
            w.nombre = raizEl.Name;
            out("");
            out("[" + (i + 1) + "/" + trabajos.length + "]");
            generarTrazabilidad(raizEl, null, false, w.srv, true);
            ok++;
        } catch (e) {
            fallas.push(w.nombre + " (" + (e.message || e.description || e) + ")");
            out("ERROR en '" + w.nombre + "': " + (e.message || e.description || e));
        }
    }
    Repository.RefreshModelView(sel.PackageID);
    var min = Math.round((new Date() - inicio) / 6000) / 10;
    out("");
    out("=== Lote terminado en " + min + " min: " + ok + " de " + trabajos.length + " diagramas generados.");
    if (fallas.length) out("Fallaron: " + fallas.join("; "));
}

OnLote();
