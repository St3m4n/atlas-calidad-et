import { createTheme } from "@mui/material";

const theme = createTheme({
  palette: {
    primary: { main: "#1B7576" }, // Verde azulado
    secondary: { main: "#4BBC7F" }, // Verde claro
    // DEF-ET-01: los tonos info y warning de MUI con texto blanco no llegan al
    // contraste 4,5:1 de WCAG 2.1 AA (info #0288d1 = 3,85:1; warning #ed6c02 = 3,1:1).
    // Se usan sus variantes oscuras, que cumplen con holgura.
    info: { main: "#01579B" }, // 7,4:1 con texto blanco
    warning: { main: "#B45309", contrastText: "#ffffff" }, // 5,0:1 con texto blanco
    background: { default: "#ffffff", paper: "#ffffff" },
  },
  typography: {
    fontFamily: "Poppins, system-ui, Avenir, Helvetica, Arial, sans-serif",
    fontSize: 14, // valor por defecto de MUI: con la raíz en 16 px el texto normal mide 16 px (DEF-011)
    h5: { fontWeight: 700 },
    h6: { fontWeight: 600 },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiButton: {
      styleOverrides: {
        root: { textTransform: "none", borderRadius: 4, boxShadow: "none" },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: { boxShadow: "none", borderBottom: "1px solid #e5e7eb" },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: { borderRadius: 4, border: "1px solid #eef2f7" },
      },
    },
  },
});

export default theme;
