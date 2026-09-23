async function handleRetirar() {
    if (!window.confirm(`¿Seguro que deseas retirar al ejemplar ${horse.number} · ${horse.name}? Se anularán sus jugadas y se reembolsará el dinero a los jugadores.`)) {
      return;
    }

    try {
      // 1. Buscar todos los tickets activos de este caballo que no estén cancelados
      const { data: ticketsAfectados, error: ticketsErr } = await supabase
        .from("tickets")
        .select("id, player_id, amount, status")
        .eq("horse_id", horse.id)
        .neq("status", "cancelled");

      if (ticketsErr) throw ticketsErr;

      // 2. Procesar el reembolso para cada jugador afectado
      if (ticketsAfectados && ticketsAfectados.length > 0) {
        for (const t of ticketsAfectados) {
          if (!t.player_id) continue;

          // Obtener el balance actual del jugador
          const { data: profileData, error: profileErr } = await supabase
            .from("profiles")
            .select("balance")
            .eq("id", t.player_id)
            .single();

          if (profileErr) continue;

          const balanceActual = Number(profileData?.balance) || 0;
          const montoReintegro = Number(t.amount) || 0;
          const nuevoBalance = balanceActual + montoReintegro;

          // Actualizar el balance del jugador con el reintegro
          const { error: updateProfileErr } = await supabase
            .from("profiles")
            .update({ balance: nuevoBalance })
            .eq("id", t.player_id);

          if (updateProfileErr) throw updateProfileErr;
        }

        // 3. Marcar los tickets de este caballo como cancelados
        const { error: cancelTicketsErr } = await supabase
          .from("tickets")
          .update({ status: "cancelled", payout: 0 })
          .eq("horse_id", horse.id)
          .neq("status", "cancelled");

        if (cancelTicketsErr) throw cancelTicketsErr;
      }

      // 4. Marcar el caballo como retirado en la base de datos
      const { error: updateError } = await supabase
        .from("horses")
        .update({ retired: true })
        .eq("id", horse.id);

      if (updateError) throw updateError;

      toast.success("Caballo retirado, jugadas anuladas y reintegro abonado a los jugadores correctamente.");
      onSaved();
    } catch (err: any) {
      toast.error("Error al procesar el reintegro: " + err.message);
    }
  }
