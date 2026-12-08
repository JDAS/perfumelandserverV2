const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const CustomObject = require("../models/CustomObject");
const { getSuiteById } = require("../data/suites");

// Agrega el campo "hidden" (Oculta) a ventas. Las ventas ocultas no salen en la
// lista; se ven con ?ocultas=1 en la URL.
async function run() {
  await connectDB();

  const sales = await CustomObject.findOne({ apiName: "sales" });
  if (!sales) throw new Error("No existe el objeto sales");

  const suite = getSuiteById("commerce-ops");
  const source = (suite?.objects || []).find((object) => object.apiName === "sales");
  const field = source?.fields?.find((item) => item.apiName === "hidden");
  if (!field) throw new Error("El campo hidden no esta en suites.js");

  const next = sales.toObject();
  if (!next.fields.some((item) => item.apiName === "hidden")) {
    next.fields.push(field);
  }

  const details = (next.layout?.[0]?.sections || []).find((s) => s.label === "Detalles");
  if (details && !details.fields.includes("hidden")) {
    details.fields.push("hidden");
  }

  sales.set({ fields: next.fields, layout: next.layout });
  await sales.save();
  console.log("Campo hidden listo en sales");
}

run()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
