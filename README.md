# TP1 - Programación IV: IndieGo Cinema

Trabajo práctico de la materia Programación IV (UTN). Consiste en el desarrollo de una aplicación web para la gestión y compra de entradas de cine, con foco en una identidad visual única y cuidada.

**Alumna:** Agustina Nieva  
**Tecnología principal:** Angular (v22)

---

## Propuesta Estética

Para este proyecto me alejé de los diseños planos y modernos genéricos para buscar una estética con personalidad propia: **cine vintage y videoclub retro**.

* **Menú con estética de lomos de VHS:** Los botones de navegación principales emulan la vista lateral de cassettes de video apilados (con su carcasa oscura, el clásico bloque amarillo, la etiqueta de papel y las franjas de color típicas de las marcas analógicas). Al pasar el cursor, el cassette se desliza como si lo estuvieras sacando de la repisa.
* **Separador de película de 35mm:** La transición entre la barra superior y el contenido principal es una tira de celuloide continuo con sus orificios de arrastre (*sprocket holes*).
* **Marquesinas con luces incandescentes:** Los carteles de los estrenos están enmarcados en marquesinas de teatro antiguo con bombillas redondas que tienen un resplandor cálido y una animación suave de parpadeo que simula luces reales.
* **Paleta de colores:** Se combinó un morado vintage para el encabezado con un rojo terciopelo / burdeos oscuro para el fondo principal, inspirado en los telones y las butacas de las salas de cine clásico, haciendo que resalten los amarillos y dorados de las luces.

---

## Decisiones Técnicas y Arquitectura

* **Standalone Components:** La aplicación no utiliza los `NgModule` tradicionales. Se implementó una arquitectura basada en componentes independientes que reduce el código innecesario y mejora la modularidad.
* **Enrutamiento y Lazy Loading:** El template principal (`app.html`) solo actúa como contenedor con el `<router-outlet>`. La pantalla de inicio (`LandingComponent`) se carga de forma diferida mediante `loadComponent`, permitiendo que el navegador solo descargue el código de cada página cuando el usuario navega a ella.
* **Reactividad con Signals:** Se utilizaron Signals de Angular (`signal()`) para manejar el estado local del menú, las listas de películas y las bombillas. Es el sistema reactivo nativo más nuevo de Angular, que actualiza de manera precisa solo la parte del DOM que cambia.
* **CSS modular y variables:** Todos los colores, tipografías y sombras están declarados como variables en `styles.css`. De esta manera, cuando se incorporen las tipografías finales o se conecten las imágenes del backend, los cambios se hacen en un solo lugar.
* **Despliegue y build optimizado:** Se configuró el `outputPath` y los presupuestos de estilos (`anyComponentStyle`) en `angular.json` para compilar de manera limpia en producción (Vercel).

---

## Estructura del Proyecto

```text
cinema/
├── src/
│   ├── app/
│   │   ├── pages/
│   │   │   └── landing/       # Componente de la landing page (HTML, CSS y TS)
│   │   ├── app.routes.ts      # Configuración de rutas con lazy loading
│   │   └── app.ts / app.html  # Componente raíz
│   ├── environments/          # Variables de entorno
│   ├── styles.css             # Paleta de colores y variables globales
│   └── index.html             # Carga de fuentes y metadatos
├── angular.json               # Configuración del compilador de Angular
├── vercel.json                # Reglas de enrutamiento para el deploy
└── package.json               # Dependencias del proyecto
```

---

## Cómo levantarlo en local

1. Clonar el repositorio.
2. Entrar a la carpeta del proyecto:
   ```bash
   cd cinema
   ```
3. Instalar las dependencias:
   ```bash
   npm install
   ```
4. Iniciar el servidor de desarrollo:
   ```bash
   npm start
   ```
5. Abrir en el navegador: `http://localhost:4200`

