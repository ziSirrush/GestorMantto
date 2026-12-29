# BLT NOW / Corellian — Backend CEM, fase experimental

Rama de integración: CEM. No implica autorización para fusionar, desplegar ni escribir en Aiven.

## Fuente y base de datos

- El CEM se origina en `ventas_cotizaciones_cor`; los equipos y cantidades se consultan mediante el repositorio de Ventas (no se crean tablas espejo).
- El esquema de referencia es `CEM_ESTRUCTURA_Y_DATOS_INICIALES_V002.sql` (15 tablas `cor_cem_*`). La carga inicial completa complementaria es `CEM_CARGA_COMPLETA_V003.sql` (entrega privada separada; no subir SQL ni matrices de costos a Git).
- El HTML V1 contiene 14,326 constantes y 6,230 fórmulas. Se conservan las coordenadas como claves de compatibilidad `CELDA_*`, excepto controles administrativos y salidas con clave semántica. Los conceptos con moneda/unidad identificable están separados de parámetros y opciones; no se inventan clasificaciones para las celdas restantes.
- El SQL complementario exige el lote V002 inicial, todavía BORRADOR e inactivo. Amplía precisión decimal de parámetros a DECIMAL(32,18), conserva la fuente y carga 228 opciones (4 existentes + 224 nuevas). Los datos no se publican al ejecutar SQL. Se deben validar esquema, permisos y caso(s) de negocio en QA antes de activarlos.
- Una publicación de datos no es una release de aplicación: un lote contiene solo cambios, cierra las vigencias de las claves sustituidas y conserva filas históricas. Un asesor tiene una asignación de perfil vigente; un perfil comparte los mismos datos base y puede definir excepciones de valor y visibilidad por elemento/clave. La asignación siguiente inactiva la anterior.
- Revisiones de CEM: ORIGINAL = 0; RevN = N. El guardado bloquea la cotización de Ventas en transacción, toma el siguiente número, conserva la revisión base explícita y crea una fila nueva. El snapshot guarda datos de ventas, cantidades, entradas, identificadores y valores de configuración, expresiones realmente evaluadas, resultados y hash. No existen PUT/PATCH de revisiones. El origen se determina en el servidor: MANUAL, PLANTILLA_CHINA o MIXTO; los metadatos de origen se conservan en la revisión.
- El dato de comisión V1 H5 no es el nombre del asesor NOW. Se conserva la clave V1 en `CELDA_H5`; puede sustituirse por perfil tras QA. La identidad del asesor viene de Ventas y del guard, no del cuerpo de la petición.
- Una cotización con tipos de equipo mezclados no se calcula por ahora: V1 evalúa un solo tipo. Esta limitación requiere definición funcional antes de soportar múltiples escenarios.

## API (prefijo /api/ventas)

El módulo utiliza `humanInformationGuard_gnral`, dominio CORELLIAN, agrupación VENTAS y alcance de Ventas. Para esta fase se restringe consulta y cálculo al asesor asignado a la cotización; en modo Ver como no se escribe. El catálogo de permisos de NOW debe registrar y asignar los nuevos códigos antes de habilitarlo. No hay alta automática de permisos o usuarios.

| Método / ruta | Permiso (prefijo VENTAS_CEM_) | Uso |
| --- | --- | --- |
| GET /cotizaciones/:id/cem/bootstrap | COTIZACION.VER | Cotización, perfil y catálogo permitido |
| POST /cotizaciones/:id/cem/calcular | COTIZACION.CALCULAR | Precalcular; no escribe |
| GET /cotizaciones/:id/cem/revisiones | COTIZACION.VER | Histórico paginado (limit, before) |
| POST /cotizaciones/:id/cem/revisiones | COTIZACION.GUARDAR | Insertar ORIGINAL o nueva RevN |
| GET /cotizaciones/:id/cem/revisiones/:revision | COTIZACION.VER | Revisión guardada, vista filtrada |
| GET /cotizaciones/:id/cem/revisiones/:revision/desglose | DESGLOSE.VER | Detalle autorizado |
| POST /cotizaciones/:id/cem/revisiones/:revision/pdf | COTIZACION.EXPORTAR | PDF de revisión calculada, con auditoría; no almacena bytes |
| POST /cotizaciones/:id/cem/importar-china | COTIZACION.GUARDAR | Guardar revisión con datos China normalizados (JSON), sin archivo |
| GET /cem/admin/plantilla?tabla=...&limit=...&after=... | ADMIN.VER | Plantilla JSON paginada de datos vigentes, incluye fórmulas/valores internos |
| GET /cem/admin/lotes | ADMIN.VER | Lotes |
| POST /cem/admin/lotes | ADMIN.CARGAR | Crear lote BORRADOR, hasta 500 cambios |
| POST /cem/admin/lotes/:lote/validar | ADMIN.VALIDAR | Ejecutar QA contra valores esperados, registrar evidencia |
| POST /cem/admin/lotes/:lote/publicar | ADMIN.PUBLICAR | Publicar validado por otra persona |
| GET /cem/admin/perfiles | ADMIN.PERFILES | Perfiles vigentes |
| POST /cem/admin/perfiles | ADMIN.PERFILES | Alta perfil |
| POST /cem/admin/asignaciones | ADMIN.PERFILES | Asignar perfil a asesor |

El cuerpo de cálculo/guardado tiene `entradas` (claves del catálogo), `partidas` (hasta cinco elementos con fila 9-13, aplica booleano, pisos y capacidad), `numero_revision_base` (null para ORIGINAL), `motivo_revision` (obligatorio para revisiones posteriores). Cantidad de equipos, proyecto, asesor y fecha se determinan del registro NOW. No se aceptan importes calculados por el cliente, ni expresiones del cliente, ni claves internas como entradas. Los porcentajes son fracciones (ej. 0.06 = 6%). Si hay error de cálculo en el presupuesto activo o se detectan campos China no aplicados por el perfil, se permite guardar BORRADOR y se bloquea PDF. El PDF es un resumen técnico preliminar; falta aprobar el formato visual.

## Importación China V1: contrato de lectura local

El lector del futuro frontend procesa el archivo **en el equipo del asesor**, no en Azure, ni en Aiven. Puede implementar adaptadores locales DOCX, PDF con texto y XLSX; el backend usa el mismo contrato estructurado para los tres. No se instala un lector de archivos, OCR, IA, subida multipart, base64 ni acceso a URL en la API. La extensión o el nombre del archivo no constituyen prueba de que el contenido respete la plantilla. El lector local debe reconocer las cuatro secciones (identificación, precio, embarque y ficha técnica), validar tipo real de archivo y rechazar archivos dañados, escaneados sin texto legible, con varias referencias de equipo o con estructura no interpretable. Solo se dispone de una muestra real DOCX; las variantes físicas PDF y XLSX deberán validarse en el frontend con muestras reales.

Al confirmar el asesor, enviar **una sola solicitud de guardado**: POST /cotizaciones/:id/cem/revisiones con `importacion`, o su alias POST /cotizaciones/:id/cem/importar-china, que requiere esos datos. No llamar a ambos. POST /calcular acepta el mismo cuerpo si el asesor desea un precálculo explícito, pero no es necesario para importar o guardar y no crea una revisión. No hacer una solicitud por cada dato leído. Content-Type application/json; límite de contrato 32 KiB incluyendo entradas CEM; el tamaño declarado del archivo original se limita a 20 MiB para el futuro lector local. El backend no recibe los bytes ni verifica la huella del archivo de forma independiente. La confirmación del asesor y el SHA-256 declarado por el cliente constituyen trazabilidad, no una autenticación del proveedor. Las validaciones de forma y consistencia del JSON se ejecutan antes de abrir la transacción de persistencia CEM; los Guards generales conservan su ciclo normal. Una discrepancia de cantidad/tipo con NOW evita además cargar el catálogo de cálculo. Un guardado válido usa la transacción y el motor existentes, sin una transacción paralela para la importación.

Ejemplo **sintético** de cuerpo. Los importes están en USD, con hasta dos decimales; la fecha es ISO YYYY-MM-DD, peso en kg y velocidad en m/s. El lector normaliza Incoterm a EXW/CIF/FOB y la referencia de equipo en la línea de contenedores (por ejemplo extrae 1# de GG01(1#)).

```json
{
  "entradas": {"MODO_COTIZACION":"COMERCIAL"},
  "partidas": [{"fila":10,"aplica":true,"capacidad":"450 - 900"}],
  "importacion": {
    "version_plantilla":"CHINA_V1",
    "formato":"DOCX",
    "sha256_archivo":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "tamano_archivo_bytes":50000,
    "confirmado":true,
    "cotizacion":{"numero":"QA-001","fecha":"2026-01-02","pais":"Mexico"},
    "precio":{
      "referencia_equipo":"1#","tipo":"MRL",
      "especificacion":{"capacidad_kg":750,"velocidad_m_s":1.2,"pisos":6,"paradas":6,"puertas":6},
      "cantidad":2,"moneda":"USD","precio_unitario":1250.25,"total_linea":2500.50,
      "cantidad_total":2,"total_cotizacion":2500.50
    },
    "embarque":{
      "incoterm":"FOB","puerto_embarque":"PUERTO QA","referencia_equipo":"1#","cantidad":2,
      "contenedores":{"gp20":1,"gp40":0,"hq40":0},"cantidad_total":2,
      "contenedores_totales":{"gp20":1,"gp40":0,"hq40":0}
    },
    "equipo":{
      "referencia":"1#","numero_cotizacion":"QA-001","pais":"Mexico","proyecto":"Proyecto QA",
      "ciudad_instalacion":"Merida","tipo":"MRL","modelo":"MODELO QA","cantidad":2,
      "especificacion":{"capacidad_kg":750,"velocidad_m_s":1.2,"pisos":6,"paradas":6,"puertas":6}
    }
  }
}
```

El backend valida que las referencias, país, tipo, cantidades, especificaciones y totales coincidan entre secciones; compara cantidades con los equipos de NOW y no modifica la cotización de Ventas. Solo propone claves vigentes y autorizadas por el perfil:

- Origen CHINA, costo unitario, contenedores 20GP/40GP/40HQ, Incoterm y ciudad de instalación por equivalencia no ambigua del catálogo (ignora acentos/mayúsculas en la búsqueda de claves).
- MRL corresponde a elevador sin cuarto de máquinas; MR se contempla bajo la equivalencia convencional con cuarto de máquinas (pendiente de muestra real). Otro tipo exige elección y motivo. Si el tipo declarado MRL/MR difiere del equipo en NOW, se rechaza.
- El asesor elige la partida de instalación China y el rango de capacidad. Cuando esos campos están autorizados, es obligatorio indicar una partida activa; la cantidad exacta de pisos se incorpora de la ficha si no se cambió. No se elige automáticamente entre rangos superpuestos. Capacidad fuera del rango, ajustes de pisos u otros datos de origen requieren motivo.
- Puerto de embarque de China, modelo, velocidad, kg, paradas y puertas se conservan como datos de origen; no se confunden con puerto mexicano, mantenimiento gratuito, condiciones locales ni otros conceptos CEM. El asesor completa los demás datos CEM.
- Si el asesor modifica valores importados o el proyecto/ciudad difieren de NOW, debe proporcionar `importacion.motivo_ajustes`. El origen del registro es MIXTO. Completar campos que no vienen en la cotización China no cambia por sí solo el origen PLANTILLA_CHINA. Campos bloqueados por perfil se conservan en origen y la revisión queda BORRADOR, con PDF bloqueado.
- En una RevN sin nuevo archivo se hereda la fuente de la revisión base, los ajustes ya aceptados de campos importables no reemplazados y la partida si no se envía; se exige motivo de la revisión. Los demás campos de CEM se envían completos según las reglas existentes. No se reemplaza ORIGINAL ni otra revisión.
- Se persiste en la columna existente `importacion_meta_json` (origen normalizado, huella declarada, mapeos, ajustes y campos no aplicados) e integra al hash del snapshot. El endpoint de detalle solo devuelve un resumen documental y códigos de campos autorizados; no entrega datos de origen íntegros ni el binario. No se requieren tablas nuevas ni SQL.

Casos de rechazo: 400 estructura/error de consistencia, 409 discrepancia con NOW o ajustes sin motivo, 413 JSON sobre el límite, 415 contenido no JSON. Incompatibilidad o documento ilegible deben rechazarse localmente antes de enviar una solicitud. La prueba local normalizó la muestra DOCX real y comprobó 9 campos directos y pisos contra el diccionario CEM V1; no se publicaron datos del cliente. La aceptación de tres formatos en pruebas del contrato no equivale a validación de lectores físicos.

## Plantilla de actualización

JSON con `codigo` único de lote, `descripcion` y arreglo `cambios`. Consultar GET /cem/admin/plantilla para obtener registros reales; el siguiente ejemplo es sintético y no contiene datos de negocio. La edición se hace por sustitución de filas, no se edita la versión anterior.

```json
{
  "codigo": "QA_CAMBIO_001",
  "descripcion": "Prueba de delta",
  "cambios": [
    {"tabla":"PARAMETROS_ADMIN","elemento":"IVA","clave":"GENERAL","tipo_valor":"PORCENTAJE","valor":0.16},
    {"tabla":"FORMULAS","elemento":"COM_TOTAL_USD","expresion":"N(REF(\"G46\"))+N(REF(\"I47\"))"}
  ]
}
```

Tipos de tabla disponibles: PARAMETROS_COSTOS, PARAMETROS_ADMIN, TARIFAS_EQUIPO, TARIFAS_LOGISTICA, TARIFAS_INSTALACION, CATALOGOS_EQUIPO, CATALOGOS_LOGISTICA, FORMULAS, EXCEPCIONES. Para excepción: `id_perfil`, `elemento`, `clave_detalle` (vacía = elemento), `puede_ver`, `puede_usar`, `operacion_valor` (HEREDAR, SUSTITUIR, SUMAR, MULTIPLICAR), `valor`, `motivo`. Las reglas negativas prevalecen; no se convierte un elemento INTERNO/SOLO_ADMIN en público. Para costo que debe variar por perfil, usar el elemento de tarifa/parámetro correspondiente a la celda de origen.

Las expresiones se analizan mediante AST, sin eval, Function, scripts ni SQL construidos a partir de entradas libres. Se admite aritmética, comparaciones, REF, VAL, IF/IFX, SUM, RANGE, VLOOKUP y funciones Excel seleccionadas de V1; el código limita longitud, rangos, ciclos y operaciones. No admite fórmulas arbitrarias de Excel. Las referencias de celda ausentes se interpretan como celdas vacías por compatibilidad con V1. Los errores de búsqueda/cálculo no se sustituyen por importes de cero.

La validación requiere `evidencia` y `casos`: cada caso contiene `cotizacion` sintética con equipos, `entrada` y `esperados` (al menos los dos totales del modo seleccionado), opcional `id_perfil` si QA es por perfil. La tolerancia entre resultado y expectativa es 0.01. Cada perfil afectado por una excepción requiere su propio caso. Otro operador con permiso ADMIN.PUBLICAR envía `motivo` y publica. Si cambia la base después de validar, el lote no se publica. No se autoriza publicar la carga inicial de forma automática.

## Pruebas y límites

`node --test backend/tests/cor-cem.test.js`. Pruebas de DSL y seguridad, alcance, perfil y tarifa, revisión Original/Rev1, rollback, PDF y contrato/validación/importación China, mapeo, histórico y límites.
Prueba de paridad local contra CEM_Cotizador_V1.html: 4 escenarios × 6,230 expresiones = 24,920 coincidencias (incluye 299 errores de cálculo coincidentes y tolerancia relativa 1e-9 en números). Se validó el modelo con un escenario manual de elevador y ambos totales finitos. No equivale a aprobación de negocio ni compara contra Excel 2027. No se ejecutó SQL ni prueba integrada en una instancia MySQL/Aiven. No se han aprobado las equivalencias de todas las matrices como catálogo de negocio ni el layout PDF. Los lectores físicos DOCX/PDF/XLSX y la interfaz siguen pendientes de frontend. Se requiere medir carga/latencia con Aiven de pruebas: la lectura inicial obtiene las filas vigentes de las tablas para evitar reutilizar una configuración modificada.
