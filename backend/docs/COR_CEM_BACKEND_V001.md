# BLT NOW / Corellian — Backend CEM, fase experimental

Rama de integración: CEM. No implica autorización para fusionar, desplegar ni escribir en Aiven.

## Fuente y base de datos

- El CEM se origina en `ventas_cotizaciones_cor`; los equipos y cantidades se consultan mediante el repositorio de Ventas (no se crean tablas espejo).
- El esquema de referencia es `CEM_ESTRUCTURA_Y_DATOS_INICIALES_V002.sql` (15 tablas `cor_cem_*`). La carga inicial completa complementaria es `CEM_CARGA_COMPLETA_V003.sql` (entrega privada separada; no subir SQL ni matrices de costos a Git).
- El HTML V1 contiene 14,326 constantes y 6,230 fórmulas. Se conservan las coordenadas como claves de compatibilidad `CELDA_*`, excepto controles administrativos y salidas con clave semántica. Los conceptos con moneda/unidad identificable están separados de parámetros y opciones; no se inventan clasificaciones para las celdas restantes.
- El SQL complementario exige el lote V002 inicial, todavía BORRADOR e inactivo. Amplía precisión decimal de parámetros a DECIMAL(32,18), conserva la fuente y carga 228 opciones (4 existentes + 224 nuevas). Los datos no se publican al ejecutar SQL. Se deben validar esquema, permisos y caso(s) de negocio en QA antes de activarlos.
- Una publicación de datos no es una release de aplicación: un lote contiene solo cambios, cierra las vigencias de las claves sustituidas y conserva filas históricas. Un asesor tiene una asignación de perfil vigente; un perfil comparte los mismos datos base y puede definir excepciones de valor y visibilidad por elemento/clave. La asignación siguiente inactiva la anterior.
- Revisiones de CEM: ORIGINAL = 0; RevN = N. El guardado bloquea la cotización de Ventas en transacción, toma el siguiente número, conserva la revisión base explícita y crea una fila nueva. El snapshot guarda datos de ventas, cantidades, entradas, identificadores y valores de configuración, expresiones realmente evaluadas, resultados y hash. No existen PUT/PATCH de revisiones. El origen actual es MANUAL; los otros orígenes se reservan para cuando se reciba la plantilla China.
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
| POST /cotizaciones/:id/cem/importar-china | COTIZACION.GUARDAR | 501 hasta validar muestra real |
| GET /cem/admin/plantilla?tabla=...&limit=...&after=... | ADMIN.VER | Plantilla JSON paginada de datos vigentes, incluye fórmulas/valores internos |
| GET /cem/admin/lotes | ADMIN.VER | Lotes |
| POST /cem/admin/lotes | ADMIN.CARGAR | Crear lote BORRADOR, hasta 500 cambios |
| POST /cem/admin/lotes/:lote/validar | ADMIN.VALIDAR | Ejecutar QA contra valores esperados, registrar evidencia |
| POST /cem/admin/lotes/:lote/publicar | ADMIN.PUBLICAR | Publicar validado por otra persona |
| GET /cem/admin/perfiles | ADMIN.PERFILES | Perfiles vigentes |
| POST /cem/admin/perfiles | ADMIN.PERFILES | Alta perfil |
| POST /cem/admin/asignaciones | ADMIN.PERFILES | Asignar perfil a asesor |

El cuerpo de cálculo/guardado tiene `entradas` (claves del catálogo), `partidas` (hasta cinco elementos con fila 9-13, aplica booleano, pisos y capacidad), `numero_revision_base` (null para ORIGINAL), `motivo_revision` (obligatorio para revisiones posteriores). Cantidad de equipos, proyecto, asesor y fecha se determinan del registro NOW. No se aceptan importes calculados por el cliente, ni expresiones del cliente, ni claves internas como entradas. Los porcentajes son fracciones (ej. 0.06 = 6%). Si hay error de cálculo en el presupuesto activo, se permite guardar BORRADOR y se bloquea PDF. El PDF es un resumen técnico preliminar; falta aprobar el formato visual.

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

`node --test backend/tests/cor-cem.test.js`. Pruebas de DSL y seguridad, alcance, perfil y tarifa, revisión Original/Rev1, rollback, PDF.
Prueba de paridad local contra CEM_Cotizador_V1.html: 4 escenarios × 6,230 expresiones = 24,920 coincidencias (incluye 299 errores de cálculo coincidentes y tolerancia relativa 1e-9 en números). Se validó el modelo con un escenario manual de elevador y ambos totales finitos. No equivale a aprobación de negocio ni compara contra Excel 2027. No se ejecutó SQL ni prueba integrada en una instancia MySQL/Aiven. No se han aprobado las equivalencias de todas las matrices como catálogo de negocio ni el layout PDF. Se requiere medir carga/latencia con Aiven de pruebas: la lectura inicial obtiene las filas vigentes de las tablas para evitar reutilizar una configuración modificada.
