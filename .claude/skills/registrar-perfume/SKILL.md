---
name: registrar-perfume
description: Registrar un perfume nuevo en el catalogo de Perfumeland usando el MCP perfumeland. Usar cuando el usuario diga "registra este perfume", "sube este perfume", "agrega al catalogo" o pase un nombre de perfume con su precio de contado para crearlo.
---

# Registrar perfume

El usuario pasa **un nombre (a veces mal escrito o incompleto) y el precio de contado**.
Tu trabajo: corregir e identificar el perfume, completar la ficha con el estilo del
catalogo, **pedir aprobacion** y solo entonces crearlo.

Herramientas del MCP `perfumeland`: `find_products`, `describe_object`, `list_records`,
`add_select_option`, `create_record`, `get_record`.
Si faltan las de escritura, el MCP corre sin `PERFUMELAND_MCP_ALLOW_WRITES=true`: avisa y detente.

## Pasos

1. **Identificar el perfume real.** Corrige ortografia y deduce marca y nombre oficial
   (ej. "lataffa asad elixr" → marca `Lattafa`, nombre `Asad Elixir`). Si dudas entre
   variantes (Elixir / Intense / Parfum / flankers) o el nombre es ambiguo, busca en la web
   (Fragrantica, sitio de la marca) y pregunta al usuario en vez de adivinar.

2. **Revisar duplicados.** Corre `find_products` con el nombre corregido y con el original.
   Si hay un candidato con score >= 0.85 de la misma marca, muestralo y pregunta si es el
   mismo perfume antes de seguir (no crear duplicados).

3. **Marca.** Corre `describe_object` de `product` y busca la marca en las opciones de
   `brand`, ignorando mayusculas, acentos y espacios.
   - Si existe, usa **exactamente** la opcion existente.
   - Hay opciones duplicadas o mal escritas (`Lataffa`/`Lattafa`, `Carolina Herrer`/`Carolina Herrera`).
     Usa la ortografia correcta (`Lattafa`, `Carolina Herrera`).
   - Si no existe, propon crearla con su ortografia oficial; se crea con `add_select_option`
     (object `product`, field `brand`) **solo despues de la aprobacion**.

4. **Armar la ficha** siguiendo el estilo de los productos ya cargados. Si necesitas
   referencia, mira 2-3 con `list_records` (object `product`, view `catalog_ready`, limit 3).

   | Campo | Regla |
   | --- | --- |
   | `name` | Nombre comercial **sin la marca**, con mayusculas oficiales: `Club de Nuit Intense Overdose`, `9PM Elixir`, `Blue Sapphire`. Sin "EDP", ni ml. |
   | `brand` | Opcion del select (paso 3). |
   | `price` | Precio de contado que dio el usuario, numero entero en colones (`27.000` → `27000`). Nunca lo inventes; si falta, pidelo. |
   | `description` | Dos parrafos separados por `\n`. **1:** "Una fragancia <familia olfativa>, con salida de ..., corazon de ..., y fondo de ...". **2:** caracter (masculino/femenino/unisex, dulce, fresco...), ocasiones y clima de uso, y si aplica a que perfume famoso se parece ("Se suele comparar con ..."). Notas reales del perfume, verificadas; no inventes notas. |
   | `short_description` | El primer parrafo de `description`, identico. |
   | `aliases` | 6-10 lineas separadas por `\n`. Primera linea = `name`. Incluye: `Marca Nombre`, `Nombre Marca`, `Nombre EDP` (o su concentracion), abreviaturas usadas en el mercado (`CDN`, `AOU`, `YSL`...), linea/coleccion si aplica (`Lattafa Pride ...`), errores de escritura comunes y el nombre tal como lo escribio el usuario si era distinto. |
   | `volume` | ml. Usa la presentacion que se vende normalmente (casi siempre 100); si el usuario indico otra, usa esa. |
   | `gender` | `Hombre`, `Mujer`, `Unisex` o `Ninos`, segun como se comercializa. |
   | `isactive` | `true` |
   | `track_inventory` | `true` |
   | `featured` | `false` salvo que el usuario diga lo contrario |
   | `catalog_status` | `Pendiente completar` (todavia no tiene foto). Usa `Listo para catalogo` solo si el usuario lo pide. |

5. **Pedir aprobacion.** Muestra la ficha completa en un bloque legible: nombre original →
   nombre corregido, marca (indicando si es **nueva**), precio, volumen, genero, descripcion,
   aliases y estado. Termina preguntando: "¿Apruebas subirlo asi? Puedes pedir cambios."
   **No llames ninguna herramienta de escritura hasta que el usuario apruebe de forma
   explicita** ("si", "dale", "aprobado", "subelo"). Si pide cambios, ajusta y vuelve a mostrar.

6. **Subir.** Con aprobacion:
   1. Si la marca es nueva: `add_select_option` (`product`, `brand`, marca).
   2. `create_record` con object `product` y los campos del paso 4.
   3. Si la respuesta trae `blockedFields` o errores, reportalos sin reintentar a ciegas.

7. **Confirmar.** Responde con el `_id` creado, nombre, marca y precio. Recuerda que queda en
   `Pendiente completar` hasta subir la foto. Ofrece registrar su inventario con la skill
   `registrar-inventario`.

## Varios perfumes a la vez

Si el usuario pasa una lista, prepara todas las fichas, muestralas juntas (resumen en tabla +
descripciones/aliases debajo) y pide una sola aprobacion; el usuario puede aprobar algunos y
excluir otros. Sube solo los aprobados.
