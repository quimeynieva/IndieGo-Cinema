# IndieGo Cinema | Sistema Integral de Videoclub y Cine 89

¡Hola! Este repositorio contiene el desarrollo de **IndieGo Cinema**, un sistema web interactivo creado como Trabajo Práctico Integrador para la materia Programación IV en la Universidad Tecnológica Nacional (UTN FRA). 

La idea principal detrás de este proyecto fue fusionar la nostalgia y la identidad visual de un videoclub analógico de los años 80 con un desarrollo web moderno, robusto y altamente reactivo, utilizando tecnologías de punta tanto en el frontend como en el backend.

---

## El Enfoque y la Experiencia Visual

Desde el primer momento quisimos alejarnos de las páginas de cine genéricas y aburridas. Por eso, diseñamos una interfaz completamente personalizada con Tailwind CSS que evoca la estética de las cintas de VHS, los paneles de fósforo ámbar y los tickets de papel térmico. 

Cada detalle visual fue pensado para que la navegación se sienta inmersiva, manteniendo una paleta de colores basada en oscuros profundos, acentos en amarillo mostaza y transiciones dinámicas en fucsia/magenta, acompañada de animaciones sutiles y estilos tipográficos retro.

---

## Stack Tecnológico

El proyecto está estructurado bajo una arquitectura limpia y moderna:

* **Frontend:** Desarrollado íntegramente en **Angular 22**, haciendo uso intensivo de **Standalone Components**, **Signals** para una gestión de estado reactiva y fluida, y `inject()` para la inyección de dependencias.
* **Estilos y UI:** **Tailwind CSS**, complementado con componentes personalizados para mapas de salas, modales y tickets troquelados.
* **Backend y Base de Datos:** **Supabase**, utilizando PostgreSQL como motor relacional, autenticación nativa de usuarios, disparadores (Triggers PL/pgSQL) y políticas de seguridad estrictas (**Row Level Security - RLS**).
* **Despliegue y Control:** Control de versiones con Git y despliegue continuo optimizado en **Vercel** (https://agustina-nieva-tp1-prog4-2026-c2-bq.vercel.app).

---

## Módulos y Funcionalidades Principales

### 1. Sistema Temporal de Cartelera
El catálogo de películas no es estático; se rige por un motor temporal inteligente basado en las fechas de las funciones cargadas en la base de datos:
* **Cartelera:** Muestra las proyecciones activas a corto plazo (de 1 a 6 días).
* **Preventa:** Adelantos y estrenos próximos (entre 8 y 30 días).
* **Próximamente:** Títulos con fechas lejanas (>30 días) que se muestran de manera informativa sin funciones abiertas para evitar inconsistencias operativas.

### 2. Flujo de Compra y Butacas (Entradas y Candy Bar)
* **Mapa de Sala:** Selección interactiva de ubicaciones diferenciando precios Base y VIP en tiempo real.
* **Candy Bar Independiente:** Permite realizar compras exclusivas de snacks sin necesidad de adquirir entradas de cine, generando un código QR independiente para retiro directo en mostrador.
* **Carrito y Cupones:** Un resumen de compra transparente que permite eliminar ítems de forma individual, aplicar cupones de descuento validados con control de uso por socio (límites individuales y no globales), y canjear puntos de fidelidad o saldo a favor por cancelaciones previas.

### 3. Panel de Administración Avanzado
Pensado para la gestión total del complejo por parte del personal autorizado:
* **Auto-asignación de Salas:** Herramienta donde el administrador selecciona película, fecha y horario, y el sistema busca una sala disponible automáticamente bloqueando 30 minutos de limpieza entre funciones para evitar colisiones horarias.
* **Inventario y Cupones:** Control directo de precios de entradas, productos del Candy Bar y creación de cupones de descuento.
* **Auditoría:** Registro detallado de operaciones críticas realizadas en el sistema.

### 4. Experiencia de Usuario, Perfil y Tickets Térmicos
* **Autenticación y Perfiles:** Registro de socios con validación de e-mails duplicados, recuperación de contraseña por correo (`resetPasswordForEmail`), módulo de edición de datos personales, cambio de clave y visualización de puntos de fidelidad junto con el historial de compras.
* **Impresión de Tickets:** Integración de reglas CSS nativas de impresión (`@media print`) para que los usuarios puedan imprimir sus pases emulando un recibo térmico analógico de época, limpio de elementos innecesarios y optimizado para una sola hoja.
* **Diseño Responsive:** Adaptabilidad fluida garantizada en teléfonos móviles, tablets y escritorios.

---

