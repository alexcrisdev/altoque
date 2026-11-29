import { createRoot } from "react-dom/client";
import { TableroKds } from "../../src/features/cocina/tablero-kds";
import { obtenerKds } from "./acciones";

const inicial = await obtenerKds();
createRoot(document.getElementById("root")!).render(
  <main data-kds className="min-h-dvh bg-kds-fondo text-kds-texto">
    <div className="mx-auto w-full max-w-screen-2xl px-4 py-6 sm:px-6">
      <TableroKds inicial={inicial} tv={new URLSearchParams(location.search).get("modo") === "tv"} />
    </div>
  </main>,
);
