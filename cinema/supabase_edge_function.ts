import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS"
};

interface PayloadWebhook {
  movieId?: string;
  tipo?: "nueva_funcion" | "estreno_hoy" | "manual";
}

interface WebPushPayload {
  title: string;
  body: string;
  icon: string;
  badge: string;
  tag: string;
  data: {
    url: string;
    movieId: string;
  };
}

serve(async (req: Request) => {
  
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Faltan variables de entorno SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY");
    }

    
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    
    let body: PayloadWebhook = {};
    if (req.method === "POST") {
      try {
        body = await req.json();
      } catch {
        body = {};
      }
    }

    const { movieId, tipo = "manual" } = body;
    const ahoraIso = new Date().toISOString();

    console.log(`[INDIEGO-PUSH] Iniciando escaneo de alertas. Tipo: ${tipo}. MovieId: ${movieId || "TODAS"}`);

    // 1. Consultar alertas pendientes (notificado = false)
    let consultaAlertas = supabase
      .from("movie_alerts")
      .select(`
        id,
        user_id,
        movie_id,
        notificado,
        created_at,
        movie:movies (
          id,
          titulo,
          poster_url,
          estreno_fecha
        ),
        perfil:users_profiles (
          id,
          nombre,
          apellido
        )
      `)
      .eq("notificado", false);

    if (movieId) {
      consultaAlertas = consultaAlertas.eq("movie_id", movieId);
    }

    const { data: alertas, error: errorAlertas } = await consultaAlertas;

    if (errorAlertas) {
      throw new Error(`Error consultando movie_alerts: ${errorAlertas.message}`);
    }

    if (!alertas || alertas.length === 0) {
      return new Response(
        JSON.stringify({
          exito: true,
          mensaje: "No hay alertas pendientes de notificación para procesar.",
          alertasEnviadas: 0
        }),
        {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200
        }
      );
    }

    const resultados: Array<{
      alertaId: string;
      usuarioId: string;
      usuarioNombre: string;
      pelicula: string;
      pushStatus: string;
    }> = [];

    // 2. Procesar cada alerta y verificar si la película ya tiene funciones o fecha disponible
    for (const alerta of alertas) {
      const pelicula = alerta.movie as { id: string; titulo: string; poster_url?: string; estreno_fecha?: string } | null;
      const perfil = alerta.perfil as { id: string; nombre?: string; apellido?: string } | null;

      if (!pelicula) {
        continue;
      }

      const unMesDespuesIso = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { data: funcionesFuturas } = await supabase
        .from("functions")
        .select("id, fecha_hora_inicio")
        .eq("movie_id", pelicula.id)
        .neq("estado", "cancelada")
        .gte("fecha_hora_inicio", ahoraIso)
        .lte("fecha_hora_inicio", unMesDespuesIso)
        .limit(1);

      const tieneFuncionesEnVentana = Boolean(funcionesFuturas && funcionesFuturas.length > 0);
      const diasHastaEstreno = pelicula.estreno_fecha
        ? Math.round((new Date(`${pelicula.estreno_fecha.slice(0, 10)}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0)) / (1000 * 60 * 60 * 24))
        : 9999;
      const enPreventaOEstreno = diasHastaEstreno <= 30;

      if (enPreventaOEstreno || tieneFuncionesEnVentana || tipo === "manual") {
        const nombreCliente = perfil?.nombre || "Cinéfilo";

        // Estructura oficial del Payload WebPush (W3C Push API Standard)
        const pushPayload: WebPushPayload = {
          title: " ESTRENO DISPONIBLE EN INDIEGO",
          body: `¡Hola ${nombreCliente}! "${pelicula.titulo}" ya tiene funciones habilitadas. Reservá tus butacas antes de que se agoten.`,
          icon: pelicula.poster_url || "/icons/icon-192x192.png",
          badge: "/favicon.ico",
          tag: `estreno-${pelicula.id}`,
          data: {
            url: `/pelicula/${pelicula.id}`,
            movieId: pelicula.id
          }
        };

        // Simulación de envío Push (o invocación a WebPush endpoint si el cliente guardó suscripción)
        console.log(`[SIMULACIÓN PUSH DISPARADA] Destinatario: ${nombreCliente} (${alerta.user_id})`);
        console.log(`Payload:`, JSON.stringify(pushPayload, null, 2));

        // Marcar la alerta como notificada en la base de datos
        const { error: errorUpdate } = await supabase
          .from("movie_alerts")
          .update({
            notificado: true
          })
          .eq("id", alerta.id);

        if (!errorUpdate) {
          // Registrar en audit_logs para trazabilidad del sistema
          await supabase.from("audit_logs").insert({
            admin_id: null,
            accion: "Notificación Push Estreno Enviada",
            detalles: {
              alerta_id: alerta.id,
              user_id: alerta.user_id,
              movie_id: pelicula.id,
              pelicula_titulo: pelicula.titulo,
              simulada: true
            },
            fecha_hora: ahoraIso
          });

          resultados.push({
            alertaId: alerta.id,
            usuarioId: alerta.user_id,
            usuarioNombre: nombreCliente,
            pelicula: pelicula.titulo,
            pushStatus: "Despachada con éxito (Simulación WebPush OK)"
          });
        }
      }
    }

    return new Response(
      JSON.stringify({
        exito: true,
        mensaje: `Proceso completado. Se despacharon ${resultados.length} notificaciones push.`,
        fechaEjecucion: ahoraIso,
        notificaciones: resultados
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200
      }
    );
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error("[ERROR EDGE FUNCTION]", errorMsg);

    return new Response(
      JSON.stringify({
        exito: false,
        error: errorMsg
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500
      }
    );
  }
});
