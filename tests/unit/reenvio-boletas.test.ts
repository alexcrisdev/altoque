import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { crearRamasReenvio, validarEntrega } from "../../scripts/generar-reenvio-boletas-borrador.mjs";
import { integrarReenvioBoletas } from "../../scripts/integrar-reenvio-boletas.mjs";

const entrega = {
  is_test: true, estado: "EMITIDO", comprobante_id: "00000000-0000-4000-8000-000000000088",
  destinatario: "cliente@example.test", serie: "BBB1", numero: 3,
  pdf: "https://example.test/boleta.pdf", xml: "https://example.test/boleta.xml",
};

describe("US-088 · datos de envío de la boleta", () => {
  it("acepta un comprobante DEMO emitido con un único destinatario", () => {
    expect(validarEntrega(entrega)).toEqual({
      comprobante_id: entrega.comprobante_id, destinatario: entrega.destinatario,
      folio: "BBB1-3", pdf: entrega.pdf, xml: entrega.xml,
    });
  });

  it.each([
    ["comprobante real", { is_test: false }],
    ["comprobante sin emitir", { estado: "PENDIENTE" }],
    ["destinatarios con coma", { destinatario: "uno@example.test,dos@example.test" }],
    ["destinatarios con punto y coma", { destinatario: "uno@example.test;dos@example.test" }],
    ["PDF por HTTP", { pdf: "http://example.test/boleta.pdf" }],
    ["XML con otro esquema", { xml: "file:///boleta.xml" }],
  ])("rechaza %s", (_caso, datos) => {
    expect(() => validarEntrega({ ...entrega, ...datos })).toThrow();
  });
});

function base() {
  return {
    nodes: [
      { id: "firma", name: "Secreto compartido", parameters: { assignments: { assignments: [] } } },
      { id: "condicion", name: "Tiene correo y boleta" },
      { id: "correo", name: "Enviar boleta de prueba", type: "n8n-nodes-base.gmail", position: [100, 0] },
    ],
    connections: { "Tiene correo y boleta": { main: [[{ node: "Enviar boleta de prueba", index: 0, type: "main" }]] } },
  };
}

type Conexion = { node: string } | null;
type FlujoExportado = {
  active: boolean;
  nodes: { name: string; type: string; credentials?: unknown; parameters: {
    path?: string; sendTo?: string; filters?: { conditions: { keyName: string; condition: string; keyValue: string }[] };
    columns?: { value: Record<string, string> };
  } }[];
  connections: Record<string, { main: Conexion[][] }>;
};

const ruta = new URL("../../infra/n8n/flujos/boleta-nubefact.json", import.meta.url);
const contenido = readFileSync(ruta, "utf8");
const flujo: FlujoExportado = JSON.parse(contenido);

describe("US-088 · flujo integrado de n8n", () => {
  it("rechaza una base cuya rama de correo cambió", () => {
    const actual = base();
    actual.connections["Tiene correo y boleta"].main[0][0].node = "Otro nodo";
    expect(() => integrarReenvioBoletas(actual, ...crearRamasReenvio(), { plantilla: true }))
      .toThrow("La rama publicada de correo cambió");
  });

  it("rechaza conexiones a nodos que no existen", () => {
    const [deposito, reenvio] = crearRamasReenvio();
    Object.assign(deposito.connections, {
      "Validar boleta DEMO": { main: [[{ node: "Nodo ausente", type: "main", index: 0 }]] },
    });
    expect(() => integrarReenvioBoletas(base(), deposito, reenvio, { plantilla: true }))
      .toThrow("conexión sin nodo");
  });

  it("conserva la ruta, se importa apagado y usa solo una cuenta por configurar", () => {
    expect(flujo.active).toBe(false);
    expect(flujo.nodes.filter(({ type }) => type === "n8n-nodes-base.webhook")
      .map(({ parameters }) => parameters.path)).toEqual(["altoque-pago-confirmado"]);
    expect(flujo.nodes.find(({ name }) => name === "Enviar al Gmail intermediario")?.parameters.sendTo)
      .toBe("CONFIGURAR_GMAIL");
    expect(contenido).not.toMatch(/"credentials"\s*:|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  });

  it("conecta solo nodos existentes y mantiene separados el reenvío y el envío directo", () => {
    const nombres = new Set(flujo.nodes.map(({ name }) => name));
    for (const [nombre, salidas] of Object.entries(flujo.connections)) {
      expect(nombres.has(nombre)).toBe(true);
      for (const conexion of Object.values(salidas).flat(2)) {
        if (conexion) expect(nombres.has(conexion.node)).toBe(true);
      }
    }
    expect(flujo.connections["Usar Gmail intermediario"].main.map((salida) => salida[0]?.node))
      .toEqual(["Identificar destinatario del comprobante", "Enviar boleta de prueba"]);
  });

  it.each(["PREPARANDO", "ESPERANDO_BUZON", "ENVIANDO"])("pasa %s a revisión a las 24 h y limpia los datos", (estado) => {
    const nodo = flujo.nodes.find(({ name }) => name === "Vencer " + estado);
    expect(nodo?.parameters.filters?.conditions).toEqual([
      { keyName: "estado", condition: "eq", keyValue: estado },
      { keyName: "createdAt", condition: "lt", keyValue: "={{ $now.minus({ hours: 24 }).toISO() }}" },
    ]);
    expect(nodo?.parameters.columns?.value).toEqual({ estado: "REVISAR", destinatario: "", pdf: "", xml: "" });
    expect(flujo.connections[nodo!.name]).toBeUndefined();
  });
});
