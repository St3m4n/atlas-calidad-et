import LogoDuoc from "../assets/logo-duoc.svg";
import {
  Box,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Typography,
} from "@mui/material";

/**
 * Guía inicial que se abre desde la pantalla de inicio de sesión.
 * Está en su propio archivo para cargarla con React.lazy solo cuando el
 * usuario la abre, y así no sumar su código al paquete inicial de /login.
 */
export default function GuiaInicialDialog({ open, onClose }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
    >
      <DialogTitle>
        <Typography
          className="text-primary"
          variant="h5"
          component="div"
          fontWeight="bold"
        >
          Guía Inicial
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Box sx={{ mb: 3 }}>
          <Typography
            variant="h6"
            component="h3"
            gutterBottom
            fontWeight="bold"
          >
            Usuarios predeterminados
          </Typography>
          <TableContainer component={Paper} sx={{ mt: 2, mb: 3 }}>
            <Table>
              <TableHead>
                <TableRow sx={{ backgroundColor: "#f5f5f5" }}>
                  <TableCell sx={{ fontWeight: "bold" }}>Usuario</TableCell>
                  <TableCell sx={{ fontWeight: "bold" }}>
                    Contraseña
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                <TableRow>
                  <TableCell>admin</TableCell>
                  <TableCell>admin</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>editor</TableCell>
                  <TableCell>editor</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </TableContainer>
        </Box>

        <div className="flex flex-row gap-4">
          <div className="w-1/6 items-center justify-center text-end">
            <img src={LogoDuoc} alt="Logo" width={200} className="mx-auto" />
          </div>
          <div className="w-5/6 pl-10">
            <Box sx={{ mb: 3 }}>
              <Typography
                variant="h6"
                component="h3"
                gutterBottom
                fontWeight="bold"
              >
                Acerca de este proyecto
              </Typography>
              <p className="text-sm mb-4 text-justify ">
                Esta aplicación fue desarrollada para DUOC UC en el año 2025,
                en el marco de la asignatura{" "}
                <strong className="text-primary">
                  ISY1102 – Calidad y Seguridad en el Desarrollo de Software
                </strong>
                . Su objetivo es presentar a los estudiantes un caso realista
                de desarrollo de software, que incorpore las características
                propias de un sistema en producción y permita evaluar el
                cumplimiento de estándares de calidad y seguridad.
              </p>
              <p className="text-sm">
                El software contiene errores introducidos de manera
                intencional con fines académicos, por lo que{" "}
                <strong className="text-primary">
                  no debe ser utilizado en entornos de producción
                </strong>
                .
              </p>
            </Box>
            <Box>
              <Typography
                variant="h6"
                component="h3"
                gutterBottom
                fontWeight="bold"
              >
                Docentes:
              </Typography>
              <ul className="text-sm m-0 pl-5 list-disc">
                <li>Codiseñador Claudio Gonzalez Pauzoca</li>
                <li>Codiseñador Luis Ponce Sánchez</li>
              </ul>
            </Box>
          </div>
        </div>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={onClose}
          variant="contained"
          color="primary"
        >
          Cerrar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
