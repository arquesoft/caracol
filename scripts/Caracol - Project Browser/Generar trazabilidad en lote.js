//!OPTION COUNT = 1

/*
 * Script Name: Generar trazabilidad en lote
 * Author: Arquesoft
 * Grupo: Caracol - Project Browser
 *
 * Descripcion:
 *   Se ejecuta (clic derecho > Specialize > Scripts) sobre un paquete. Genera (o regenera) el
 *   diagrama "Trazabilidad - <nombre>" de cada Aplicacion y de cada Servidor que haya debajo
 *   del paquete, con la misma logica del script "Generar diagrama de trazabilidad".
 *   No entra en las aplicaciones (sus subpaquetes no se recorren). Si se ejecuta sobre una
 *   Aplicacion, genera solo esa. Si un objeto falla, lo informa y sigue con los demas.
 */

// Hace que el script incluido no se ejecute sobre la seleccion al cargarse.
function esModoLote() { return true; }

!INC Caracol - Project Browser.Generar diagrama de trazabilidad

function OnLote() {
    Repository.EnsureOutputVisible("Script");
    Repository.ClearOutput("Script");

    if (Repository.GetTreeSelectedItemType() != otPackage) {
        Session.Prompt("Seleccione un paquete en el navegador. El script generara la trazabilidad de las " +
            "aplicaciones y servidores que haya debajo de ese paquete.", 1);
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
    var apps = [], noApps = [], pila = [selId];
    while (pila.length) {
        var p = pila.pop();
        if (!PKG[p] || paqueteExcluido(p)) continue;
        if (PKG[p].st == ESTEREOTIPO_APLICACION) { apps.push(p); continue; }
        noApps.push(p);
        var hs = hijos[p] || [];
        for (var i = 0; i < hs.length; i++) pila.push(hs[i]);
    }
    var srvs = [];
    if (noApps.length) {
        var filas = sqlLotes("SELECT Object_ID AS oid FROM t_object WHERE Stereotype = '" + ESTEREOTIPO_SERVIDOR +
            "' AND Object_Type <> 'Package' AND Package_ID IN ({IDS})", noApps);
        for (i = 0; i < filas.length; i++) srvs.push(filas[i].oid);
    }
    var total = apps.length + srvs.length;
    if (!total) {
        Session.Prompt("No hay aplicaciones ni servidores debajo de '" + sel.Name + "'.", 1);
        return;
    }
    var r = Session.Prompt("Se generara la trazabilidad de " + apps.length + " aplicaciones y " + srvs.length +
        " servidores debajo de '" + sel.Name + "'. Los diagramas que ya existan se borran y se vuelven a generar." +
        "\n\nPuede tardar varios minutos. Desea continuar?", 2);
    if (r == 2 || r == 4) return; // Cancelar / No

    var trabajos = [];
    for (i = 0; i < apps.length; i++) trabajos.push({ app: true, id: apps[i], nombre: PKG[apps[i]].name });
    for (i = 0; i < srvs.length; i++) trabajos.push({ app: false, id: srvs[i], nombre: "" });

    var ok = 0, fallas = [], inicio = new Date();
    for (i = 0; i < trabajos.length; i++) {
        var w = trabajos[i];
        try {
            var raizPkg = null, raizEl = null;
            if (w.app) { raizPkg = Repository.GetPackageByID(parseInt(w.id, 10)); raizEl = raizPkg.Element; }
            else raizEl = Repository.GetElementByID(parseInt(w.id, 10));
            w.nombre = raizEl.Name;
            out("");
            out("[" + (i + 1) + "/" + trabajos.length + "]");
            generarTrazabilidad(raizEl, raizPkg, w.app, !w.app, true);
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
