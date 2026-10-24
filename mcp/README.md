# Perfumeland MCP

Servidor MCP (stdio) para que Claude consulte y opere la app a través de la API
del backend. No toca MongoDB directo: todo pasa por las rutas `/api/*`, así que
aplican las mismas validaciones, triggers y permisos de admin que en el panel.

## Instalación

```bash
cd mcp && npm install
```

## Variables de entorno

| Variable | Default | Uso |
| --- | --- | --- |
| `PERFUMELAND_API_URL` | `http://localhost:5000` | Backend local o el sitio de Netlify (`https://<sitio>.netlify.app`) |
| `PERFUMELAND_EMAIL` / `PERFUMELAND_PASSWORD` | — | Usuario **admin**; el MCP hace login y renueva el JWT al expirar |
| `PERFUMELAND_TOKEN` | — | Alternativa: JWT ya emitido (no se renueva solo) |
| `PERFUMELAND_MCP_ALLOW_WRITES` | `false` | `true` habilita `create_record`, `update_record`, `delete_record`, `convert_quote_to_sale` |
| `PERFUMELAND_MCP_MAX_CHARS` | `60000` | Límite de texto por respuesta |

Recomendado: crea un usuario admin dedicado para el MCP (desde Usuarios en el admin).

## Conectar con Claude Code

El repo ya trae `.mcp.json`, que lee las variables de tu entorno. Defínelas
(PowerShell, persistente):

```powershell
setx PERFUMELAND_EMAIL "mcp@perfumeland.local"
setx PERFUMELAND_PASSWORD "..."
```

Reinicia la terminal, abre `claude` en la raíz del repo, aprueba el servidor
`perfumeland` y verifica con `/mcp`.

## Herramientas

Lectura: `list_objects`, `describe_object`, `list_records`, `get_record`,
`get_related_records`, `get_client_summary`, `get_sale_payment_summary`,
`list_reports`, `run_report`, `list_dashboards`, `get_dashboard`,
`list_automation_flows`, `find_products` (busqueda difusa por nombre/aliases).

Escritura (opt-in): `create_record`, `update_record`, `delete_record`,
`convert_quote_to_sale`, `add_select_option` (ej. marca nueva en `product.brand`).

## Skills

En `.claude/skills/`: `registrar-perfume` y `registrar-inventario`. Ambas piden
aprobacion antes de escribir y necesitan `PERFUMELAND_MCP_ALLOW_WRITES=true`.

## Depurar

```bash
npm run inspect   # abre el MCP Inspector
```
