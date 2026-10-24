// Cliente HTTP minimo contra la API de Perfumeland. Reusa el login JWT del
// backend para que todas las reglas (validaciones, triggers, admin) apliquen.

const DEFAULT_TIMEOUT_MS = 30000;

function createApiClient({ baseUrl, email, password, token }) {
  if (!baseUrl) {
    throw new Error("PERFUMELAND_API_URL no esta configurado");
  }

  const root = baseUrl.replace(/\/+$/, "");
  let currentToken = token || null;

  async function login() {
    if (!email || !password) {
      throw new Error(
        "Configura PERFUMELAND_TOKEN o PERFUMELAND_EMAIL + PERFUMELAND_PASSWORD"
      );
    }

    const data = await rawRequest("POST", "/api/auth/login", {
      body: { email, password },
      auth: false,
    });

    if (!data?.user?.isAdmin) {
      throw new Error("El usuario del MCP debe ser administrador");
    }

    currentToken = data.token;
    return currentToken;
  }

  async function rawRequest(method, path, { query, body, auth = true } = {}) {
    const url = new URL(root + path);

    Object.entries(query || {}).forEach(([key, value]) => {
      if (value === undefined || value === null || value === "") return;
      url.searchParams.set(
        key,
        typeof value === "object" ? JSON.stringify(value) : String(value)
      );
    });

    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth && currentToken) headers.Authorization = `Bearer ${currentToken}`;

    let response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      throw new Error(
        `No se pudo conectar a ${root} (${error.cause?.code || error.message}). ¿Esta corriendo el backend?`
      );
    }

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }

    if (!response.ok) {
      const error = new Error(
        `${method} ${path} -> ${response.status}: ${data?.message || text || response.statusText}`
      );
      error.status = response.status;
      error.details = data?.details;
      throw error;
    }

    return data;
  }

  async function request(method, path, options = {}) {
    if (!currentToken) await login();

    try {
      return await rawRequest(method, path, options);
    } catch (error) {
      // El JWT expira (JWT_EXPIRES_IN); reintenta una vez con login nuevo.
      if (error.status === 401 && email && password) {
        await login();
        return rawRequest(method, path, options);
      }
      throw error;
    }
  }

  return {
    get: (path, query) => request("GET", path, { query }),
    post: (path, body) => request("POST", path, { body }),
    put: (path, body) => request("PUT", path, { body }),
    del: (path) => request("DELETE", path),
  };
}

module.exports = { createApiClient };
