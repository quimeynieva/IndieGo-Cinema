-- ==============================================================================
-- PROYECTO "INDIEGO" - ESQUEMA DE BASE DE DATOS SUPABASE (POSTGRESQL)
-- Incluye: Tablas principales, Foreign Keys, Triggers, RLS y Generador de Butacas
-- ==============================================================================

-- Habilitar extensión para UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 1. TABLA: salas
-- Esencial para asignación automática y clave foránea de functions y seats
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.salas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL,
    capacidad_total INTEGER NOT NULL DEFAULT 518,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 2. TABLA: users_profiles
-- Perfiles asociados a auth.users con campos requeridos por la consigna
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users_profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    rol TEXT NOT NULL DEFAULT 'cliente' CHECK (rol IN ('cliente', 'empleado', 'admin')),
    nombre TEXT,
    apellido TEXT,
    fecha_nacimiento DATE,
    sangre TEXT,
    ojos TEXT,
    vacaciones_dias INTEGER DEFAULT 0,
    puntos_fidelidad INTEGER DEFAULT 0,
    saldo_credito NUMERIC(10, 2) DEFAULT 0.00,
    legajo TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 3. TABLA: movies
-- Catálogo de películas, duración, restricciones y géneros
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.movies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    titulo TEXT NOT NULL,
    sinopsis TEXT,
    duracion_minutos INTEGER NOT NULL,
    restriccion_edad INTEGER NOT NULL DEFAULT 0, -- 0 (ATP), 13 (+13), 18 (+18)
    poster_url TEXT,
    estreno_fecha DATE NOT NULL,
    generos TEXT[] NOT NULL DEFAULT '{}',
    is_preventa BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 4. TABLA: functions
-- Proyecciones con control de horarios, margen de limpieza y sala
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.functions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    movie_id UUID NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
    sala_id UUID NOT NULL REFERENCES public.salas(id) ON DELETE CASCADE,
    fecha_hora_inicio TIMESTAMPTZ NOT NULL,
    fecha_hora_fin TIMESTAMPTZ NOT NULL, -- Duración + 30 min de limpieza
    precio_base NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    is_preventa BOOLEAN NOT NULL DEFAULT false,
    formato TEXT DEFAULT '2D' CHECK (formato IN ('2D', '3D', '4D', '5D')),
    idioma TEXT DEFAULT 'Castellano' CHECK (idioma IN ('Castellano', 'Subtitulada')),
    estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'cancelada')),
    motivo_cancelacion TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.functions
    ADD COLUMN IF NOT EXISTS estado TEXT NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'cancelada'));

ALTER TABLE public.functions
    ADD COLUMN IF NOT EXISTS motivo_cancelacion TEXT;

-- ------------------------------------------------------------------------------
-- 5. TABLA: seats
-- Matriz de butacas por sala (Estandar, Discapacidad [J-K], VIP [R, S, T])
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.seats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sala_id UUID NOT NULL REFERENCES public.salas(id) ON DELETE CASCADE,
    fila TEXT NOT NULL,
    columna INTEGER NOT NULL,
    bloque INTEGER NOT NULL DEFAULT 1, -- 1: Izquierda (4 o 2), 2: Centro (20 o 10), 3: Derecha (4 o 2)
    tipo TEXT NOT NULL CHECK (tipo IN ('Estandar', 'Discapacidad', 'VIP')),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(sala_id, fila, columna)
);

-- ------------------------------------------------------------------------------
-- 6. TABLA: tickets
-- Entradas individuales y consolidadas con QR único y Candy Bar
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    function_id UUID NOT NULL REFERENCES public.functions(id) ON DELETE CASCADE,
    seat_id UUID NOT NULL REFERENCES public.seats(id) ON DELETE CASCADE,
    user_profile_id UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL, -- Nullable para compra anónima
    status TEXT NOT NULL DEFAULT 'bloqueada' CHECK (status IN ('bloqueada', 'activa', 'cancelada', 'validada')),
    precio_pagado NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    qr_token TEXT NOT NULL,
    candy_items JSONB DEFAULT '[]'::jsonb, -- Productos del Candy Bar consolidados en el mismo QR
    bloqueado_hasta TIMESTAMPTZ, -- Control de concurrencia en tiempo real (TTL de reserva)
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 7. TABLA: candy_products
-- Productos del Candy Bar y combos configurables
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.candy_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL, -- 'Pochoclos', 'Bebidas', 'Golosinas', 'Combos'
    precio NUMERIC(10, 2) NOT NULL,
    imagen_url TEXT,
    is_combo BOOLEAN DEFAULT false,
    puntos_costo INTEGER DEFAULT 0, -- Puntos para canje por recompensas
    activo BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 8. TABLA: reviews
-- Reseñas y calificaciones (1 a 5 estrellas)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    movie_id UUID NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
    user_profile_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    puntuacion INTEGER NOT NULL CHECK (puntuacion >= 1 AND puntuacion <= 5),
    comentario TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(movie_id, user_profile_id)
);

-- ------------------------------------------------------------------------------
-- 9. TABLA: coupons
-- Cupones de descuento configurables (edad mínima, primera compra, % descuento)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.coupons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    codigo TEXT NOT NULL UNIQUE,
    porcentaje NUMERIC(5, 2) NOT NULL CHECK (porcentaje > 0 AND porcentaje <= 100),
    edad_minima INTEGER DEFAULT 0, -- Ej: 50 para mayores de 50 años
    is_first_purchase BOOLEAN DEFAULT false, -- Descuento de primera compra
    limite_usos INTEGER,
    usos_actuales INTEGER DEFAULT 0,
    activo BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.coupons
    ADD COLUMN IF NOT EXISTS limite_usos INTEGER;

ALTER TABLE public.coupons
    ADD COLUMN IF NOT EXISTS usos_actuales INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.cupones_usados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    coupon_code TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(user_id, coupon_code)
);

-- ------------------------------------------------------------------------------
-- 10. TABLA: audit_logs
-- Registro de auditoría para acciones administrativas y de empleados
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES public.users_profiles(id) ON DELETE SET NULL,
    accion TEXT NOT NULL,
    detalles JSONB,
    fecha_hora TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- ------------------------------------------------------------------------------
-- 11. TABLA: movie_alerts
-- Alertas de estreno para usuarios interesados en 'Próximamente'
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.movie_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    movie_id UUID NOT NULL REFERENCES public.movies(id) ON DELETE CASCADE,
    user_profile_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    notificado BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    UNIQUE(movie_id, user_profile_id)
);

-- ------------------------------------------------------------------------------
-- 12. TABLA: roles_personalizados
-- Roles configurables con permisos granulares por sección del panel Admin
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles_personalizados (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre TEXT NOT NULL UNIQUE,
    descripcion TEXT,
    permisos TEXT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.users_profiles
    ADD COLUMN IF NOT EXISTS custom_role_id UUID REFERENCES public.roles_personalizados(id) ON DELETE SET NULL;

-- ------------------------------------------------------------------------------
-- 13. TABLA: propuestas_peliculas
-- Propuestas de películas enviadas por clientes (máximo 1 pendiente por usuario)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.propuestas_peliculas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    titulo TEXT NOT NULL,
    descripcion TEXT NOT NULL,
    motivo TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aceptada', 'rechazada')),
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_propuestas_unica_pendiente_por_usuario
    ON public.propuestas_peliculas (user_id)
    WHERE (estado = 'pendiente');

-- ------------------------------------------------------------------------------
-- 14. TABLA: lista_espera
-- Cola de espera para funciones agotadas con turnos de 15 minutos
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lista_espera (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    function_id UUID NOT NULL REFERENCES public.functions(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    estado TEXT NOT NULL DEFAULT 'esperando' CHECK (estado IN ('esperando', 'notificado', 'completado', 'expirado', 'cancelado')),
    notificado_en TIMESTAMPTZ,
    expira_en TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_lista_espera_unica_activa_por_funcion
    ON public.lista_espera (function_id, user_id)
    WHERE (estado IN ('esperando', 'notificado'));

-- ------------------------------------------------------------------------------
-- 15. TABLA: notificaciones_usuario
-- Notificaciones persistentes y en tiempo real para lista de espera y cancelaciones
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notificaciones_usuario (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users_profiles(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL DEFAULT 'general' CHECK (tipo IN ('lista_espera', 'funcion_cancelada', 'general')),
    titulo TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    leida BOOLEAN NOT NULL DEFAULT false,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notificaciones_usuario_user_fecha
    ON public.notificaciones_usuario (user_id, created_at DESC);

-- ==============================================================================
-- FUNCIONES AUXILIARES & TRIGGERS
-- ==============================================================================

-- Función segura para obtener el rol del usuario actual (evita recursión en RLS)
CREATE OR REPLACE FUNCTION public.get_current_user_role()
RETURNS TEXT AS $$
  SELECT rol FROM public.users_profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Función segura para verificar permiso granular de administración (rol admin o rol personalizado)
CREATE OR REPLACE FUNCTION public.user_has_admin_permission(p_permiso TEXT)
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users_profiles up
    LEFT JOIN public.roles_personalizados rp ON rp.id = up.custom_role_id
    WHERE up.id = auth.uid()
      AND (
        up.rol = 'admin'
        OR (rp.permisos IS NOT NULL AND p_permiso = ANY(rp.permisos))
      )
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.user_has_any_admin_permission()
RETURNS BOOLEAN AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users_profiles up
    LEFT JOIN public.roles_personalizados rp ON rp.id = up.custom_role_id
    WHERE up.id = auth.uid()
      AND (
        up.rol = 'admin'
        OR (rp.permisos IS NOT NULL AND array_length(rp.permisos, 1) > 0)
      )
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Trigger para crear perfil automáticamente al registrarse en auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.users_profiles (
    id,
    nombre,
    apellido,
    rol,
    fecha_nacimiento,
    sangre,
    ojos,
    vacaciones_dias,
    puntos_fidelidad,
    saldo_credito,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nombre', ''),
    COALESCE(NEW.raw_user_meta_data->>'apellido', ''),
    COALESCE(NEW.raw_user_meta_data->>'rol', 'cliente'),
    NULLIF(NEW.raw_user_meta_data->>'fecha_nacimiento', '')::date,
    NULLIF(NEW.raw_user_meta_data->>'sangre', ''),
    NULLIF(NEW.raw_user_meta_data->>'ojos', ''),
    COALESCE((NEW.raw_user_meta_data->>'vacaciones_dias')::integer, 0),
    0,
    0.00,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    nombre = COALESCE(NULLIF(EXCLUDED.nombre, ''), users_profiles.nombre),
    apellido = COALESCE(NULLIF(EXCLUDED.apellido, ''), users_profiles.apellido),
    fecha_nacimiento = COALESCE(EXCLUDED.fecha_nacimiento, users_profiles.fecha_nacimiento),
    sangre = COALESCE(EXCLUDED.sangre, users_profiles.sangre),
    ojos = COALESCE(EXCLUDED.ojos, users_profiles.ojos),
    vacaciones_dias = COALESCE(EXCLUDED.vacaciones_dias, users_profiles.vacaciones_dias),
    updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

-- Habilitar RLS en todas las tablas
ALTER TABLE public.salas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.functions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candy_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movie_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles_personalizados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.propuestas_peliculas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lista_espera ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificaciones_usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cupones_usados ENABLE ROW LEVEL SECURITY;

-- 1. SALAS
CREATE POLICY "Lectura pública de salas" ON public.salas
  FOR SELECT USING (true);

CREATE POLICY "Solo administradores pueden modificar salas" ON public.salas
  FOR ALL USING (public.user_has_admin_permission('salas'));

-- 2. USERS_PROFILES
CREATE POLICY "Usuarios pueden leer su propio perfil" ON public.users_profiles
  FOR SELECT USING (
    auth.uid() = id
    OR public.get_current_user_role() IN ('admin', 'empleado')
    OR public.user_has_any_admin_permission()
  );

CREATE POLICY "Usuarios pueden actualizar su propio perfil" ON public.users_profiles
  FOR UPDATE USING (auth.uid() = id OR public.user_has_admin_permission('roles'));

CREATE POLICY "Inserción de perfiles" ON public.users_profiles
  FOR INSERT WITH CHECK (auth.uid() = id OR public.get_current_user_role() = 'admin');

-- 3. MOVIES
CREATE POLICY "Lectura pública de películas" ON public.movies
  FOR SELECT USING (true);

CREATE POLICY "Solo administradores pueden modificar películas" ON public.movies
  FOR ALL USING (public.user_has_admin_permission('peliculas'));

-- 4. FUNCTIONS
CREATE POLICY "Lectura pública de funciones" ON public.functions
  FOR SELECT USING (true);

CREATE POLICY "Solo administradores pueden modificar funciones" ON public.functions
  FOR ALL USING (public.user_has_admin_permission('funciones'));

-- 5. SEATS
CREATE POLICY "Lectura pública de butacas" ON public.seats
  FOR SELECT USING (true);

CREATE POLICY "Solo administradores pueden modificar butacas" ON public.seats
  FOR ALL USING (public.user_has_admin_permission('salas'));

-- 6. TICKETS
CREATE POLICY "Lectura de tickets" ON public.tickets
  FOR SELECT USING (
    auth.uid() = user_profile_id
    OR user_profile_id IS NULL
    OR public.get_current_user_role() IN ('admin', 'empleado')
    OR public.user_has_admin_permission('reportes')
    OR public.user_has_admin_permission('funciones')
  );

CREATE POLICY "Inserción de tickets (registrados y anónimos)" ON public.tickets
  FOR INSERT WITH CHECK (
    user_profile_id IS NULL
    OR auth.uid() = user_profile_id
    OR public.get_current_user_role() = 'admin'
  );

CREATE POLICY "Actualización de tickets" ON public.tickets
  FOR UPDATE USING (
    auth.uid() = user_profile_id
    OR public.get_current_user_role() IN ('admin', 'empleado')
    OR public.user_has_admin_permission('funciones')
  );

-- 7. CANDY_PRODUCTS
CREATE POLICY "Lectura pública de candy products" ON public.candy_products
  FOR SELECT USING (true);

CREATE POLICY "Solo administradores pueden modificar candy products" ON public.candy_products
  FOR ALL USING (public.user_has_admin_permission('candy'));

-- 8. REVIEWS
CREATE POLICY "Lectura pública de reviews" ON public.reviews
  FOR SELECT USING (true);

CREATE POLICY "Usuarios autenticados pueden crear reviews" ON public.reviews
  FOR INSERT WITH CHECK (auth.uid() = user_profile_id);

CREATE POLICY "Usuarios pueden editar o borrar su propia review" ON public.reviews
  FOR UPDATE USING (auth.uid() = user_profile_id);

CREATE POLICY "Usuarios o admin pueden borrar review" ON public.reviews
  FOR DELETE USING (auth.uid() = user_profile_id OR public.get_current_user_role() = 'admin');

-- 9. COUPONS
CREATE POLICY "Lectura pública de cupones activos" ON public.coupons
  FOR SELECT USING (activo = true OR public.user_has_admin_permission('cupones'));

CREATE POLICY "Solo administradores pueden modificar cupones" ON public.coupons
  FOR ALL USING (public.user_has_admin_permission('cupones'));

-- 10. AUDIT_LOGS
CREATE POLICY "Solo administradores pueden ver logs" ON public.audit_logs
  FOR SELECT USING (public.user_has_admin_permission('auditoria'));

CREATE POLICY "Administradores con permiso auditoria pueden eliminar logs" ON public.audit_logs
  FOR DELETE USING (public.user_has_admin_permission('auditoria'));

CREATE POLICY "Inserción de auditoría permitida para staff" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- 11. MOVIE_ALERTS
CREATE POLICY "Usuarios gestionan sus alertas de estreno" ON public.movie_alerts
  FOR ALL USING (auth.uid() = user_profile_id);

-- 12. ROLES_PERSONALIZADOS
CREATE POLICY "Usuarios autenticados pueden leer roles personalizados" ON public.roles_personalizados
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "Solo administradores con permiso roles pueden gestionar roles" ON public.roles_personalizados
  FOR ALL USING (public.user_has_admin_permission('roles'))
  WITH CHECK (public.user_has_admin_permission('roles'));

-- 13. PROPUESTAS_PELICULAS
CREATE POLICY "Clientes leen sus propuestas y admins con permiso leen todas" ON public.propuestas_peliculas
  FOR SELECT USING (
    auth.uid() = user_id
    OR public.user_has_admin_permission('propuestas')
  );

CREATE POLICY "Clientes autenticados crean sus propias propuestas" ON public.propuestas_peliculas
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Admins con permiso propuestas pueden actualizar estado" ON public.propuestas_peliculas
  FOR UPDATE USING (public.user_has_admin_permission('propuestas'))
  WITH CHECK (public.user_has_admin_permission('propuestas'));

CREATE POLICY "Admins con permiso propuestas pueden eliminar propuestas" ON public.propuestas_peliculas
  FOR DELETE USING (public.user_has_admin_permission('propuestas'));

-- 14. LISTA_ESPERA
CREATE POLICY "Usuarios leen su lista de espera y admins con permiso funciones leen todas" ON public.lista_espera
  FOR SELECT USING (
    auth.uid() = user_id
    OR public.user_has_admin_permission('funciones')
  );

CREATE POLICY "Usuarios autenticados pueden anotarse en lista de espera" ON public.lista_espera
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Usuarios actualizan su registro de lista de espera o admin funciones" ON public.lista_espera
  FOR UPDATE USING (
    auth.uid() = user_id
    OR public.user_has_admin_permission('funciones')
  );

-- 15. NOTIFICACIONES_USUARIO
CREATE POLICY "Usuarios leen sus propias notificaciones" ON public.notificaciones_usuario
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Usuarios marcan como leidas sus notificaciones" ON public.notificaciones_usuario
  FOR UPDATE USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Insercion de notificaciones para usuarios o sistema" ON public.notificaciones_usuario
  FOR INSERT WITH CHECK (auth.uid() = user_id OR public.user_has_any_admin_permission());

-- 16. CUPONES_USADOS
CREATE POLICY "Usuarios leen sus cupones usados y admins leen todos" ON public.cupones_usados
  FOR SELECT USING (auth.uid() = user_id OR public.user_has_admin_permission('cupones'));

CREATE POLICY "Usuarios registran su propio uso de cupon" ON public.cupones_usados
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.verificar_butacas_ocupadas_funcion(
    p_function_id UUID,
    p_seat_ids UUID[]
)
RETURNS JSONB AS $$
DECLARE
    v_estado_funcion TEXT;
    v_ocupadas UUID[];
BEGIN
    SELECT estado INTO v_estado_funcion
    FROM public.functions
    WHERE id = p_function_id;

    SELECT COALESCE(ARRAY_AGG(DISTINCT seat_id), ARRAY[]::UUID[])
    INTO v_ocupadas
    FROM public.tickets
    WHERE function_id = p_function_id
      AND seat_id = ANY(p_seat_ids)
      AND status IN ('activa', 'validada');

    RETURN jsonb_build_object(
        'funcion_activa', (v_estado_funcion = 'activa'),
        'seat_ids_ocupadas', to_jsonb(v_ocupadas)
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ==============================================================================
-- FUNCIONES RPC: DISPONIBILIDAD, LISTA DE ESPERA (15 MIN) Y CANCELACIÓN ATÓMICA
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.obtener_disponibilidad_funciones(p_function_ids UUID[])
RETURNS TABLE (
    function_id UUID,
    capacidad_total INTEGER,
    ocupadas INTEGER,
    disponibles INTEGER,
    en_lista_espera INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        f.id AS function_id,
        COALESCE(NULLIF((SELECT COUNT(*)::INTEGER FROM public.seats s WHERE s.sala_id = f.sala_id), 0), sa.capacidad_total, 518) AS capacidad_total,
        (SELECT COUNT(*)::INTEGER FROM public.tickets t WHERE t.function_id = f.id AND t.status IN ('bloqueada', 'activa', 'validada')) AS ocupadas,
        GREATEST(
            0,
            COALESCE(NULLIF((SELECT COUNT(*)::INTEGER FROM public.seats s WHERE s.sala_id = f.sala_id), 0), sa.capacidad_total, 518)
            - (SELECT COUNT(*)::INTEGER FROM public.tickets t WHERE t.function_id = f.id AND t.status IN ('bloqueada', 'activa', 'validada'))
        ) AS disponibles,
        (SELECT COUNT(*)::INTEGER FROM public.lista_espera le WHERE le.function_id = f.id AND le.estado IN ('esperando', 'notificado')) AS en_lista_espera
    FROM public.functions f
    LEFT JOIN public.salas sa ON sa.id = f.sala_id
    WHERE f.id = ANY(p_function_ids);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.obtener_mi_lista_espera()
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_res JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RETURN '[]'::jsonb;
    END IF;

    UPDATE public.lista_espera
    SET estado = 'expirado'
    WHERE estado = 'notificado'
      AND expira_en IS NOT NULL
      AND expira_en < now();

    SELECT COALESCE(jsonb_agg(row_to_json(q)), '[]'::jsonb)
    INTO v_res
    FROM (
        SELECT
            le.id,
            le.function_id,
            le.user_id,
            le.estado,
            le.notificado_en,
            le.expira_en,
            le.created_at,
            (
                SELECT COUNT(*)::INTEGER + 1
                FROM public.lista_espera le2
                WHERE le2.function_id = le.function_id
                  AND le2.estado IN ('esperando', 'notificado')
                  AND (
                    (le2.estado = 'notificado' AND le.estado = 'esperando')
                    OR (le2.estado = le.estado AND le2.created_at < le.created_at)
                  )
            ) AS posicion,
            f.fecha_hora_inicio AS funcion_inicio,
            f.formato,
            f.idioma,
            f.movie_id AS pelicula_id,
            m.titulo AS pelicula_titulo,
            sa.nombre AS sala_nombre
        FROM public.lista_espera le
        JOIN public.functions f ON f.id = le.function_id
        LEFT JOIN public.movies m ON m.id = f.movie_id
        LEFT JOIN public.salas sa ON sa.id = f.sala_id
        WHERE le.user_id = v_uid
          AND le.estado IN ('esperando', 'notificado')
          AND f.estado = 'activa'
        ORDER BY
            CASE WHEN le.estado = 'notificado' THEN 0 ELSE 1 END,
            le.created_at ASC
    ) q;

    RETURN v_res;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.procesar_lista_espera(p_function_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_funcion RECORD;
    v_capacidad INTEGER;
    v_ocupadas INTEGER;
    v_disponibles INTEGER;
    v_notificados_vigentes INTEGER;
    v_siguiente RECORD;
    v_expira TIMESTAMPTZ;
    v_movie_titulo TEXT;
BEGIN
    UPDATE public.lista_espera
    SET estado = 'expirado'
    WHERE function_id = p_function_id
      AND estado = 'notificado'
      AND expira_en IS NOT NULL
      AND expira_en < now();

    SELECT f.id, f.movie_id, f.sala_id, f.estado, m.titulo AS movie_titulo
    INTO v_funcion
    FROM public.functions f
    LEFT JOIN public.movies m ON m.id = f.movie_id
    WHERE f.id = p_function_id;

    IF NOT FOUND OR v_funcion.estado <> 'activa' THEN
        RETURN jsonb_build_object('notificado', false, 'motivo', 'funcion_no_activa');
    END IF;

    SELECT COALESCE(NULLIF(COUNT(*)::INTEGER, 0), (SELECT capacidad_total FROM public.salas WHERE id = v_funcion.sala_id), 518)
    INTO v_capacidad
    FROM public.seats
    WHERE sala_id = v_funcion.sala_id;

    SELECT COUNT(*)::INTEGER
    INTO v_ocupadas
    FROM public.tickets
    WHERE function_id = p_function_id
      AND status IN ('bloqueada', 'activa', 'validada');

    v_disponibles := GREATEST(0, v_capacidad - v_ocupadas);

    IF v_disponibles <= 0 THEN
        RETURN jsonb_build_object('notificado', false, 'motivo', 'sin_disponibilidad', 'disponibles', 0);
    END IF;

    SELECT COUNT(*)::INTEGER
    INTO v_notificados_vigentes
    FROM public.lista_espera
    WHERE function_id = p_function_id
      AND estado = 'notificado'
      AND (expira_en IS NULL OR expira_en >= now());

    IF v_notificados_vigentes > 0 THEN
        RETURN jsonb_build_object('notificado', false, 'motivo', 'turno_vigente', 'disponibles', v_disponibles);
    END IF;

    SELECT id, user_id
    INTO v_siguiente
    FROM public.lista_espera
    WHERE function_id = p_function_id
      AND estado = 'esperando'
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('notificado', false, 'motivo', 'cola_vacia', 'disponibles', v_disponibles);
    END IF;

    v_expira := now() + interval '15 minutes';
    v_movie_titulo := COALESCE(v_funcion.movie_titulo, 'la función solicitada');

    UPDATE public.lista_espera
    SET estado = 'notificado',
        notificado_en = now(),
        expira_en = v_expira
    WHERE id = v_siguiente.id;

    INSERT INTO public.notificaciones_usuario (user_id, tipo, titulo, mensaje, metadata)
    VALUES (
        v_siguiente.user_id,
        'lista_espera',
        '¡Se liberó un lugar en la función!',
        'Es tu turno para comprar entradas de "' || v_movie_titulo || '". Tenés 15 minutos antes de que el lugar pase al siguiente en la fila.',
        jsonb_build_object(
            'function_id', p_function_id,
            'movie_id', v_funcion.movie_id,
            'movie_titulo', v_movie_titulo,
            'expira_en', v_expira,
            'lista_espera_id', v_siguiente.id
        )
    );

    RETURN jsonb_build_object(
        'notificado', true,
        'user_id', v_siguiente.user_id,
        'expira_en', v_expira,
        'disponibles', v_disponibles
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.cancelar_funcion_atomica(
    p_function_id UUID,
    p_motivo TEXT DEFAULT 'Falla técnica en sala'
)
RETURNS JSONB AS $$
DECLARE
    v_admin_id UUID := auth.uid();
    v_motivo TEXT := COALESCE(NULLIF(trim(p_motivo), ''), 'Falla técnica en sala');
    v_funcion RECORD;
    v_cliente RECORD;
    v_espera RECORD;
    v_tickets_afectados INTEGER := 0;
    v_credito_total NUMERIC(12, 2) := 0;
    v_usuarios_notificados INTEGER := 0;
    v_espera_cancelados INTEGER := 0;
    v_movie_titulo TEXT;
BEGIN
    IF v_admin_id IS NULL OR NOT public.user_has_admin_permission('funciones') THEN
        RAISE EXCEPTION 'Permiso denegado: se requiere el permiso "funciones" para cancelar funciones.';
    END IF;

    SELECT f.id, f.movie_id, f.sala_id, f.estado, f.fecha_hora_inicio, m.titulo AS movie_titulo
    INTO v_funcion
    FROM public.functions f
    LEFT JOIN public.movies m ON m.id = f.movie_id
    WHERE f.id = p_function_id
    FOR UPDATE OF f;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La función indicada no existe.';
    END IF;

    IF v_funcion.estado <> 'activa' THEN
        RAISE EXCEPTION 'La función ya se encuentra cancelada.';
    END IF;

    v_movie_titulo := COALESCE(v_funcion.movie_titulo, 'Película en cartelera');

    UPDATE public.functions
    SET estado = 'cancelada',
        motivo_cancelacion = v_motivo
    WHERE id = p_function_id;

    SELECT COUNT(*)::INTEGER
    INTO v_tickets_afectados
    FROM public.tickets
    WHERE function_id = p_function_id
      AND status IN ('activa', 'bloqueada', 'validada');

    FOR v_cliente IN
        WITH por_orden AS (
            SELECT
                t.user_profile_id,
                t.qr_token,
                SUM(COALESCE(t.precio_pagado, 0)) AS total_butacas,
                COALESCE(
                    (
                        SELECT SUM(COALESCE((elem->>'subtotal')::NUMERIC, 0))
                        FROM jsonb_array_elements(
                            CASE
                                WHEN jsonb_typeof((ARRAY_AGG(t.candy_items))[1]) = 'array'
                                THEN (ARRAY_AGG(t.candy_items))[1]
                                ELSE '[]'::jsonb
                            END
                        ) AS elem
                    ),
                    0
                ) AS total_candy
            FROM public.tickets t
            WHERE t.function_id = p_function_id
              AND t.status IN ('activa', 'bloqueada', 'validada')
              AND t.user_profile_id IS NOT NULL
            GROUP BY t.user_profile_id, t.qr_token
        )
        SELECT
            user_profile_id,
            SUM(total_butacas + total_candy)::NUMERIC(12, 2) AS monto_total
        FROM por_orden
        GROUP BY user_profile_id
    LOOP
        UPDATE public.users_profiles
        SET saldo_credito = COALESCE(saldo_credito, 0) + v_cliente.monto_total,
            updated_at = now()
        WHERE id = v_cliente.user_profile_id;

        INSERT INTO public.notificaciones_usuario (user_id, tipo, titulo, mensaje, metadata)
        VALUES (
            v_cliente.user_profile_id,
            'funcion_cancelada',
            'Función cancelada: crédito acreditado',
            'La proyección de "' || v_movie_titulo || '" fue cancelada (' || v_motivo || '). Acreditamos $' || ROUND(v_cliente.monto_total, 0)::TEXT || ' en tu saldo a favor para que puedas reubicarte en otra función.',
            jsonb_build_object(
                'function_id', p_function_id,
                'movie_id', v_funcion.movie_id,
                'movie_titulo', v_movie_titulo,
                'monto_acreditado', v_cliente.monto_total,
                'motivo', v_motivo
            )
        );

        v_credito_total := v_credito_total + v_cliente.monto_total;
        v_usuarios_notificados := v_usuarios_notificados + 1;
    END LOOP;

    UPDATE public.tickets
    SET status = 'cancelada',
        bloqueado_hasta = NULL
    WHERE function_id = p_function_id
      AND status IN ('activa', 'bloqueada', 'validada');

    FOR v_espera IN
        SELECT id, user_id
        FROM public.lista_espera
        WHERE function_id = p_function_id
          AND estado IN ('esperando', 'notificado')
        FOR UPDATE
    LOOP
        UPDATE public.lista_espera
        SET estado = 'cancelado'
        WHERE id = v_espera.id;

        INSERT INTO public.notificaciones_usuario (user_id, tipo, titulo, mensaje, metadata)
        VALUES (
            v_espera.user_id,
            'funcion_cancelada',
            'Función cancelada (Lista de espera)',
            'La proyección de "' || v_movie_titulo || '" donde estabas en lista de espera fue cancelada (' || v_motivo || '). Puedes elegir otro horario disponible.',
            jsonb_build_object(
                'function_id', p_function_id,
                'movie_id', v_funcion.movie_id,
                'movie_titulo', v_movie_titulo,
                'monto_acreditado', 0,
                'motivo', v_motivo
            )
        );

        v_espera_cancelados := v_espera_cancelados + 1;
    END LOOP;

    INSERT INTO public.audit_logs (admin_id, accion, detalles, fecha_hora)
    VALUES (
        v_admin_id,
        'Canceló función (atómica)',
        jsonb_build_object(
            'function_id', p_function_id,
            'pelicula', v_movie_titulo,
            'motivo', v_motivo,
            'tickets_afectados', v_tickets_afectados,
            'credito_total_acreditado', v_credito_total,
            'usuarios_notificados', v_usuarios_notificados,
            'espera_cancelados', v_espera_cancelados
        ),
        now()
    );

    RETURN jsonb_build_object(
        'exito', true,
        'tickets_afectados', v_tickets_afectados,
        'credito_total_acreditado', v_credito_total,
        'usuarios_notificados', v_usuarios_notificados,
        'espera_cancelados', v_espera_cancelados
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.validar_ticket_qr(p_qr_token TEXT)
RETURNS JSONB AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_rol TEXT;
    v_token TEXT := UPPER(TRIM(REGEXP_REPLACE(COALESCE(p_qr_token, ''), '^TOKEN:\s*', '', 'i')));
    v_total INTEGER := 0;
    v_actualizadas INTEGER := 0;
    v_status TEXT;
    v_function_id UUID;
    v_candy JSONB := '[]'::jsonb;
    v_pelicula TEXT := 'Película';
    v_sala TEXT := 'Sala Principal';
    v_fecha_inicio TIMESTAMPTZ;
    v_fecha_fin TIMESTAMPTZ;
BEGIN
    IF v_token = '' THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'invalido',
            'mensaje', 'Ingresá o escaneá un código QR válido.'
        );
    END IF;

    v_rol := public.get_current_user_role();
    IF v_uid IS NULL OR v_rol NOT IN ('empleado', 'admin') THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'sin_permiso',
            'mensaje', 'No tenés permisos de portería para validar entradas.'
        );
    END IF;

    PERFORM 1
    FROM public.tickets t
    WHERE UPPER(TRIM(t.qr_token)) = v_token
    FOR UPDATE;

    SELECT
        COUNT(*)::INTEGER,
        (ARRAY_AGG(t.status ORDER BY t.created_at ASC))[1],
        (ARRAY_AGG(t.function_id ORDER BY t.created_at ASC))[1],
        COALESCE((ARRAY_AGG(t.candy_items ORDER BY t.created_at ASC))[1], '[]'::jsonb)
    INTO v_total, v_status, v_function_id, v_candy
    FROM public.tickets t
    WHERE UPPER(TRIM(t.qr_token)) = v_token;

    IF v_total = 0 THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'no_encontrado',
            'mensaje', 'Código inexistente. Verificá el ticket.'
        );
    END IF;

    IF v_status = 'validada' THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'ya_utilizada',
            'mensaje', 'Esta entrada ya fue utilizada.'
        );
    END IF;

    IF v_status = 'cancelada' THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'cancelada',
            'mensaje', 'Esta entrada fue cancelada.'
        );
    END IF;

    SELECT
        COALESCE(m.titulo, 'Película'),
        COALESCE(sa.nombre, 'Sala Principal'),
        f.fecha_hora_inicio,
        f.fecha_hora_fin
    INTO v_pelicula, v_sala, v_fecha_inicio, v_fecha_fin
    FROM public.functions f
    LEFT JOIN public.movies m ON m.id = f.movie_id
    LEFT JOIN public.salas sa ON sa.id = f.sala_id
    WHERE f.id = v_function_id;

    IF v_fecha_fin IS NOT NULL AND now() > v_fecha_fin THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'finalizada',
            'mensaje', 'La función de esta entrada ya finalizó.'
        );
    END IF;

    UPDATE public.tickets
    SET status = 'validada'
    WHERE UPPER(TRIM(qr_token)) = v_token
      AND status = 'activa';

    GET DIAGNOSTICS v_actualizadas = ROW_COUNT;

    IF v_actualizadas = 0 THEN
        RETURN jsonb_build_object(
            'exito', false,
            'codigo', 'ya_utilizada',
            'mensaje', 'Esta entrada ya fue utilizada.'
        );
    END IF;

    RETURN jsonb_build_object(
        'exito', true,
        'codigo', 'ok',
        'mensaje', 'Entrada validada correctamente.',
        'detalles', jsonb_build_object(
            'pelicula', v_pelicula,
            'sala', v_sala,
            'fecha', v_fecha_inicio,
            'butacasCount', v_total,
            'candyItems', v_candy
        )
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ==============================================================================
-- REALTIME (Para concurrencia de butacas en tiempo real)
-- ==============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.tickets;
ALTER PUBLICATION supabase_realtime ADD TABLE public.functions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notificaciones_usuario;

-- ==============================================================================
-- GENERADOR AUTOMÁTICO DE LA MATRIZ DE BUTACAS SEGÚN REGLAS ESTRICTAS
-- Filas A a T. 
-- Filas Estándar (A-I, L-Q): Bloques de 4, 20 y 4.
-- Fila Discapacidad (reemplaza J y K): Bloques de 2, 10 y 2.
-- Filas VIP (R, S, T): Bloques de 4, 20 y 4.
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.generar_matriz_butacas(p_sala_id UUID)
RETURNS VOID AS $$
DECLARE
    v_filas_estandar TEXT[] := ARRAY['A','B','C','D','E','F','G','H','I','L','M','N','O','P','Q'];
    v_filas_vip TEXT[] := ARRAY['R','S','T'];
    v_fila TEXT;
    v_col INT;
BEGIN
    -- 1. Insertar filas Estándar (A-I, L-Q)
    FOREACH v_fila IN ARRAY v_filas_estandar LOOP
        -- Bloque 1 (Izq: 4 butacas, cols 1..4)
        FOR v_col IN 1..4 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 1, 'Estandar') ON CONFLICT DO NOTHING;
        END LOOP;
        -- Bloque 2 (Centro: 20 butacas, cols 5..24)
        FOR v_col IN 5..24 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 2, 'Estandar') ON CONFLICT DO NOTHING;
        END LOOP;
        -- Bloque 3 (Der: 4 butacas, cols 25..28)
        FOR v_col IN 25..28 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 3, 'Estandar') ON CONFLICT DO NOTHING;
        END LOOP;
    END LOOP;

    -- 2. Fila Única de Discapacidad (reemplaza J y K)
    -- Bloque 1 (2 butacas, cols 1..2)
    FOR v_col IN 1..2 LOOP
        INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
        VALUES (p_sala_id, 'DISC', v_col, 1, 'Discapacidad') ON CONFLICT DO NOTHING;
    END LOOP;
    -- Bloque 2 (10 butacas, cols 3..12)
    FOR v_col IN 3..12 LOOP
        INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
        VALUES (p_sala_id, 'DISC', v_col, 2, 'Discapacidad') ON CONFLICT DO NOTHING;
    END LOOP;
    -- Bloque 3 (2 butacas, cols 13..14)
    FOR v_col IN 13..14 LOOP
        INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
        VALUES (p_sala_id, 'DISC', v_col, 3, 'Discapacidad') ON CONFLICT DO NOTHING;
    END LOOP;

    -- 3. Filas VIP (R, S, T)
    FOREACH v_fila IN ARRAY v_filas_vip LOOP
        -- Bloque 1 (4 butacas, cols 1..4)
        FOR v_col IN 1..4 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 1, 'VIP') ON CONFLICT DO NOTHING;
        END LOOP;
        -- Bloque 2 (20 butacas, cols 5..24)
        FOR v_col IN 5..24 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 2, 'VIP') ON CONFLICT DO NOTHING;
        END LOOP;
        -- Bloque 3 (4 butacas, cols 25..28)
        FOR v_col IN 25..28 LOOP
            INSERT INTO public.seats (sala_id, fila, columna, bloque, tipo)
            VALUES (p_sala_id, v_fila, v_col, 3, 'VIP') ON CONFLICT DO NOTHING;
        END LOOP;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.handle_new_sala_seats()
RETURNS TRIGGER AS $$
BEGIN
    PERFORM public.generar_matriz_butacas(NEW.id);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_sala_created_generar_butacas ON public.salas;
CREATE TRIGGER on_sala_created_generar_butacas
    AFTER INSERT ON public.salas
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_sala_seats();

-- ------------------------------------------------------------------------------
-- SALA INICIAL Y GENERACIÓN DE SUS BUTACAS
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_sala_id UUID;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.salas WHERE nombre = 'Sala 1 - Principal') THEN
        INSERT INTO public.salas (nombre, capacidad_total)
        VALUES ('Sala 1 - Principal', 518)
        RETURNING id INTO v_sala_id;

        PERFORM public.generar_matriz_butacas(v_sala_id);
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- CUENTAS DEMO / TESTING SINCRONIZADAS CON ACCESO RÁPIDO EN LOGIN
-- Admin:    admin@indiego.com    / Admin1234!
-- Empleado: empleado@indiego.com / Empleado1234!
-- Cliente:  cliente@indiego.com  / Cliente1234!
-- ------------------------------------------------------------------------------
DO $$
DECLARE
    v_admin_id UUID := '11111111-1111-4111-8111-111111111101';
    v_empleado_id UUID := '11111111-1111-4111-8111-111111111102';
    v_cliente_id UUID := '11111111-1111-4111-8111-111111111103';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'admin@indiego.com') THEN
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, email_change, email_change_token_new, recovery_token
        ) VALUES (
            v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'admin@indiego.com', crypt('Admin1234!', gen_salt('bf')), NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"nombre":"Administrador","apellido":"IndieGo","rol":"admin","fecha_nacimiento":"1985-05-15","sangre":"O+","ojos":"Marrones","vacaciones_dias":21}'::jsonb,
            NOW(), NOW(), '', '', '', ''
        );
        INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
        VALUES (gen_random_uuid(), v_admin_id, jsonb_build_object('sub', v_admin_id::text, 'email', 'admin@indiego.com'), 'email', v_admin_id::text, NOW(), NOW(), NOW())
        ON CONFLICT DO NOTHING;
    ELSE
        SELECT id INTO v_admin_id FROM auth.users WHERE email = 'admin@indiego.com' LIMIT 1;
    END IF;

    INSERT INTO public.users_profiles (id, rol, nombre, apellido, fecha_nacimiento, sangre, ojos, vacaciones_dias, puntos_fidelidad, saldo_credito, legajo)
    VALUES (v_admin_id, 'admin', 'Administrador', 'IndieGo', '1985-05-15', 'O+', 'Marrones', 21, 1000, 0, 'ADM-001')
    ON CONFLICT (id) DO UPDATE SET rol = 'admin', legajo = 'ADM-001', updated_at = NOW();

    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'empleado@indiego.com') THEN
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, email_change, email_change_token_new, recovery_token
        ) VALUES (
            v_empleado_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'empleado@indiego.com', crypt('Empleado1234!', gen_salt('bf')), NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"nombre":"Lucas","apellido":"Portero","rol":"empleado","fecha_nacimiento":"1992-08-20","sangre":"A+","ojos":"Verdes","vacaciones_dias":14}'::jsonb,
            NOW(), NOW(), '', '', '', ''
        );
        INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
        VALUES (gen_random_uuid(), v_empleado_id, jsonb_build_object('sub', v_empleado_id::text, 'email', 'empleado@indiego.com'), 'email', v_empleado_id::text, NOW(), NOW(), NOW())
        ON CONFLICT DO NOTHING;
    ELSE
        SELECT id INTO v_empleado_id FROM auth.users WHERE email = 'empleado@indiego.com' LIMIT 1;
    END IF;

    INSERT INTO public.users_profiles (id, rol, nombre, apellido, fecha_nacimiento, sangre, ojos, vacaciones_dias, puntos_fidelidad, saldo_credito, legajo)
    VALUES (v_empleado_id, 'empleado', 'Lucas', 'Portero', '1992-08-20', 'A+', 'Verdes', 14, 250, 0, 'EMP-001')
    ON CONFLICT (id) DO UPDATE SET rol = 'empleado', legajo = 'EMP-001', updated_at = NOW();

    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = 'cliente@indiego.com') THEN
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, email_change, email_change_token_new, recovery_token
        ) VALUES (
            v_cliente_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
            'cliente@indiego.com', crypt('Cliente1234!', gen_salt('bf')), NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"nombre":"Sofía","apellido":"Cinéfila","rol":"cliente","fecha_nacimiento":"1995-03-10","sangre":"B+","ojos":"Azules","vacaciones_dias":14}'::jsonb,
            NOW(), NOW(), '', '', '', ''
        );
        INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
        VALUES (gen_random_uuid(), v_cliente_id, jsonb_build_object('sub', v_cliente_id::text, 'email', 'cliente@indiego.com'), 'email', v_cliente_id::text, NOW(), NOW(), NOW())
        ON CONFLICT DO NOTHING;
    ELSE
        SELECT id INTO v_cliente_id FROM auth.users WHERE email = 'cliente@indiego.com' LIMIT 1;
    END IF;

    INSERT INTO public.users_profiles (id, rol, nombre, apellido, fecha_nacimiento, sangre, ojos, vacaciones_dias, puntos_fidelidad, saldo_credito)
    VALUES (v_cliente_id, 'cliente', 'Sofía', 'Cinéfila', '1995-03-10', 'B+', 'Azules', 14, 650, 2500.00)
    ON CONFLICT (id) DO UPDATE SET rol = 'cliente', updated_at = NOW();
END $$;

-- ------------------------------------------------------------------------------
-- ROL PERSONALIZADO DE EJEMPLO (SEED)
-- ------------------------------------------------------------------------------
INSERT INTO public.roles_personalizados (nombre, descripcion, permisos)
VALUES (
    'Solo Reportes',
    'Acceso exclusivo a métricas de facturación, gráficos y exportación de reportes.',
    ARRAY['reportes']
)
ON CONFLICT (nombre) DO NOTHING;

INSERT INTO public.coupons (codigo, porcentaje, edad_minima, is_first_purchase, limite_usos, activo)
VALUES ('BIENVENIDA20', 20, 0, true, 1, true)
ON CONFLICT (codigo) DO UPDATE SET
    is_first_purchase = true,
    limite_usos = 1;

