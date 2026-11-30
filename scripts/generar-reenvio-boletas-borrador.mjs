import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const nombreTabla = "altoque_boletas_reenvio_demo";
const columnas = [
  "comprobante_id", "estado", "destinatario", "folio", "pdf", "xml",
  "gmail_bandeja_id", "gmail_cliente_id",
].map((name) => ({ name, type: "string" }));
const tabla = { __rl: true, mode: "name", value: nombreTabla };
const eq = (keyName, keyValue) => ({ keyName, keyValue, condition: "eq" });
const expr = (codigo) => "={{ " + codigo + " }}";
const edad = (condition) => ({
  keyName: "createdAt", keyValue: expr("$now.minus({ hours: 24 }).toISO()"), condition,
});
const dato = (nombre, campo) => expr("$(" + JSON.stringify(nombre) + ").item.json." + campo);
const json = (campo) => expr("$json." + campo);
const fila = (operation, conditions, value, otros = {}) => ({
  resource: "row", operation, dataTableId: tabla, matchType: "allConditions", filters: { conditions },
  ...(value ? { columns: { mappingMode: "defineBelow", value } } : {}), ...otros,
});

function flujo(id, name) {
  const datos = {
    id, name, active: false, nodes: [], connections: {},
    settings: {
      executionOrder: "v1", callerPolicy: "workflowsFromSameOwner",
      saveDataSuccessExecution: "none", saveDataErrorExecution: "none", saveManualExecutions: false,
    },
  };
  return {
    datos,
    nodo(name, tipo, typeVersion, parameters, x, y = 0, extra = {}) {
      datos.nodes.push({
        id: id + "-" + datos.nodes.length, name, type: "n8n-nodes-base." + tipo,
        typeVersion, parameters, position: [x, y], ...extra,
      });
    },
    unir(...nombres) {
      for (let i = 1; i < nombres.length; i++) {
        const origen = (datos.connections[nombres[i - 1]] ??= { main: [[]] });
        origen.main[0].push({ node: nombres[i], type: "main", index: 0 });
      }
    },
  };
}

export function validarEntrega(datos) {
  if (
    datos.is_test !== true || datos.estado !== "EMITIDO"
    || typeof datos.comprobante_id !== "string" || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(datos.comprobante_id)
    || typeof datos.serie !== "string" || !/^B[A-Z0-9]{3}$/.test(datos.serie)
    || !Number.isSafeInteger(datos.numero) || datos.numero < 1 || datos.numero > 99999999
    || typeof datos.destinatario !== "string" || datos.destinatario.length > 254
    || !/^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/.test(datos.destinatario)
  ) throw new Error("Entrega DEMO inválida.");
  for (const enlace of [datos.pdf, datos.xml]) {
    if (typeof enlace !== "string" || enlace.length > 2048 || !/^https:\/\/[a-z0-9.-]+(?::443)?\/[^\s]+$/i.test(enlace)) {
      throw new Error("Enlace de comprobante inválido.");
    }
  }
  return {
    comprobante_id: datos.comprobante_id.toLowerCase(), destinatario: datos.destinatario,
    folio: datos.serie + "-" + datos.numero, pdf: datos.pdf, xml: datos.xml,
  };
}

function detectarRecibidos(entrada, pendienteEn) {
  return entrada.flatMap(({ json: mensaje }, i) => {
    const fila = pendienteEn(i);
    if (mensaje.id !== fila.gmail_bandeja_id || !Array.isArray(mensaje.labelIds) || !mensaje.labelIds.includes("INBOX")) return [];
    return [{ json: { id: fila.id, gmail_bandeja_id: fila.gmail_bandeja_id }, pairedItem: { item: i } }];
  });
}

const confirmarGmail = 'return $input.all().flatMap(({json}, i) => typeof json.id === "string" && /^[a-f0-9]+$/i.test(json.id) ? [{json, pairedItem: {item: i}}] : []);';
const correo = (sendTo, subject) => ({
  resource: "message", operation: "send", sendTo, subject, emailType: "text",
  message: expr('["Comprobante de prueba, sin valor tributario.", "Boleta " + $json.folio, "PDF: " + $json.pdf, "XML: " + $json.xml].join("\\n")'),
  options: { appendAttribution: false },
});

export function crearRamasReenvio(buzon = "CONFIGURAR_GMAIL") {
  const deposito = flujo("AtBoletaBuzonD01", "US-088 - Recibir la boleta en el Gmail intermediario");
  deposito.nodo("Desde el flujo de boleta", "executeWorkflowTrigger", 1.1, { inputSource: "passthrough" }, 0);
  deposito.nodo("Validar boleta DEMO", "code", 2, {
    jsCode: validarEntrega.toString() + '\nconst filas = $input.all();\nif (filas.length !== 1) throw new Error("Se esperaba un comprobante.");\nreturn [{json: validarEntrega(filas[0].json)}];',
  }, 240);
  deposito.nodo("Reservar comprobante", "dataTable", 1, fila(
    "upsert", [eq("comprobante_id", json("comprobante_id"))], { comprobante_id: json("comprobante_id") },
  ), 480);
  deposito.nodo("Preparar solo si es nuevo", "dataTable", 1, fila(
    "update", [eq("comprobante_id", json("comprobante_id")), { keyName: "estado", condition: "isEmpty" }, edad("gte")], {
      estado: "PREPARANDO", destinatario: dato("Validar boleta DEMO", "destinatario"),
      folio: dato("Validar boleta DEMO", "folio"), pdf: dato("Validar boleta DEMO", "pdf"), xml: dato("Validar boleta DEMO", "xml"),
    },
  ), 720);
  deposito.nodo("Comprobar reserva única", "code", 2, {
    jsCode: 'const filas = $input.all();\nif (filas.length !== 1) throw new Error("Revisa las filas del comprobante antes de enviar.");\nreturn filas;',
  }, 960);
  deposito.nodo("Enviar al Gmail intermediario", "gmail", 2.1,
    correo(buzon, expr('"[AlToque DEMO · Bandeja] Boleta " + $json.folio')), 1200);
  deposito.nodo("Confirmar Gmail receptor", "code", 2, { jsCode: confirmarGmail }, 1440);
  deposito.nodo("Esperar que llegue a Recibidos", "dataTable", 1, fila(
    "update", [eq("id", dato("Comprobar reserva única", "id")), eq("estado", "PREPARANDO")], {
      estado: "ESPERANDO_BUZON", gmail_bandeja_id: json("id"),
    },
  ), 1680);
  deposito.unir("Desde el flujo de boleta", "Validar boleta DEMO", "Reservar comprobante", "Preparar solo si es nuevo",
    "Comprobar reserva única", "Enviar al Gmail intermediario", "Confirmar Gmail receptor", "Esperar que llegue a Recibidos");

  const reenvio = flujo("AtBoletaReenvD01", "BORRADOR US-088 - Reenviar desde Gmail al cliente");
  reenvio.nodo("Inicializar solo la tabla", "manualTrigger", 1, {}, 0, -240);
  reenvio.nodo("Crear tabla de control", "dataTable", 1, {
    resource: "table", operation: "create", tableName: nombreTabla, columns: { column: columnas }, options: { createIfNotExists: true },
  }, 240, -240);
  reenvio.unir("Inicializar solo la tabla", "Crear tabla de control");
  reenvio.nodo("Cada minuto", "scheduleTrigger", 1.2, { rule: { interval: [{ field: "minutes", minutesInterval: 1 }] } }, 0);
  for (const [i, estado] of ["PREPARANDO", "ESPERANDO_BUZON", "ENVIANDO"].entries()) {
    const nombre = "Vencer " + estado;
    reenvio.nodo(nombre, "dataTable", 1, fila(
      "update", [eq("estado", estado), edad("lt")],
      { estado: "REVISAR", destinatario: "", pdf: "", xml: "" },
    ), 240, (i + 1) * 180);
    reenvio.unir("Cada minuto", nombre);
}
reenvio.nodo("Buscar pendientes", "dataTable", 1,
  fila("get", [eq("estado", "ESPERANDO_BUZON"), edad("gte")], undefined, { returnAll: true }), 240);
reenvio.nodo("Consultar el mensaje en Gmail", "gmail", 2.1, {
  resource: "message", operation: "get", messageId: json("gmail_bandeja_id"), simple: false, format: "metadata",
}, 480, 0, { onError: "continueRegularOutput" });
reenvio.nodo("Detectar solo Recibidos", "code", 2, {
  jsCode: detectarRecibidos.toString() + '\nreturn detectarRecibidos($input.all(), i => $("Buscar pendientes").itemMatching(i).json);',
}, 720);
reenvio.nodo("Tomar el reenvío una sola vez", "dataTable", 1, fila(
  "update", [eq("id", json("id")), eq("gmail_bandeja_id", json("gmail_bandeja_id")), eq("estado", "ESPERANDO_BUZON"), edad("gte")],
  { estado: "ENVIANDO" },
), 960);
reenvio.nodo("Enviar boleta al cliente", "gmail", 2.1,
  correo(json("destinatario"), expr('"Tu boleta de prueba " + $json.folio')), 1200, 0,
  { onError: "continueRegularOutput" });
reenvio.nodo("Confirmar Gmail del cliente", "code", 2, { jsCode: confirmarGmail }, 1440);
reenvio.nodo("Marcar enviado y limpiar datos", "dataTable", 1, fila(
  "update", [eq("id", dato("Tomar el reenvío una sola vez", "id")), eq("estado", "ENVIANDO")], {
    estado: "ENVIADO", gmail_cliente_id: json("id"), destinatario: "", pdf: "", xml: "",
  },
), 1680);
reenvio.unir("Cada minuto", "Buscar pendientes", "Consultar el mensaje en Gmail", "Detectar solo Recibidos",
  "Tomar el reenvío una sola vez", "Enviar boleta al cliente", "Confirmar Gmail del cliente", "Marcar enviado y limpiar datos");

return [deposito.datos, reenvio.datos];
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const argumentos = process.argv.slice(2);
  const integrado = argumentos[0] === "--integrado";
  const [salida, buzon] = argumentos.slice(integrado ? 1 : 0);
  if (!salida) throw new Error("Indica el archivo JSON de salida.");
  const ruta = new URL("../infra/n8n/flujos/boleta-nubefact.json", import.meta.url);
  const exportacion = integrado ? [JSON.parse(readFileSync(ruta, "utf8"))] : crearRamasReenvio(buzon);
  writeFileSync(salida, JSON.stringify(exportacion, null, 2) + "\n", { flag: "wx" });
}
