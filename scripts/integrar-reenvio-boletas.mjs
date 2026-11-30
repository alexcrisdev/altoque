import { randomUUID } from "node:crypto";

const crearReferenciaPago = [
  'const aviso = $("Preparar boleta").first().json.aviso;',
  'const resultado = $("Resultado de emisión").first().json;',
  'return [{json: {',
  '  comprobante_id: aviso.comprobante.id, is_test: aviso.comprobante.is_test,',
  '  destinatario: aviso.cliente?.correo, estado: resultado.estado,',
  '  serie: resultado.serie, numero: resultado.numero, pdf: resultado.enlace_pdf, xml: resultado.enlace_xml,',
  '}}];',
].join("\n");

export function integrarReenvioBoletas(actual, deposito, reenvio, { plantilla = false } = {}) {
  const flujo = structuredClone(actual);
  const correo = flujo.nodes.find((nodo) => nodo.name === "Enviar boleta de prueba");
  const enlaces = flujo.connections["Tiene correo y boleta"]?.main?.[0];
  if (correo?.type !== "n8n-nodes-base.gmail" || enlaces?.length !== 1 || enlaces[0].node !== correo.name ||
    flujo.connections[correo.name] || flujo.nodes.some((nodo) => nodo.type === "n8n-nodes-base.scheduleTrigger")) {
    throw new Error("La rama publicada de correo cambió. Revisa su estructura antes de integrar.");
  }

  const referencia = "Identificar destinatario del comprobante";
  const [x, y] = correo.position;
  flujo.nodes = flujo.nodes.filter((nodo) => nodo.id !== correo.id);
  flujo.nodes.push({
    id: randomUUID(), name: referencia, type: "n8n-nodes-base.code", typeVersion: 2,
    position: [x, y], parameters: { jsCode: crearReferenciaPago },
  });
  enlaces[0].node = referencia;

  const agregarRama = (origen, excluir, inicioX, inicioY) => {
    const nodos = origen.nodes.filter((nodo) => !excluir.includes(nodo.name));
    for (const nodo of nodos) {
      if (flujo.nodes.some((previo) => previo.id === nodo.id || previo.name === nodo.name)) {
        throw new Error("Hay un nodo repetido al integrar el reenvío.");
      }
      const nuevo = structuredClone(nodo);
      nuevo.position = [inicioX + nodo.position[0], inicioY + nodo.position[1]];
      if (nuevo.type === "n8n-nodes-base.gmail") {
        if (plantilla) {
          delete nuevo.credentials;
        } else {
          if (!correo.credentials?.gmailOAuth2) throw new Error("No se encontró la credencial Gmail del flujo original.");
          nuevo.credentials = structuredClone(correo.credentials);
        }
      }
      flujo.nodes.push(nuevo);
      if (origen.connections[nodo.name]) {
        flujo.connections[nodo.name] = structuredClone(origen.connections[nodo.name]);
      }
    }
  };

  agregarRama(deposito, ["Desde el flujo de boleta"], x, y);
  agregarRama(reenvio, ["Inicializar solo la tabla", "Crear tabla de control"], x, y + 400);
  const inicio = deposito.connections["Desde el flujo de boleta"]?.main?.[0];
  if (inicio?.length !== 1) throw new Error("No se encontró el comienzo de la entrega a Gmail.");
  flujo.connections[referencia] = { main: [structuredClone(inicio)] };

  const nombres = new Set(flujo.nodes.map((nodo) => nodo.name));
  for (const [nombre, salidas] of Object.entries(flujo.connections)) {
    const conexiones = Object.values(salidas).flat(2);
    if (!nombres.has(nombre) || conexiones.some((conexion) => conexion && !nombres.has(conexion.node))) {
      throw new Error("El flujo integrado contiene una conexión sin nodo.");
    }
  }
  return flujo;
}
