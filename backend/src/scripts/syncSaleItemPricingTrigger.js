const mongoose = require("mongoose");
const path = require("path");

const envPath = path.resolve(__dirname, "../../.env");
require("dotenv").config({ path: envPath });

const connectDB = require("../config/db");
const CustomObject = require("../models/CustomObject");
const { getSuiteById } = require("../data/suites");

// Triggers de sale_item que este script administra. Se toman de la suite
// commerce-ops (fuente de verdad) y reemplazan a los del objeto en la base.
// "Colocar precio al editar" es el nombre viejo: re-preciaba cualquier edicion
// de una linea con el precio y costo de hoy; se elimina al sincronizar.
const MANAGED_TRIGGER_NAMES = new Set([
  "Colocar precio al crear",
  "Colocar precio al editar",
  "Copiar estado de venta al editar",
  "Recalcular precio al cambiar producto",
]);

function getSuiteSaleItemTriggers() {
  const suite = getSuiteById("commerce-ops");
  const saleItem = (suite?.objects || []).find((object) => object.apiName === "sale_item");

  if (!saleItem) {
    throw new Error("La suite commerce-ops no define sale_item");
  }

  return (saleItem.automationTriggers || []).filter((trigger) =>
    MANAGED_TRIGGER_NAMES.has(trigger.name)
  );
}

async function main() {
  await connectDB();

  const objectDefinition = await CustomObject.findOne({ apiName: "sale_item" });

  if (!objectDefinition) {
    throw new Error("No se encontro el objeto sale_item");
  }

  const remainingTriggers = (objectDefinition.automationTriggers || []).filter(
    (trigger) => !MANAGED_TRIGGER_NAMES.has(trigger.name)
  );
  const suiteTriggers = getSuiteSaleItemTriggers();

  objectDefinition.automationTriggers = [...remainingTriggers, ...suiteTriggers];
  objectDefinition.markModified("automationTriggers");

  await objectDefinition.save();

  console.log(
    "Triggers de sale_item sincronizados:",
    objectDefinition.automationTriggers.map((trigger) => `${trigger.name} (${trigger.when})`)
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
