import { useEffect, useState, useMemo, useCallback } from "react";
import { api } from "../../lib/api";
import {
  Card,
  CardContent,
  Chip,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { MaterialReactTable } from "material-react-table";
import { MRT_Localization_ES } from "material-react-table/locales/es";
import HistoryIcon from "@mui/icons-material/History";
import EventIcon from "@mui/icons-material/Event";
import GppMaybeIcon from "@mui/icons-material/GppMaybe";

// Alertas de seguridad que registra la API (módulo de auditoría del enunciado del ET).
// Se reconocen por el prefijo de la acción: "LOGIN_FALLIDO: ...", etc.
const ALERTAS_SEGURIDAD = {
  LOGIN_FALLIDO: "Inicio de sesión fallido",
  BLOQUEO_LOGIN: "Inicio de sesión bloqueado",
  ACCESO_DENEGADO: "Acceso denegado",
  SESION_REVOCADA: "Sesión revocada",
  REUTILIZACION_REFRESH: "Reutilización de sesión",
};

function tipoDeAlerta(accion = "") {
  const prefijo = String(accion).split(":")[0].trim();
  return ALERTAS_SEGURIDAD[prefijo] ? prefijo : null;
}

// Rojo oscuro sobre rosado claro: contraste 7,9:1 (WCAG AA pide 4,5:1). El chip
// lleva ícono y texto, así que no depende solo del color.
const ESTILO_ALERTA = {
  backgroundColor: "#FDE8E8",
  color: "#8A1C1C",
  border: "1px solid #8A1C1C",
  fontWeight: 600,
  "& .MuiChip-icon": { color: "#8A1C1C" },
};

// Botones del filtro con contraste AA explícito (los colores por defecto de MUI
// sobre el fondo de la página quedaban en 4,4:1): 10:1 sin elegir y 7,4:1 elegido
const ESTILO_FILTRO = {
  backgroundColor: "#FFFFFF",
  "& .MuiToggleButton-root": { color: "#424242", textTransform: "none" },
  "& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover": {
    color: "#0E4A4B",
    backgroundColor: "#CBE3E4",
    fontWeight: 600,
  },
};

function ChipAlerta({ tipo }) {
  return (
    <Chip
      size="small"
      icon={<GppMaybeIcon />}
      label={`Alerta de seguridad: ${ALERTAS_SEGURIDAD[tipo]}`}
      sx={ESTILO_ALERTA}
      data-testid="chip-alerta-seguridad"
    />
  );
}

export default function AuditoriaList() {
  const [items, setItems] = useState([]);
  const [filtro, setFiltro] = useState("todos");

  const cantidadAlertas = useMemo(
    () => items.filter((item) => tipoDeAlerta(item.accion)).length,
    [items]
  );
  const visibles = useMemo(
    () => (filtro === "alertas" ? items.filter((item) => tipoDeAlerta(item.accion)) : items),
    [items, filtro]
  );

  const load = useCallback(async () => {
    const { data } = await api.get("/auditoria");
    setItems(data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const formatDate = (dateString) => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    return date.toLocaleDateString("es-ES", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // Definir las columnas de la tabla
  const columns = useMemo(
    () => [
      {
        accessorKey: "id",
        header: "ID",
        size: 80,
        Cell: ({ row }) => `#${row.original.id}`,
      },
      {
        accessorKey: "accion",
        header: "Acción",
        size: 400,
        Cell: ({ row }) => {
          const tipo = tipoDeAlerta(row.original.accion);
          if (!tipo) return row.original.accion;
          return (
            <Stack spacing={0.5} alignItems="flex-start">
              <ChipAlerta tipo={tipo} />
              <Typography variant="body2">{row.original.accion}</Typography>
            </Stack>
          );
        },
      },
      {
        accessorKey: "usuario_id",
        header: "Usuario",
        size: 200,
      },
      {
        accessorKey: "fecha_hora",
        header: "Fecha y Hora",
        size: 250,
        Cell: ({ row }) => (
          <Stack direction="row" spacing={1} alignItems="center">
            <EventIcon fontSize="small" color="action" />
            <Typography variant="body2" color="text.secondary">
              {formatDate(row.original.fecha_hora || row.original.fecha)}
            </Typography>
          </Stack>
        ),
      },
    ],
    []
  );

  return (
    <Stack spacing={3}>
      <div className="flex flex-row gap-4">
        <HistoryIcon className="text-primary" sx={{ fontSize: 40 }} />
        <div className="flex flex-col pt-1">
          <Typography variant="h5" color="primary">
            Auditoría
          </Typography>
          <Typography variant="body" className="!pt-1 !mt-0 text-gray-800">
            Historial completo de todas las acciones realizadas en el sistema.
            Rastrea cambios, creaciones y eliminaciones, y destaca las alertas de
            seguridad (inicios de sesión fallidos, bloqueos, accesos denegados y
            sesiones revocadas).
          </Typography>
        </div>
      </div>

      {/* Filtro: todos los registros o solo las alertas de seguridad */}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ sm: "center" }}>
        <ToggleButtonGroup
          value={filtro}
          exclusive
          size="small"
          color="primary"
          onChange={(_, valor) => valor && setFiltro(valor)}
          aria-label="Filtrar registros de auditoría"
          sx={ESTILO_FILTRO}
        >
          <ToggleButton value="todos" data-testid="filtro-auditoria-todos">
            Todos los registros ({items.length})
          </ToggleButton>
          <ToggleButton value="alertas" data-testid="filtro-auditoria-alertas">
            <GppMaybeIcon fontSize="small" sx={{ mr: 0.5 }} />
            Solo alertas de seguridad ({cantidadAlertas})
          </ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {/* Tabla de auditoría */}
      <Card
        sx={{
          boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
          borderRadius: 2,
        }}
      >
        <CardContent className="!p-0">
          <MaterialReactTable
            columns={columns}
            data={visibles}
            enableColumnResizing={false}
            enablePagination
            enableBottomToolbar
            enableTopToolbar={false}
            enableDensityToggle={false}
            enableFullScreenToggle={false}
            enableGlobalFilter={false}
            enableColumnFilters={false}
            enableHiding={false}
            layoutMode="grid"
            initialState={{
              pagination: {
                pageSize: 10,
                pageIndex: 0,
              },
              density: "comfortable",
            }}
            localization={MRT_Localization_ES}
            muiTablePaperProps={{
              sx: {
                width: "100%",
                maxWidth: "100%",
                boxShadow: "none",
                overflow: "hidden",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
                backgroundColor: "#ffffff",
              },
            }}
            muiTableProps={{
              sx: {
                width: "100%",
                minWidth: "100%",
                tableLayout: "auto",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableContainerProps={{
              sx: {
                maxHeight: "600px",
                width: "100%",
                overflowX: "auto",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableHeadCellProps={{
              sx: {
                backgroundColor: "#CBE3E4",
                fontWeight: 600,
                fontSize: "1rem",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableHeadProps={{
              sx: {
                width: "100%",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableBodyCellProps={{
              sx: {
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableBodyProps={{
              sx: {
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
            muiTableBodyRowProps={{
              sx: {
                "&:nth-of-type(even)": {
                  backgroundColor: "rgba(0, 0, 0, 0.02)",
                },
                "&:hover": {
                  backgroundColor: "rgba(27, 117, 118, 0.08)",
                },
                transition: "background-color 0.2s ease",
                fontFamily: '"Poppins", "Arial", "sans-serif"',
              },
            }}
          />
        </CardContent>
      </Card>
    </Stack>
  );
}
