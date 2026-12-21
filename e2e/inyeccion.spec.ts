// Intentos de inyección en cada campo de texto que escribe el ganadero, revisados en cada pantalla
// donde ese texto vuelve a salir. Ninguna carga se debe ejecutar ni llegar al HTML como código, y el
// texto se tiene que ver tal cual. Se corre dos veces: con la CSP de la app y sin ella (bypassCSP),
// para probar el escape (esc()) sin la red de la CSP: sin CSP, una carga sin escapar sí se ejecutaría.
// Fuera: el peso (campo numérico: el navegador no deja escribir texto) y las fechas (selector de fecha).
import { expect, test } from "@playwright/test";
import {
  abrirApp,
  agregarAnimal,
  anotar,
  FOTO_1,
  hoja,
  irALista,
  llenarAnimal,
  pestana,
  recordar,
  registrar,
  titulo,
  tocarEnHoja,
  CAMPOS_ANIMAL,
  type DatosAnimal,
} from "./ayudas";
import { CARGAS, carga, revisar, seVeTalCual, vigilar } from "./vigilar";

const CAMPOS_FICHA = [
  "arete",
  "nombre",
  "areteOficial",
  "raza",
  "madre",
  "padre",
  "potrero",
  "notas",
] as const;

for (const sinCSP of [false, true]) {
  test.describe(sinCSP ? "sin CSP (solo el escape)" : "con la CSP de la app", () => {
    test.use({ bypassCSP: sinCSP });

    for (const tipo of Object.keys(CARGAS)) {
      test(`inyección «${tipo}» en cada campo de texto`, async ({ page }) => {
        const dialogos = await vigilar(page);
        const errores = await abrirApp(page);
        const c = (campo: string) => carga(tipo, campo);
        const animal = Object.fromEntries(CAMPOS_FICHA.map((k) => [k, c(k)])) as DatosAnimal;
        const ficha = page.locator("#app");

        await test.step("formulario de animal nuevo → ficha", async () => {
          await agregarAnimal(page, animal, [FOTO_1], { revisarTitulo: false });
          await revisar(page, "ficha", dialogos);
          await expect(
            titulo(page),
            "[ficha] campo «Arete»: el título no lo muestra tal cual",
          ).toHaveText("Arete " + c("arete"));
          for (const k of CAMPOS_FICHA.slice(1))
            await seVeTalCual(page, "ficha", CAMPOS_ANIMAL[k], c(k));
        });

        await test.step("registro, cambio de potrero y recordatorio → historial", async () => {
          await registrar(page, { tipo: "Nota", detalle: c("detalle") });
          await registrar(page, { tipo: "Cambio de potrero", potrero: c("potreroNuevo") });
          await recordar(page, c("recordatorio"));
          await revisar(page, "ficha con historial", dialogos);
          await seVeTalCual(page, "ficha · historial", "Detalle", c("detalle"));
          await seVeTalCual(page, "ficha · historial", "Nuevo potrero", c("potreroNuevo"));
          await seVeTalCual(page, "ficha · pendientes", "¿Qué hay que hacer?", c("recordatorio"));
        });

        await test.step("hoja de registro: «Usados antes»", async () => {
          await ficha.locator(".acts-ficha").getByRole("button", { name: "Registrar" }).click();
          await hoja(page).getByLabel("Tipo").selectOption({ label: "Nota" });
          await revisar(page, "hoja de registro", dialogos);
          // Solo salen los detalles de 60 letras o menos.
          if (c("detalle").length <= 60)
            await expect(
              hoja(page)
                .getByRole("group", { name: "Usados antes" })
                .getByRole("button", { name: c("detalle"), exact: true }),
              "[hoja de registro] «Usados antes»: el detalle no sale tal cual",
            ).toBeVisible();
          await tocarEnHoja(page, "Cancelar");
        });

        await test.step("visor de fotos: nota de la foto", async () => {
          await ficha.locator(".hero").click();
          await page.locator(".lb").getByRole("button", { name: "Editar" }).click();
          await hoja(page).getByLabel("Nota").fill(c("notaFoto"));
          await tocarEnHoja(page, "Guardar");
          await expect(
            page.locator("#lbc"),
            "[visor] campo «Nota»: no se ve tal cual",
          ).toContainText(c("notaFoto"));
          await revisar(page, "visor", dialogos);
          await page.keyboard.press("Escape");
        });

        await test.step("lista del hato, filtro de potrero y búsqueda", async () => {
          await irALista(page);
          await revisar(page, "lista", dialogos);
          await seVeTalCual(page, "lista", "Nombre", c("nombre"));
          await expect(
            page
              .getByLabel("Filtrar por potrero")
              .locator("option")
              .filter({ hasText: c("potreroNuevo") }),
            "[lista] filtro de potrero: la opción no sale tal cual",
          ).toHaveText(c("potreroNuevo"));
          const buscar = page.getByLabel("Buscar animal");
          await buscar.fill(c("busqueda"));
          await expect(page.locator("#lista")).toContainText("Sin resultados");
          // Al volver, la lista se arma de nuevo con lo buscado dentro del atributo value.
          await pestana(page, "Pendientes");
          await pestana(page, "Mi hato");
          await expect(buscar, "[lista] búsqueda: el texto buscado no vuelve tal cual").toHaveValue(
            c("busqueda"),
          );
          await revisar(page, "lista con búsqueda", dialogos);
          await buscar.fill("");
        });

        await test.step("pantalla Potreros y la de un potrero", async () => {
          await irALista(page);
          await page.getByRole("link", { name: "Potreros" }).click();
          await revisar(page, "Potreros", dialogos);
          await seVeTalCual(page, "Potreros", "Potrero actual", c("potrero"));
          await seVeTalCual(page, "Potreros", "Nuevo potrero", c("potreroNuevo"));
          await page
            .locator('[data-v^="potrero-"]')
            .filter({ hasText: c("potreroNuevo") })
            .click();
          await revisar(page, "pantalla de un potrero", dialogos);
          await expect(
            titulo(page),
            "[pantalla de un potrero] el título no muestra el nombre tal cual",
          ).toHaveText(c("potreroNuevo"));
          await expect(
            page.locator("#fp").getByLabel("Nombre"),
            "[pantalla de un potrero] el nombre no vuelve tal cual en el campo",
          ).toHaveValue(c("potreroNuevo"));
          await expect(
            page.getByLabel("Unir con otro potrero").locator("option"),
            "[pantalla de un potrero] el otro potrero no sale tal cual para unir",
          ).toHaveText([c("potrero")]);
        });

        await test.step("Cuentas: categoría nueva y detalle de un gasto", async () => {
          // «cat»: el nombre de categoría tiene tope de 60 letras y la carga más larga cabe así.
          await anotar(page, {
            tipo: "gasto",
            monto: "1500",
            categoriaNueva: c("cat"),
            detalle: c("detalleCuenta"),
          });
          await revisar(page, "Cuentas", dialogos);
          await seVeTalCual(page, "Cuentas", "Categoría", c("cat"));
          await seVeTalCual(page, "Cuentas", "Detalle del gasto", c("detalleCuenta"));
          await page.locator('[data-act="mov-edit"]').first().click();
          await revisar(page, "hoja de editar gasto", dialogos);
          await expect(
            hoja(page).getByLabel("Detalle (opcional)"),
            "[hoja de gasto] el detalle no vuelve tal cual en el campo",
          ).toHaveValue(c("detalleCuenta"));
          await expect(
            hoja(page).getByRole("radio", { name: c("cat"), exact: true }),
            "[hoja de gasto] la categoría no sale tal cual",
          ).toBeChecked();
          await tocarEnHoja(page, "Cancelar");
          await page.getByRole("link", { name: "Categorías" }).click();
          await revisar(page, "Categorías", dialogos);
          await seVeTalCual(page, "Categorías", "Categoría", c("cat"));
          await page.locator('[data-act="cat-abrir"]').first().click();
          await revisar(page, "hoja de una categoría", dialogos);
          await expect(
            hoja(page).getByLabel("Nombre"),
            "[hoja de una categoría] el nombre no vuelve tal cual en el campo",
          ).toHaveValue(c("cat"));
          await tocarEnHoja(page, "Cancelar");
        });

        await test.step("alquiler: potrero alquilado → Pendientes → Pagar → el pago en Cuentas", async () => {
          await irALista(page);
          await page.getByRole("link", { name: "Potreros" }).click();
          await page
            .locator('[data-v^="potrero-"]')
            .filter({ hasText: c("potreroNuevo") })
            .click();
          const fp = page.locator("#fp");
          await fp.getByRole("radio", { name: "Alquilado", exact: true }).check();
          await fp.getByLabel("Tarifa por cabeza al mes (₡)").fill("10000");
          await fp.getByLabel("Día de pago").selectOption("31");
          await fp.getByRole("radio", { name: /^Por días/ }).check();
          await fp.getByLabel("Alquilado desde").fill("2026-02-01");
          await revisar(page, "pantalla de un potrero alquilado", dialogos);
          await fp.getByRole("button", { name: "Guardar" }).click();
          await expect(page).toHaveURL(/#potreros$/);
          // revisar() mira el DOM de ese momento: primero que Potreros esté dibujada.
          await expect(titulo(page)).toHaveText("Potreros");
          await revisar(page, "Potreros con uno alquilado", dialogos);
          await pestana(page, "Pendientes");
          await revisar(page, "Pendientes con alquiler", dialogos);
          await seVeTalCual(page, "Pendientes", "Potrero alquilado", c("potreroNuevo"));
          // El del 28 feb ya venció (y el animal entró hoy: ₡0): se paga lo que se escriba.
          await page.locator('[data-act="alq-pagar"]').first().click();
          await revisar(page, "hoja de pagar", dialogos);
          await expect(
            hoja(page).getByRole("heading"),
            "[hoja de pagar] el potrero no sale tal cual",
          ).toHaveText("Pagar alquiler de " + c("potreroNuevo"));
          await hoja(page).getByLabel("Monto pagado (₡)").fill("1000");
          await tocarEnHoja(page, "Marcar pagado");
          await expect(page.locator(".overlay")).toHaveCount(0);
          await pestana(page, "Cuentas");
          await page.locator('[data-act="mov-edit"][data-id^="alq_"]').click();
          await revisar(page, "hoja de un pago de alquiler", dialogos);
          await hoja(page).getByLabel("Detalle (opcional)").fill(c("detallePago"));
          await tocarEnHoja(page, "Guardar");
          await expect(page.locator(".overlay")).toHaveCount(0);
          await revisar(page, "Cuentas con el alquiler", dialogos);
          await seVeTalCual(page, "Cuentas", "Potrero del pago", c("potreroNuevo"));
          await seVeTalCual(page, "Cuentas", "Detalle del pago", c("detallePago"));
          await page.locator('[data-act="mov-edit"][data-id^="alq_"]').click();
          await expect(
            hoja(page).getByLabel("Detalle (opcional)"),
            "[hoja de un pago] el detalle no vuelve tal cual en el campo",
          ).toHaveValue(c("detallePago"));
          await tocarEnHoja(page, "Cancelar");
          // La pantalla del potrero, con su pago.
          await irALista(page);
          await page.getByRole("link", { name: "Potreros" }).click();
          await page
            .locator('[data-v^="potrero-"]')
            .filter({ hasText: c("potreroNuevo") })
            .click();
          await revisar(page, "pantalla de un potrero con pagos", dialogos);
        });

        await test.step("Pendientes", async () => {
          await pestana(page, "Pendientes");
          await revisar(page, "Pendientes", dialogos);
          await seVeTalCual(page, "Pendientes", "¿Qué hay que hacer?", c("recordatorio"));
          await seVeTalCual(page, "Pendientes", "Arete", c("arete"));
        });

        await test.step("registrar a varios: búsqueda, filtros, detalle, Revisar y deshacer", async () => {
          await irALista(page);
          await ficha.getByRole("link", { name: "Registrar a varios" }).click();
          const buscar = ficha.getByLabel("Buscar por arete o nombre");
          await buscar.fill(c("busqueda"));
          await revisar(page, "registrar a varios · búsqueda", dialogos);
          await buscar.fill("");
          // Filtros con el potrero y la raza del animal (texto del usuario en las opciones).
          await revisar(page, "registrar a varios · filtros", dialogos);
          await ficha.getByRole("button", { name: /^Marcar / }).click();
          await seVeTalCual(page, "registrar a varios · lista", "Nombre", c("nombre"));
          await ficha.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
          await ficha.getByLabel("Detalle (opcional)").fill(c("detalle"));
          await ficha.getByText("En unos días").click();
          await ficha.getByRole("button", { name: "1 mes" }).click();
          await revisar(page, "registrar a varios · qué registrar", dialogos);
          await ficha.getByRole("button", { name: "Siguiente: revisar" }).click();
          await revisar(page, "registrar a varios · revisar", dialogos);
          await seVeTalCual(page, "registrar a varios · revisar", "Detalle", c("detalle"));
          await ficha.getByText(/^Ver los /).click();
          await seVeTalCual(page, "registrar a varios · revisar", "Arete", c("arete"));
          await ficha.getByRole("button", { name: /^Guardar / }).click();
          await expect(page.locator("#toast")).toHaveText(/^Registrado a /);
          // La tarjeta de deshacer y su pregunta; se deshace para que lo demás siga igual.
          await ficha.getByRole("link", { name: "Registrar a varios" }).click();
          await revisar(page, "registrar a varios · deshacer", dialogos);
          await ficha.getByRole("button", { name: "Deshacer ese registro en grupo" }).click();
          await revisar(page, "registrar a varios · pregunta de deshacer", dialogos);
          await tocarEnHoja(page, "Deshacer");
          await expect(page.locator("#toast")).toHaveText(/^Se deshizo/);
          // Peso: el nombre del animal en la etiqueta de su campo y en Revisar.
          await ficha.getByRole("button", { name: /^Marcar / }).click();
          await ficha.getByRole("button", { name: "Siguiente: qué registrar" }).first().click();
          await ficha.getByText("Peso", { exact: true }).click();
          await revisar(page, "registrar a varios · pesos", dialogos);
          await seVeTalCual(page, "registrar a varios · pesos", "Nombre", c("nombre"));
          await ficha.locator(".r-peso").first().fill("300");
          await ficha.getByRole("button", { name: "Siguiente: revisar" }).click();
          await revisar(page, "registrar a varios · revisar pesos", dialogos);
          await seVeTalCual(page, "registrar a varios · revisar pesos", "Nombre", c("nombre"));
          // Cambio de potrero: los potreros en la lista del destino y en «Qué cambia».
          await ficha.getByRole("button", { name: "Volver al paso anterior" }).click();
          await ficha.getByText("Cambio de potrero", { exact: true }).click();
          await ficha.getByLabel("A qué potrero van").selectOption({ label: "Sin potrero" });
          await revisar(page, "registrar a varios · cambio de potrero", dialogos);
          await ficha.getByRole("button", { name: "Siguiente: revisar" }).click();
          await revisar(page, "registrar a varios · revisar cambio de potrero", dialogos);
          await expect(
            ficha.locator(".efecto-cambio p"),
            "[registrar a varios · revisar cambio de potrero] el potrero no sale tal cual",
          ).toContainText("Salen de " + c("potreroNuevo") + " (");
          await page.goto("./#");
          await tocarEnHoja(page, "Salir");
        });

        await test.step("formulario de edición: cada valor dentro de su campo", async () => {
          await irALista(page);
          await page.locator("#lista .card").first().click();
          await ficha.locator(".acts-ficha").getByRole("button", { name: "Editar" }).click();
          await revisar(page, "formulario de edición", dialogos);
          const esperado: DatosAnimal = { ...animal, potrero: c("potreroNuevo") };
          for (const k of CAMPOS_FICHA)
            await expect(
              page.locator("#fa").getByLabel(CAMPOS_ANIMAL[k], { exact: true }),
              `[formulario de edición] campo «${CAMPOS_ANIMAL[k]}»: el valor no vuelve tal cual`,
            ).toHaveValue(esperado[k]!);
        });

        await test.step("vender con detalle de salida", async () => {
          await llenarAnimal(page, { estado: "Vendido", estadoNota: c("estadoNota") });
          await page.locator("#fa").getByRole("button", { name: "Guardar" }).click();
          await expect(ficha.locator(".pill.st")).toHaveText("Vendido");
          await revisar(page, "ficha de animal vendido", dialogos);
          await seVeTalCual(page, "ficha de animal vendido", "Detalle (salida)", c("estadoNota"));
        });

        await test.step("pregunta de arete repetido", async () => {
          // Otro animal en finca con el mismo arete: la pregunta lleva el arete.
          await agregarAnimal(page, { arete: c("arete") });
          await agregarAnimal(page, { arete: c("arete") });
          await expect(
            hoja(page).getByRole("heading"),
            "[pregunta de arete repetido] el arete no sale tal cual",
          ).toHaveText(
            "Ya tienes otro animal en finca con el arete " +
              c("arete") +
              ". ¿Guardar de todos modos?",
          );
          await revisar(page, "pregunta de arete repetido", dialogos);
          await tocarEnHoja(page, "Cancelar");
        });

        await test.step("venta: búsqueda, comprador y notas → la venta, Cuentas y la ficha", async () => {
          await page.goto("./#venta");
          const buscar = ficha.getByLabel("Buscar por arete o nombre");
          await buscar.fill(c("buscarVenta"));
          await revisar(page, "venta · búsqueda", dialogos);
          await buscar.fill("");
          await ficha.locator("#v-lista input.v-elegir").first().check();
          await ficha.getByRole("button", { name: "Siguiente: pesos y precios" }).click();
          await revisar(page, "venta · pesos y precios", dialogos);
          await ficha.getByLabel("Peso (kg)").fill("400");
          await ficha.getByLabel("Precio por kilo (₡)", { exact: true }).fill("1200");
          await ficha.getByRole("button", { name: "Siguiente: revisar" }).click();
          await ficha.getByLabel("Comprador (opcional)").fill(c("comprador"));
          await ficha.getByLabel("Notas (opcional)").fill(c("notasVenta"));
          await revisar(page, "venta · revisar", dialogos);
          await ficha.getByRole("button", { name: "Guardar venta" }).click();
          await expect(titulo(page)).toHaveText(/^Venta del/);
          await revisar(page, "venta guardada", dialogos);
          await seVeTalCual(page, "venta guardada", "Comprador", c("comprador"));
          await seVeTalCual(page, "venta guardada", "Notas", c("notasVenta"));
          // La línea de la venta abre la ficha: «Detalle (salida)» es el comprador.
          await ficha.locator(".lista-revisar a.row").first().click();
          await expect(page).toHaveURL(/#animal-/);
          await expect(page.locator(".acts-ficha")).toBeVisible();
          await revisar(page, "ficha de animal vendido en una venta", dialogos);
          await seVeTalCual(
            page,
            "ficha de animal vendido en una venta",
            "Comprador",
            c("comprador"),
          );
          await ficha.getByRole("button", { name: "Editar" }).click();
          await revisar(page, "formulario de animal en una venta", dialogos);
          await page.goBack();
          await pestana(page, "Cuentas");
          await revisar(page, "Cuentas con la venta", dialogos);
          await seVeTalCual(page, "Cuentas con la venta", "Comprador", c("comprador"));
          // Reportes del mes: la venta (comprador), el alquiler (potrero) y la ganancia (arete).
          await page.getByRole("link", { name: "Reportes del período" }).click();
          await expect(page).toHaveURL(/#reportes$/);
          await expect(titulo(page)).toHaveText("Reportes");
          await revisar(page, "Reportes", dialogos);
          await seVeTalCual(page, "Reportes", "Comprador", c("comprador"));
          await seVeTalCual(page, "Reportes", "Potrero alquilado", c("potreroNuevo"));
          await seVeTalCual(page, "Reportes", "Arete", c("arete"));
        });

        expect(errores, "Errores de JavaScript en la página").toEqual([]);
      });
    }
  });
}
