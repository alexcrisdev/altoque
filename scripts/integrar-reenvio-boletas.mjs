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
  const modo = "Usar Gmail intermediario";
  const configuracion = flujo.nodes.find((nodo) => nodo.name === "Secreto compartido")?.parameters?.assignments?.assignments;
  if (!Array.isArray(configuracion) || configuracion.some(({ name }) => name === "modo_entrega")) {
    throw new Error("Cambió la configuración del flujo de boletas.");
  }
  configuracion.push({ id: "modo-entrega", name: "modo_entrega", value: "reenvio", type: "string" });
  correo.position = [x + 240, y + 180];
  flujo.nodes.push({
    id: "modo-entrega-boleta", name: modo, type: "n8n-nodes-base.if", typeVersion: 2.2,
    position: [x, y], parameters: { conditions: {
      options: { typeValidation: "strict", version: 2 },
      conditions: [{
        id: "modo-reenvio", leftValue: '={{ $("Secreto compartido").first().json.modo_entrega === "reenvio" }}',
        rightValue: true, operator: { type: "boolean", operation: "true", singleValue: true },
      }],
      combinator: "and",
    }, options: {} },
  }, {
    id: "referencia-reenvio-boleta", name: referencia, type: "n8n-nodes-base.code", typeVersion: 2,
    position: [x + 240, y], parameters: { jsCode: crearReferenciaPago },
  });
  enlaces[0].node = modo;
  flujo.connections[modo] = { main: [
    [{ node: referencia, type: "main", index: 0 }],
    [{ node: correo.name, type: "main", index: 0 }],
  ] };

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

  agregarRama(deposito, ["Desde el flujo de boleta"], x + 240, y);
  agregarRama(reenvio, [], x, y + 640);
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
  if (plantilla) {
    for (const nodo of flujo.nodes) delete nodo.credentials;
  }
  return flujo;
}
