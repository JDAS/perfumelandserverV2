---
name: registrar-inventario
description: Registrar compras de inventario (stock) de perfumes en Perfumeland usando el MCP perfumeland. Usar cuando el usuario pase nombre, precio mayorista y cantidad de uno o varios perfumes ("registra inventario", "llegaron estos perfumes", "ingresa stock", lista de compra al proveedor).
---

# Registrar inventario

El usuario pasa, por cada perfume: **nombre, precio mayorista y cantidad**. El nombre
puede venir distinto a como esta registrado (proveedor, typos, con marca, "EDP 100ml").
Tu trabajo: identificar el producto correcto, **pedir validacion** y luego crear los
registros de `stock`.

Herramientas del MCP `perfumeland`: `find_products`, `get_record`, `create_record`,
`update_record`. Si faltan las de escritura, el MCP corre sin
`PERFUMELAND_MCP_ALLOW_WRITES=true`: avisa y detente.

Cada registro de `stock` = una compra: `product` (id del producto), `wholesaleprice`
(precio mayorista unitario), `purchased` (cantidad). El campo `name` lo copia un trigger;
no lo envies. La cantidad disponible del producto se recalcula sola (rollup + formula).

## Pasos

1. **Interpretar la entrada.** Acepta texto libre, una linea por perfume o tablas pegadas.
   Precios: `14.500`, `14,500`, `₡14 500`, `14500` → `14500` (colones, entero). Si una
   linea no deja claro cual numero es precio y cual cantidad, o falta alguno, pregunta.
   Si el precio parece total de la linea y no unitario, pregunta.

2. **Identificar cada producto** con `find_products` (usa el texto tal cual; si no hay buen
   resultado, prueba tambien una version corregida por ti, sin marca, o solo con las
   palabras clave). Clasifica:
   - **Seguro**: mejor score >= 0.9 y al menos 0.1 por encima del segundo.
   - **Dudoso**: score entre 0.5 y 0.9, o dos candidatos cercanos (ej. `9PM` vs `9PM Elixir`,
     `Asad` vs `Asad Elixir`). Muestra hasta 3 opciones.
   - **No encontrado**: nada >= 0.5. Ofrece crearlo con la skill `registrar-perfume`
     (necesitaras el precio de contado) o omitirlo.
   Nunca asumas una variante (Elixir, Intense, Parfum, tester, decant, otro tamano) que el
   texto no indique.

3. **Revisiones extra por producto:**
   - `track_inventory` en `false`: avisa; el stock no sumara a disponibles. Propon activarlo.
   - `isactive` en `false`: avisa.
   - Mayorista >= precio de contado del producto: avisa (margen negativo).
   - Linea repetida en la misma entrada: preguntar si se suman o es un error.

4. **Pedir validacion.** Muestra una tabla:

   | # | Texto recibido | Producto identificado (marca, ml) | Confianza | Mayorista | Cant. | Disponible actual |

   Debajo, las opciones de los dudosos (numeradas) y la lista de no encontrados.
   Pregunta: "¿Confirmas? Puedes corregir filas (ej. '3 es la opcion b', 'quita la 5')."
   **No crees ningun registro hasta la confirmacion explicita.** Si corrige, actualiza la
   tabla y vuelve a confirmar.

5. **Subir.** Por cada fila aprobada: `create_record` object `stock` con
   `{ product, wholesaleprice, purchased }`. Si aprobo activar `track_inventory`, hazlo antes
   con `update_record` sobre el producto. Si una fila falla, sigue con las demas y reportala.

6. **Confirmar.** Tabla final: producto, cantidad ingresada, mayorista y disponible nuevo
   (consulta con `get_record` del producto o `find_products` con `refresh: true`). Lista lo
   que quedo pendiente (no encontrados, fallidos).
