import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";
import {
  Button,
  Card,
  CardContent,
  Stack,
  Typography,
  Divider,
  IconButton,
  Chip,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import DescriptionIcon from "@mui/icons-material/Description";
import { useAuth } from "../../hooks/useAuth";
import { abrirPdfEnPestana } from "../../lib/pdf";
import { toast } from "sonner";
import InvitacionesContrato from "./InvitacionesContrato";

export default function ContratoDetalle() {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const { role } = useAuth();

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/contratos/${id}`);
      setItem(data);
    } catch {
      toast.error("Error al cargar contrato");
    }
  }, [id]);

  const loadFiles = useCallback(async () => {
    try {
      const { data } = await api.get(`/contratos/${id}/files`);
      setFiles(data || []);
    } catch {
      // Si no hay archivos, no es un error crítico
      setFiles([]);
    }
  }, [id]);

  // S9383: las promesas de carga se esperan juntas y su error queda manejado
  useEffect(() => {
    Promise.all([load(), loadFiles()]).catch(() => toast.error("Error al cargar contrato"));
  }, [load, loadFiles]);

  const onDelete = async () => {
    if (role !== "administrador") return;
    if (!window.confirm("¿Estás seguro de eliminar este contrato?")) return;
    try {
      await api.delete(`/contratos/${id}`);
      toast.success("Contrato eliminado");
      navigate("/contratos");
    } catch {
      toast.error("Error al eliminar contrato");
    }
  };

  // DEF-04: el PDF se pide con el token de la sesión y se abre desde memoria
  // (antes era un enlace directo a la API que funcionaba sin iniciar sesión)
  const onViewFile = async (fileId) => {
    const abierto = await abrirPdfEnPestana(() =>
      api.get(`/contratos/${id}/file/${fileId}`, { responseType: "blob" })
    );
    if (!abierto) toast.error("No se pudo abrir el archivo");
  };

  const onDeleteFile = async (fileId, fileName) => {
    if (role !== "administrador") return;
    if (
      !window.confirm(
        `¿Estás seguro de eliminar el archivo "${fileName || "este archivo"}"?`
      )
    )
      return;
    try {
      setLoading(true);
      await api.delete(`/contratos/${id}/file/${fileId}`);
      toast.success("Archivo eliminado");
      await loadFiles();
    } catch {
      toast.error("Error al eliminar archivo");
    } finally {
      setLoading(false);
    }
  };

  if (!item) return null;
  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6">{item.titulo}</Typography>
            <Typography>Cliente: {item.cliente_id}</Typography>
            <Typography>Inicio: {item.fecha_inicio}</Typography>
            <Typography>Fin: {item.fecha_fin}</Typography>
            {item.descripcion && (
              <Typography>Descripción: {item.descripcion}</Typography>
            )}
            <Stack direction="row" spacing={2}>
              {role === "administrador" && (
                <Button color="error" variant="contained" onClick={onDelete}>
                  Eliminar Contrato
                </Button>
              )}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <div className="flex items-center gap-2">
              <DescriptionIcon className="text-primary" />
              <Typography variant="h6">Archivos del Contrato</Typography>
              {files.length > 0 && (
                <Chip
                  label={`${files.length} archivo${
                    files.length !== 1 ? "s" : ""
                  }`}
                  size="small"
                />
              )}
            </div>
            <Divider />
            {files.length === 0 ? (
              <Typography color="text.secondary">
                No hay archivos asociados a este contrato
              </Typography>
            ) : (
              <Stack spacing={1}>
                {files.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded hover:bg-gray-100 transition-colors"
                  >
                    <div className="flex items-center gap-2 flex-1">
                      <DescriptionIcon color="primary" />
                      <Typography variant="body1" sx={{ flex: 1 }}>
                        {file.nombre_archivo || `Archivo ${file.id}`}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(file.created_at).toLocaleDateString()}
                      </Typography>
                    </div>
                    <Stack direction="row" spacing={1}>
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => onViewFile(file.id)}
                      >
                        Ver
                      </Button>
                      {role === "administrador" && (
                        <IconButton
                          size="small"
                          color="error"
                          aria-label={`Eliminar ${file.nombre_archivo || "archivo"}`}
                          onClick={() =>
                            onDeleteFile(file.id, file.nombre_archivo)
                          }
                          disabled={loading}
                        >
                          <DeleteIcon />
                        </IconButton>
                      )}
                    </Stack>
                  </div>
                ))}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>

      <InvitacionesContrato
        contratoId={id}
        esAdministrador={role === "administrador"}
      />
    </Stack>
  );
}
