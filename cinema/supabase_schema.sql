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
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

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
    activo BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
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

-- ==============================================================================
-- REALTIME (Para concurrencia de butacas en tiempo real)
-- ==============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.tickets;
ALTER PUBLICATION supabase_realtime ADD TABLE public.functions;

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
$$ LANGUAGE plpgsql;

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

