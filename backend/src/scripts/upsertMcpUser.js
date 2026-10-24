try {
  require("dotenv").config();
} catch (error) {
  // Allow execution when env vars are already provided by the environment.
}

const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

// Crea o rota la contrasena del usuario admin que usa el servidor MCP.
// La contrasena se recibe por MCP_USER_PASSWORD para no dejarla en el historial.
async function run() {
  const email = String(process.env.MCP_USER_EMAIL || "mcp@perfumeland.local")
    .trim()
    .toLowerCase();
  const password = process.env.MCP_USER_PASSWORD;

  if (!process.env.MONGO_URI) {
    throw new Error(
      "MONGO_URI no esta definida. Configura backend/.env o exporta la variable antes de correr el script."
    );
  }

  if (!password || password.length < 16) {
    throw new Error("MCP_USER_PASSWORD es obligatoria (minimo 16 caracteres)");
  }

  await connectDB();

  const hashedPassword = await bcrypt.hash(password, 10);
  const existing = await User.findOne({ email });

  if (existing) {
    existing.password = hashedPassword;
    existing.isAdmin = true;
    await existing.save();
    console.log(`Usuario MCP actualizado: ${email}`);
  } else {
    await User.create({
      name: "Claude MCP",
      email,
      password: hashedPassword,
      isAdmin: true,
    });
    console.log(`Usuario MCP creado: ${email}`);
  }
}

run()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
