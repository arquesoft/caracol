/**
 * Caracol-Constantes
 * @Author: Mauricio Moya (mmoya@arquesoft.com)
 * Empresa: Arquesoft
 * Descripción:
 *   Constantes del repositorio CRCL (Caracol TV) usadas por los scripts de
 *   versionamiento de aplicaciones (paso AS-IS -> TO-BE y TO-BE -> AS-IS).
 *   Si se mueve o se recrea alguna carpeta, solo hay que cambiar su GUID aquí.
 */

// ========================================================================================
// 1. UBICACIONES
// ========================================================================================
// TO-BE
var GUID_PAQUETE_PROYECTOS_EN_CURSO        = "{8A55EA1C-0872-4933-B293-6A125D40BB06}"; // Proyectos › En curso
// AS-IS (Inventario de Arquitectura)
var GUID_PAQUETE_CAPA_APLICACIONES         = "{E41AE6E3-CCF8-4255-A8B3-93BD01CE83F4}"; // Capa de Aplicaciones
var GUID_PAQUETE_APLICACIONES_IT           = "{0CD99229-FEBE-4975-90E6-D753AE4BD81F}"; // Capa de Aplicaciones › Aplicaciones
var GUID_PAQUETE_APLICACIONES_ANALITICA    = "{53178CFF-CCBC-442c-8DF5-964673B54E88}"; // Capa de Aplicaciones › Aplicaciones Analítica
var GUID_PAQUETE_SERVICIOS                 = "{77690D42-FC30-488c-BE0D-1F197520A11D}"; // Capa de Aplicaciones › Servicios
var GUID_PAQUETE_SERVICIOS_NUBE            = "{DC8346B0-5D3A-4138-919B-5ABE9C6A544D}"; // Capa de Aplicaciones › Servicios Nube
var GUID_PAQUETE_BASES_DATOS               = "{0153DBD7-F519-44eb-A751-AE49F71A82F7}"; // Capa de Datos › Bases de Datos
var GUID_PAQUETE_SERVIDORES                = "{81BDAD3B-E107-4eea-9C89-15BAC55F42EC}"; // Capa de Infraestructura › Servidores
// Histórico: versiones que salen de producción (nunca se borran). Raíz "Histórico" del modelo.
// Mientras el GUID esté vacío, la carpeta se busca por la ruta (desde la raíz).
var GUID_PAQUETE_HISTORICO_APLICACIONES    = "";                                        // Histórico › Capa de Aplicaciones › Aplicaciones
var RUTA_PAQUETE_HISTORICO_APLICACIONES    = "Histórico/Capa de Aplicaciones/Aplicaciones";
// Papelera: lo que se descarta (p. ej. copias incompletas de una versión editable)
var GUID_PAQUETE_PAPELERA_APLICACIONES     = "{BD605C31-A2F7-42e9-A47D-EC1C972017FE}"; // Sandbox › Papelera de reciclaje › Capa de Aplicaciones › Aplicaciones
// Plantilla de la que se crean las aplicaciones nuevas
var GUID_PAQUETE_PLANTILLA_APLICACION     = "{A3F0D075-91F3-42f1-B4C1-69BB272997D8}"; // Proyectos › Plantillas › Aplicación

// ========================================================================================
// 2. ESTEREOTIPOS (sin el prefijo "Caracol::")
// ========================================================================================
var EST_APLICACION                         = "Aplicación";
var EST_SERVIDOR                           = "Servidor";
var EST_NODO_SERVICIO                      = "Nodo Servicio";
var EST_NODO_SERVICIO_NUBE                 = "Nodo Servicio Nube";
var EST_SERVICIO                           = "Servicio";
var EST_BASE_DATOS                         = "Base de datos";
var EST_TABLA                              = "Tabla";
var EST_VISTA                              = "Vista";
// Estereotipos nativos de modelado de datos de EA que ya no se aceptan dentro de una aplicación
var EST_DATOS_NATIVOS                      = { "table": true, "view": true, "procedure": true, "function": true, "dbsequence": true };

// ========================================================================================
// 3. TAGGED VALUES
// ========================================================================================
var TAG_CATEGORIA_APLICACION               = "Categoría Aplicación";
var VALOR_CATEGORIA_IT                     = "IT";
var VALOR_CATEGORIA_ANALITICA              = "Analítica";
// Control de versiones (estereotipo «Aplicación»)
var TAG_VERSION_EN_EDICION                 = "Versión en edición";         // en el AS-IS: GUID de la copia en el TO-BE
var TAG_VERSION_ORIGEN                     = "Versión productiva origen";  // en el TO-BE: GUID de la aplicación del AS-IS
var TAG_MAPA_VERSION                       = "Mapa de versión";            // en el TO-BE: notas con la equivalencia copia -> original
var TAG_REEMPLAZADA_POR                    = "Reemplazada por";            // en el histórico: GUID de la versión que la reemplazó
// Resolución de destino de los objetos que salen de la aplicación
var TAG_UBICACION_SERVIDOR                 = "Ubicación Servidor";         // «Servidor»: ruta bajo Servidores, p. ej. "Floresta/Aplicaciones"
var TAG_MOTOR_BASE_DATOS                   = "Motor base de datos";        // «Base de datos»: carpeta bajo Bases de Datos, p. ej. "SQLServer"
var TAG_BASE_DATOS_TABLA                   = "Base de datos";              // «Tabla» y «Vista»: nombre exacto de la base de datos del AS-IS

// ========================================================================================
// 4. SEGURIDAD
// ========================================================================================
// Grupo de seguridad que puede ejecutar los scripts de versionamiento. Vacío = cualquiera.
var GRUPO_VERSIONAMIENTO                   = "";
