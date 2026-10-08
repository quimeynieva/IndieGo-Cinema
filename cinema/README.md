# 🎬 IndieGo Cinema - Sistema de Gestión de Videoclub & Cine '89

Aplicación web desarrollada como Trabajo Práctico Integrador para Programación IV (UTN FRA), emulando la estética retro de un videoclub analógico de los años 80 combinada con un stack tecnológico moderno de alto rendimiento.

---

## 🛠️ Stack Tecnológico & Arquitectura

* **Frontend:** Angular 22 (Standalone Components, Signals, `inject()`, Reactive Forms).
* **Estilos:** Tailwind CSS (Diseño personalizado con paleta retro: negro profundo, amarillo mostaza, magenta/fucsia y efectos de viñeta/CRT).
* **Backend & Base de Datos:** Supabase (PostgreSQL, Row Level Security, Auth, Triggers PL/pgSQL).
* **Despliegue:** Vercel. (https://agustina-nieva-tp1-prog4-2026-c2-bq.vercel.app/)

---

## 🚀 Características Principales

1. **Sistema Temporal de Cartelera:**
   * **Cartelera:** Funciones activas a corto plazo (1 a 6 días).
   * **Preventa:** Adelantos y estrenos próximos (8 a 30 días).
   * **Próximamente:** Títulos futuros (más de 30 días) sin funciones activas para evitar desincronización comercial.

2. **Selección Interactiva de Butacas y Candy Bar:**
   * Mapa de sala interactivo con distinción de ubicaciones Base y VIP.
   * Carrito de compras unificado con cálculo de puntos de fidelidad, saldo a favor por cancelaciones y cupones de descuento personalizados.
   * Permite realizar compras exclusivas de mostrador (Candy Bar sin butacas) con generación de QR independiente.

3. **Panel de Administración Completo:**
   * Auto-asignación inteligente de salas con bloqueo automático de 30 minutos de limpieza entre funciones.
   * Gestión de inventario de Candy Bar, control de cupones de descuento por usuario (límites por socio) y reportes gráficos de ventas.
   * Log de auditoría detallado de operaciones críticas de administración.

4. **Experiencia de Usuario y Accesibilidad:**
   * Perfil de usuario completo con historial de compras, canjes y saldo a favor.
   * Sistema de reseñas con calificación interactiva por estrellas.
   * Estilos de impresión optimizados (`@media print`) para formato de ticket térmico/de papel retro.
   * Interfaz 100% Responsive adaptada para dispositivos móviles y escritorios.