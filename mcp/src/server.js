#!/usr/bin/env node
// Servidor MCP (stdio) para Perfumeland / Vitra.
// Lectura siempre disponible; escritura solo con PERFUMELAND_MCP_ALLOW_WRITES=true.

const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = require("zod");
const { createApiClient } = require("./apiClient");
const { rankProducts, normalize } = require("./productMatcher");

const api = createApiClient({
  baseUrl: process.env.PERFUMELAND_API_URL || "http://localhost:5000",
  email: process.env.PERFUMELAND_EMAIL,
  password: process.env.PERFUMELAND_PASSWORD,
  token: process.env.PERFUMELAND_TOKEN,
});

const allowWrites = process.env.PERFUMELAND_MCP_ALLOW_WRITES === "true";
const MAX_OUTPUT_CHARS = Number(process.env.PERFUMELAND_MCP_MAX_CHARS) || 60000;

const server = new McpServer({ name: "perfumeland", version: "1.0.0" });

const seg = (value) => encodeURIComponent(String(value));

function toResult(data) {
  let text = typeof data === "string" ? data : JSON.stringify(data, null, 2);
  if (text.length > MAX_OUTPUT_CHARS) {
    text =
      text.slice(0, MAX_OUTPUT_CHARS) +
      `\n... [truncado: ${text.length} caracteres. Usa paginacion, filtros o menos campos]`;
  }
  return { content: [{ type: "text", text }] };
}

function tool(name, description, inputSchema, handler, { write = false } = {}) {
  if (write && !allowWrites) return;

  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: { readOnlyHint: !write, destructiveHint: write },
    },
    async (args) => {
      try {
        return toResult(await handler(args || {}));
      } catch (error) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: error.details
                ? `${error.message}\n${JSON.stringify(error.details, null, 2)}`
                : error.message,
            },
          ],
        };
      }
    }
  );
}

function summarizeObject(object) {
  return {
    apiName: object.apiName,
    name: object.name,
    pluralLabel: object.pluralLabel,
    fields: (object.fields || []).map((field) => ({
      apiName: field.apiName,
      label: field.label,
      type: field.type,
      ...(field.required ? { required: true } : {}),
      ...(field.options?.length ? { options: field.options } : {}),
      ...(field.referenceTo ? { referenceTo: field.referenceTo } : {}),
      ...(field.formula?.expression ? { formula: field.formula.expression } : {}),
      ...(field.rollup?.relatedObject
        ? {
            rollup: `${field.rollup.operation}(${field.rollup.relatedObject}.${field.rollup.fieldToAggregate || "*"})`,
          }
        : {}),
    })),
    listViews: (object.listViews || []).map((view) => view.apiName),
    triggers: (object.automationTriggers || []).map((trigger) => trigger.name),
  };
}

const filterSchema = z
  .array(
    z.object({
      field: z.string(),
      operator: z.enum(["eq", "ne", "gt", "gte", "lt", "lte", "contains"]),
      value: z.union([z.string(), z.number(), z.boolean()]),
    })
  )
  .optional()
  .describe("Filtros combinados con AND");

// ---------- Metadata ----------

tool(
  "list_objects",
  "Lista los objetos dinamicos (product, sales, sale_item, payment, campaign, etc.) con su apiName y cantidad de campos.",
  {},
  async () => {
    const objects = await api.get("/api/custom-objects");
    return objects.map((object) => ({
      apiName: object.apiName,
      name: object.name,
      fieldCount: object.fields?.length || 0,
    }));
  }
);

tool(
  "describe_object",
  "Devuelve los campos (tipo, opciones, lookups, formulas, rollups), list views y triggers de un objeto. Usalo antes de filtrar o escribir registros.",
  {
    apiName: z.string().describe("apiName del objeto, ej. 'sales'"),
    raw: z.boolean().optional().describe("true para la definicion completa sin resumir"),
  },
  async ({ apiName, raw }) => {
    const object = await api.get(`/api/custom-objects/${seg(apiName)}`);
    return raw ? object : summarizeObject(object);
  }
);

// ---------- Registros ----------

tool(
  "list_records",
  "Lista registros de un objeto con busqueda, filtros, orden y paginacion (max 100 por pagina).",
  {
    object: z.string(),
    search: z.string().optional().describe("Texto libre sobre campos de texto/lookup"),
    filters: filterSchema,
    view: z.string().optional().describe("apiName de una list view"),
    sort: z.string().optional(),
    order: z.enum(["asc", "desc"]).optional(),
    page: z.number().int().min(1).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  },
  async ({ object, ...query }) => api.get(`/api/custom-records/${seg(object)}`, query)
);

tool(
  "get_record",
  "Obtiene un registro por id, con lookups y formulas resueltos.",
  { object: z.string(), id: z.string() },
  async ({ object, id }) => api.get(`/api/custom-records/${seg(object)}/${seg(id)}`)
);

tool(
  "get_related_records",
  "Registros hijos de un registro (ej. sale_item de una venta via el campo 'sale').",
  {
    object: z.string().describe("Objeto padre"),
    id: z.string(),
    relatedObject: z.string(),
    relatedField: z.string().describe("Campo lookup en el hijo que apunta al padre"),
    sortField: z.string().optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
  },
  async ({ object, id, relatedObject, relatedField, sortField, sortOrder }) =>
    api.get(
      `/api/custom-records/${seg(object)}/${seg(id)}/related/${seg(relatedObject)}/${seg(relatedField)}`,
      { sortField, sortOrder }
    )
);

tool(
  "get_client_summary",
  "Resumen de un cliente: compras, saldos y pagos.",
  { object: z.string().default("client"), id: z.string() },
  async ({ object, id }) =>
    api.get(`/api/custom-records/${seg(object)}/${seg(id)}/client-summary`)
);

tool(
  "get_sale_payment_summary",
  "Resumen de pagos de una venta (total, pagado, saldo, plan de pagos).",
  { id: z.string().describe("id de la venta") },
  async ({ id }) => api.get(`/api/custom-records/sales/${seg(id)}/payment-summary`)
);

// ---------- Reportes y dashboards ----------

tool(
  "list_reports",
  "Lista las definiciones de reportes disponibles.",
  {},
  async () => {
    const reports = await api.get("/api/reports");
    return reports.map((report) => ({
      id: report._id,
      apiName: report.apiName,
      name: report.name,
      engine: report.engine,
      sourceObject: report.sourceObject,
      isActive: report.isActive,
      description: report.description,
    }));
  }
);

tool(
  "run_report",
  "Ejecuta un reporte y devuelve sus datos. 'params' se envia como query string (ej. fechas, vendedor, campana).",
  {
    id: z.string().describe("_id del reporte"),
    params: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  },
  async ({ id, params }) => api.get(`/api/reports/${seg(id)}/run`, params)
);

tool(
  "list_dashboards",
  "Lista los dashboards configurados.",
  {},
  async () => api.get("/api/dashboards")
);

tool(
  "get_dashboard",
  "Definicion de un dashboard y sus widgets.",
  { id: z.string() },
  async ({ id }) => api.get(`/api/dashboards/${seg(id)}`)
);

tool(
  "list_automation_flows",
  "Lista los automation flows configurados.",
  {},
  async () => api.get("/api/automation-flows")
);

// ---------- Productos ----------

let productCache = { at: 0, records: [] };

async function loadAllProducts({ refresh = false } = {}) {
  if (!refresh && Date.now() - productCache.at < 2 * 60 * 1000) {
    return productCache.records;
  }

  const records = [];
  for (let page = 1; page <= 50; page += 1) {
    const result = await api.get("/api/custom-records/product", { page, limit: 100 });
    records.push(...(result.records || []));
    if (records.length >= (result.total || 0) || !result.records?.length) break;
  }

  productCache = { at: Date.now(), records };
  return records;
}

tool(
  "find_products",
  "Busqueda difusa de perfumes por nombre aproximado (tolera typos, orden de palabras, marca, aliases y ruido como 'EDP 100ml'). Devuelve candidatos con score 0-1.",
  {
    query: z.string().describe("Nombre tal como lo escribio el usuario o el proveedor"),
    limit: z.number().int().min(1).max(20).optional(),
    refresh: z.boolean().optional().describe("true para ignorar la cache de 2 minutos"),
  },
  async ({ query, limit, refresh }) => {
    const products = await loadAllProducts({ refresh });
    return {
      totalProducts: products.length,
      candidates: rankProducts(products, query, limit || 5).map(({ product, score, matchedOn }) => ({
        id: product._id,
        score,
        matchedOn,
        name: product.name,
        brand: product.brand,
        volume: product.volume,
        gender: product.gender,
        price: product.price,
        available: product.available,
        track_inventory: product.track_inventory,
        isactive: product.isactive,
        catalog_status: product.catalog_status,
      })),
    };
  }
);

// ---------- Escritura (opt-in) ----------

tool(
  "add_select_option",
  "Agrega una opcion a un campo select de un objeto (ej. una marca nueva en product.brand). No duplica si ya existe ignorando mayusculas/acentos.",
  {
    object: z.string(),
    field: z.string(),
    option: z.string().min(1),
  },
  async ({ object, field, option }) => {
    const definition = await api.get(`/api/custom-objects/${seg(object)}`);
    const target = (definition.fields || []).find((item) => item.apiName === field);

    if (!target) throw new Error(`Campo no encontrado: ${object}.${field}`);
    if (target.type !== "select") throw new Error(`${object}.${field} no es select`);

    const value = option.trim();
    const existing = (target.options || []).find(
      (current) => normalize(current) === normalize(value)
    );
    if (existing) return { added: false, option: existing, message: "La opcion ya existia" };

    target.options = [...(target.options || []), value].sort((a, b) =>
      a.localeCompare(b, "es", { sensitivity: "base" })
    );
    await api.put(`/api/custom-objects/${seg(object)}`, definition);
    return { added: true, option: value };
  },
  { write: true }
);

tool(
  "create_record",
  "Crea un registro. Pasa por validaciones y triggers del backend.",
  { object: z.string(), data: z.record(z.string(), z.any()) },
  async ({ object, data }) => api.post(`/api/custom-records/${seg(object)}`, data),
  { write: true }
);

tool(
  "update_record",
  "Actualiza parcialmente un registro. Pasa por validaciones y triggers del backend.",
  { object: z.string(), id: z.string(), data: z.record(z.string(), z.any()) },
  async ({ object, id, data }) =>
    api.put(`/api/custom-records/${seg(object)}/${seg(id)}`, data),
  { write: true }
);

tool(
  "delete_record",
  "Elimina un registro (aplica reglas onParentDelete y triggers). Irreversible.",
  { object: z.string(), id: z.string() },
  async ({ object, id }) => api.del(`/api/custom-records/${seg(object)}/${seg(id)}`),
  { write: true }
);

tool(
  "convert_quote_to_sale",
  "Convierte una cotizacion en venta.",
  { id: z.string().describe("id de la cotizacion") },
  async ({ id }) => api.post(`/api/custom-records/quote/${seg(id)}/convert-to-sale`),
  { write: true }
);

async function main() {
  await server.connect(new StdioServerTransport());
  console.error(
    `[perfumeland-mcp] listo (escritura ${allowWrites ? "HABILITADA" : "deshabilitada"})`
  );
}

main().catch((error) => {
  console.error("[perfumeland-mcp] error fatal:", error);
  process.exit(1);
});
