import React, { useState } from "react";
import { Eye, X } from "lucide-react";

// Tipo para representar el movimiento seleccionado
interface MovimientoDetalle {
  id: string | number;
  tipo: "deposito" | "retiro";
  monto: number;
  banco: string;
  telefono: string;
  referencia: string;
  horaEnvio: string;
  horaAprobado: string;
  jugador?: string;
  estado?: string;
}

export function MovimientosTabla({ movimientos }: { movimientos: MovimientoDetalle[] }) {
  const [movimientoSeleccionado, setMovimientoSeleccionado] = useState<MovimientoDetalle | null>(null);

  return (
    <div className="w-full">
      {/* Tabla de Depósitos y Retiros */}
      <div className="overflow-x-auto rounded-xl border border-[#00ff66]/20 bg-[#0a0f0d]">
        <table className="w-full text-left text-xs text-[#00ff66]">
          <thead className="bg-[#00ff66]/10 uppercase text-[#00ff66] font-bold border-b border-[#00ff66]/20">
            <tr>
              <th className="p-3">Tipo</th>
              <th className="p-3">Jugador</th>
              <th className="p-3">Monto</th>
              <th className="p-3">Banco</th>
              <th className="p-3">Referencia</th>
              <th className="p-3 text-center">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#00ff66]/10">
            {movimientos.map((mov) => (
              <tr key={mov.id} className="hover:bg-[#00ff66]/5 transition-colors">
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 rounded-md font-bold uppercase text-[10px] ${
                      mov.tipo === "deposito"
                        ? "bg-emerald-950 text-emerald-400 border border-emerald-500/30"
                        : "bg-rose-950 text-rose-400 border border-rose-500/30"
                    }`}
                  >
                    {mov.tipo}
                  </span>
                </td>
                <td className="p-3 text-white font-medium">{mov.jugador || "N/A"}</td>
                <td className="p-3 font-bold text-white">${mov.monto.toFixed(2)}</td>
                <td className="p-3">{mov.banco}</td>
                <td className="p-3 text-neutral-300 font-mono">{mov.referencia}</td>
                <td className="p-3 text-center">
                  {/* Botón de Ojo para abrir Modal */}
                  <button
                    onClick={() => setMovimientoSeleccionado(mov)}
                    className="p-1.5 rounded-lg border border-[#00ff66]/40 bg-[#00ff66]/10 hover:bg-[#00ff66]/20 text-[#00ff66] transition-all shadow-[0_0_10px_rgba(0,255,102,0.15)] active:scale-95"
                    title="Ver detalle del movimiento"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MODAL DETALLE DE MOVIMIENTO */}
      {movimientoSeleccionado && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-[#00ff66]/40 bg-[#060a08] p-5 sm:p-6 shadow-[0_0_30px_rgba(0,255,102,0.2)] font-mono text-[#00ff66] space-y-4 relative">
            
            {/* Cabecera del Modal */}
            <div className="flex items-center justify-between border-b border-[#00ff66]/20 pb-3">
              <div className="flex items-center space-gap-2 space-x-2">
                <Eye className="w-5 h-5 text-[#00ff66]" />
                <h3 className="text-base font-bold tracking-wide uppercase text-white">
                  Detalle de {movimientoSeleccionado.tipo}
                </h3>
              </div>
              <button
                onClick={() => setMovimientoSeleccionado(null)}
                className="rounded-lg p-1 text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Cuerpo con Información Detallada */}
            <div className="space-y-3 text-xs bg-[#0a0f0d] p-4 rounded-xl border border-[#00ff66]/15">
              
              <div className="flex justify-between border-b border-[#00ff66]/10 pb-2">
                <span className="text-neutral-400">Banco:</span>
                <span className="font-bold text-white">{movimientoSeleccionado.banco || "N/A"}</span>
              </div>

              <div className="flex justify-between border-b border-[#00ff66]/10 pb-2">
                <span className="text-neutral-400">Teléfono:</span>
                <span className="font-bold text-white font-mono">{movimientoSeleccionado.telefono || "N/A"}</span>
              </div>

              <div className="flex justify-between border-b border-[#00ff66]/10 pb-2">
                <span className="text-neutral-400">Referencia:</span>
                <span className="font-bold text-[#00ff66] font-mono">{movimientoSeleccionado.referencia || "N/A"}</span>
              </div>

              <div className="flex justify-between border-b border-[#00ff66]/10 pb-2">
                <span className="text-neutral-400">Hora de Envío:</span>
                <span className="font-semibold text-neutral-200">{movimientoSeleccionado.horaEnvio || "N/A"}</span>
              </div>

              <div className="flex justify-between">
                <span className="text-neutral-400">Hora de Aprobado:</span>
                <span className="font-semibold text-emerald-400">{movimientoSeleccionado.horaAprobado || "N/A"}</span>
              </div>

            </div>

            {/* Botón Cerrar */}
            <div className="pt-2">
              <button
                onClick={() => setMovimientoSeleccionado(null)}
                className="w-full py-2.5 rounded-xl border border-[#00ff66]/50 bg-[#00ff66]/10 hover:bg-[#00ff66]/20 font-bold uppercase tracking-wider text-[#00ff66] transition-all shadow-[0_0_15px_rgba(0,255,102,0.15)] active:scale-[0.98]"
              >
                Cerrar
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
