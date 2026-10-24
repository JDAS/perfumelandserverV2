// Busqueda difusa de productos por nombre/aliases/marca. El buscador del
// backend es un regex literal; aca toleramos typos, orden de palabras,
// acentos y ruido tipo "EDP 100ml".

const NOISE_TOKENS = new Set([
  "edp", "edt", "edc", "eau", "de", "du", "parfum", "perfume", "toilette",
  "cologne", "extrait", "ml", "oz", "spray", "by", "for", "men", "women",
  "hombre", "mujer", "unisex", "the", "el", "la", "y", "and",
]);

function normalize(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(text) {
  return normalize(text)
    .split(" ")
    .filter((token) => token && !NOISE_TOKENS.has(token) && !/^\d+ml$/.test(token));
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      diagonal = temp;
    }
  }
  return previous[b.length];
}

function tokenSimilarity(a, b) {
  if (a === b) return 1;
  if (a.length >= 3 && (b.startsWith(a) || a.startsWith(b))) return 0.85;
  const distance = levenshtein(a, b);
  const allowed = Math.max(a.length, b.length) >= 7 ? 2 : Math.max(a.length, b.length) >= 4 ? 1 : 0;
  return distance <= allowed ? 1 - distance / Math.max(a.length, b.length) : 0;
}

function scoreTokens(queryTokens, candidateTokens) {
  if (!queryTokens.length || !candidateTokens.length) return 0;

  const best = (from, to) =>
    from.reduce(
      (sum, token) => sum + Math.max(...to.map((other) => tokenSimilarity(token, other))),
      0
    ) / from.length;

  // Pesa mas cubrir la consulta que cubrir el candidato completo.
  return 0.65 * best(queryTokens, candidateTokens) + 0.35 * best(candidateTokens, queryTokens);
}

function candidateStrings(product) {
  const aliases = String(product.aliases || "")
    .split(/\r?\n|;/)
    .map((alias) => alias.trim())
    .filter(Boolean);
  return [
    product.name,
    `${product.brand || ""} ${product.name || ""}`,
    ...aliases,
  ];
}

function rankProducts(products, query, limit = 5) {
  const queryTokens = tokenize(query);

  return products
    .map((product) => {
      let score = 0;
      let matchedOn = "";
      candidateStrings(product).forEach((candidate) => {
        const value = scoreTokens(queryTokens, tokenize(candidate));
        if (value > score) {
          score = value;
          matchedOn = candidate;
        }
      });
      return { product, score: Math.round(score * 100) / 100, matchedOn };
    })
    .filter((entry) => entry.score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

module.exports = { rankProducts, normalize };
