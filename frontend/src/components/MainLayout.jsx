import { Outlet, useLocation } from "react-router-dom";
import { useCallback, useEffect, useState } from "react";
import Nav from "./Nav";
import LeftsSite from "./LeftsSite";
import SettingsSidePanel from "./SettingsSidePanel";
import PomodoroPage from "./PomodoroPage";
import TaskReminders from "./TaskReminders";
import { googleService } from "../api";
import style from "../style/MainLayout.module.css";

function MainLayout({
  onLogout,
  refreshKey,
  onUpdate,
  movimientos,
  panelCurrency,
  onPanelCurrencyChange,
  setMovementToEdit,
  theme,
  onThemeToggle,
  activeWorkspace,
  onWorkspaceChange,
}) {
  const location = useLocation();
  // Una vez abierto, el Pomodoro queda montado (oculto) para que el reloj
  // siga corriendo y suene aunque estés en otra sección.
  const enPomodoro = location.pathname.replace(/\/+$/, "") === "/pomodoro";
  const [pomodoroAbierto, setPomodoroAbierto] = useState(enPomodoro);
  if (enPomodoro && !pomodoroAbierto) setPomodoroAbierto(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMobilePanelOpen, setIsMobilePanelOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth <= 1000 : false
  );

  // 1. Obtenemos el token localmente para decidir si mostrar el sidebar
  const currentToken = localStorage.getItem("token") || sessionStorage.getItem("token");

  // 🔗 Sincronización automática Google Calendar → Web al abrir la app (fire-and-forget).
  // Si el usuario no conectó Google, el backend responde 400 y lo ignoramos.
  useEffect(() => {
    const token = localStorage.getItem("token") || sessionStorage.getItem("token");
    if (!token) return;
    googleService
      .sync()
      .then((res) => {
        const { created = 0, updated = 0 } = res?.data || {};
        // Si entró algo nuevo desde Google, refrescamos las vistas (tareas, etc.)
        if (created + updated > 0) onUpdate?.();
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((isMobileMenuOpen || isMobilePanelOpen) && isMobile) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => (document.body.style.overflow = "");
  }, [isMobile, isMobileMenuOpen, isMobilePanelOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 1000px)");

    const handleResize = (event) => {
      setIsMobile(event.matches);

      if (!event.matches) {
        setIsMobileMenuOpen(false);
        setIsMobilePanelOpen(false);
      }
    };

    handleResize(mediaQuery);
    mediaQuery.addEventListener("change", handleResize);

    return () => mediaQuery.removeEventListener("change", handleResize);
  }, []);

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsMobilePanelOpen(false);
  }, [location.pathname]);

  // 2. Mapeo de Sidebars: YA NO pasamos 'token={token}'
  const sidebarMap = {
    "/ajustes": <SettingsSidePanel />,
  };
  const routesWithDefaultSidebar = new Set(["/"]);

  // 3. Sidebar por defecto: YA NO pasamos 'token={token}'
  const DefaultSidebar = (
    <LeftsSite
      refreshKey={refreshKey}
      movimientos={movimientos}
      currentCurrency={panelCurrency}
      onCurrencyChange={onPanelCurrencyChange}
      onUpdate={onUpdate}
      onEditMovement={setMovementToEdit}
    />
  );
  const CurrentSidebar = sidebarMap[location.pathname];
  const sidebarContent = currentToken
    ? CurrentSidebar || (routesWithDefaultSidebar.has(location.pathname) ? DefaultSidebar : null)
    : null;
  const handleCloseMobileMenu = useCallback(() => {
    setIsMobileMenuOpen(false);
  }, []);

  const handleCloseMobilePanel = useCallback(() => {
    setIsMobilePanelOpen(false);
  }, []);

  const handleToggleMobileMenu = useCallback(() => {
    setIsMobilePanelOpen(false);
    setIsMobileMenuOpen((prev) => !prev);
  }, []);

  const handleToggleMobilePanel = useCallback(() => {
    setIsMobileMenuOpen(false);
    setIsMobilePanelOpen((prev) => !prev);
  }, []);

  const mobilePanelLabel = location.pathname === "/notas" ? "Notas" : "Dashboard";

  return (
    <div className={style.shell}>
      <Nav
        onLogout={onLogout}
        isMobileMenuOpen={isMobileMenuOpen}
        isMobilePanelOpen={isMobilePanelOpen}
        onToggleMobileMenu={handleToggleMobileMenu}
        onCloseMobileMenu={handleCloseMobileMenu}
        onToggleMobilePanel={handleToggleMobilePanel}
        onCloseMobilePanel={handleCloseMobilePanel}
        // Ajustes en celular tiene su propia lista en la página, sin panel aparte
        panelContent={location.pathname === "/ajustes" ? null : sidebarContent}
        panelLabel={mobilePanelLabel}
        theme={theme}
        onThemeToggle={onThemeToggle}
        activeWorkspace={activeWorkspace}
        onWorkspaceChange={onWorkspaceChange}
      />

      <main className={style.main}>
        {!isMobile && sidebarContent ? (
          <div className={style.sidebar}>{sidebarContent}</div>
        ) : null}

        <div className={style.content}>
          {pomodoroAbierto ? (
            <div hidden={!enPomodoro}>
              <PomodoroPage />
            </div>
          ) : null}
          <Outlet />
        </div>
      </main>

      {currentToken ? <TaskReminders refreshKey={refreshKey} /> : null}
    </div>
  );
}

export default MainLayout;
