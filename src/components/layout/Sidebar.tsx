import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { 
  LayoutDashboard, 
  Users, 
  UserCircle, 
  Calendar, 
  Stethoscope, 
  FlaskConical, 
  Settings,
  ChevronRight,
  LogOut,
  Activity,
  UserPlus,
  Pill,
  Package,
  FileText,
  Scissors,
  Moon,
  Sun,
  Landmark,
  BedDouble,
  Building2,
  HeartPulse,
  CalendarClock,
  Boxes,
  ClipboardList,
  ShoppingCart,
  Tags,
  Truck,
  Wallet,
  BarChart3,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "next-themes";
import type { UserRole } from "@/types";
import { useWorkBadges } from "@/contexts/WorkBadgeContext";
import { NavCount } from "./NavCount";

const pharmacyRoles: UserRole[] = ['HOSPITAL_ADMIN', 'PHARMACIST'];

export const allNavigation: { name: string; href: string; icon: typeof LayoutDashboard; roles: UserRole[] }[] = [
  { name: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, roles: ['SUPERADMIN', 'HOSPITAL_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'NURSE', 'LABORANTIN', 'ACCOUNTANT', 'PHARMACIST', 'PATIENT'] },
  { name: "Réception", href: "/dashboard/reception", icon: UserPlus, roles: ['HOSPITAL_ADMIN', 'RECEPTIONIST'] },
  { name: "Personnel", href: "/dashboard/personnel", icon: Users, roles: ['HOSPITAL_ADMIN'] },
  { name: "Consultation", href: "/dashboard/consultations", icon: Stethoscope, roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST'] },
  { name: "Examen", href: "/dashboard/examinations", icon: FlaskConical, roles: ['HOSPITAL_ADMIN', 'ACCOUNTANT', 'RECEPTIONIST', 'DOCTOR'] },
  { name: "Examen", href: "/dashboard/examen", icon: FlaskConical, roles: ['PATIENT'] },
  { name: "Chirurgie", href: "/dashboard/surgery", icon: Scissors, roles: ['HOSPITAL_ADMIN', 'ACCOUNTANT', 'RECEPTIONIST', 'DOCTOR'] },
  { name: "Patient", href: "/dashboard/patients", icon: UserCircle, roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'NURSE'] },
  { name: "Gardes", href: "/dashboard/gardes", icon: CalendarClock, roles: ['HOSPITAL_ADMIN'] },
  { name: "Soins infirmiers", href: "/dashboard/nursing", icon: HeartPulse, roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'NURSE'] },
  { name: "Rendez-vous", href: "/dashboard/appointments", icon: Calendar, roles: ['HOSPITAL_ADMIN', 'DOCTOR', 'RECEPTIONIST'] },
  { name: "Rendez-vous", href: "/dashboard/rendez-vous", icon: Calendar, roles: ['PATIENT'] },
  { name: "Facture", href: "/dashboard/facture", icon: FileText, roles: ['PATIENT'] },
  { name: "Mes ordonnances", href: "/dashboard/mes-ordonnances", icon: Pill, roles: ['PATIENT'] },
  { name: "Traitements", href: "/dashboard/traitements", icon: HeartPulse, roles: ['PATIENT'] },
  { name: "Centres hospitaliers", href: "/dashboard/hospitals", icon: Building2, roles: ['SUPERADMIN'] },
  { name: "Facturation", href: "/dashboard/billing", icon: FileText, roles: ['HOSPITAL_ADMIN', 'ACCOUNTANT', 'RECEPTIONIST'] },
  { name: "Comptabilité", href: "/dashboard/accounting", icon: Landmark, roles: ['HOSPITAL_ADMIN', 'ACCOUNTANT', 'RECEPTIONIST'] },
  { name: "Gestion des lits", href: "/dashboard/beds", icon: BedDouble, roles: ['HOSPITAL_ADMIN', 'RECEPTIONIST'] },
  { name: "Vue d’ensemble", href: "/dashboard/pharmacy", icon: LayoutDashboard, roles: pharmacyRoles },
  { name: "Produits", href: "/dashboard/pharmacy/produits", icon: Package, roles: pharmacyRoles },
  { name: "Catégories", href: "/dashboard/pharmacy/categories", icon: Tags, roles: pharmacyRoles },
  { name: "Stock et lots", href: "/dashboard/pharmacy/stock", icon: Boxes, roles: pharmacyRoles },
  { name: "Approvisionnement", href: "/dashboard/pharmacy/approvisionnement", icon: ShoppingCart, roles: pharmacyRoles },
  { name: "Fournisseurs", href: "/dashboard/pharmacy/fournisseurs", icon: Truck, roles: pharmacyRoles },
  { name: "Ventes et délivrances", href: "/dashboard/pharmacy/ventes", icon: ClipboardList, roles: pharmacyRoles },
  { name: "Dépenses", href: "/dashboard/pharmacy/depenses", icon: Wallet, roles: pharmacyRoles },
  { name: "Rapports", href: "/dashboard/pharmacy/rapports", icon: BarChart3, roles: pharmacyRoles },
  { name: "Supervision labo", href: "/dashboard/supervision-lab", icon: FlaskConical, roles: ['HOSPITAL_ADMIN'] },
  { name: "Consommables labo", href: "/dashboard/lab-consommables", icon: Package, roles: ['HOSPITAL_ADMIN', 'LABORANTIN'] },
  { name: "Demandes labo", href: "/dashboard/demandes-lab", icon: FlaskConical, roles: ['RECEPTIONIST'] },
  { name: "Ordonnances", href: "/dashboard/ordonnances", icon: FileText, roles: ['DOCTOR', 'HOSPITAL_ADMIN'] },
  { name: "Ordonnances pharmacie", href: "/dashboard/pharmacie-ordonnances", icon: Pill, roles: ['PHARMACIST'] },
  { name: "Profil", href: "/dashboard/profile", icon: Settings, roles: ['SUPERADMIN', 'HOSPITAL_ADMIN', 'DOCTOR', 'RECEPTIONIST', 'NURSE', 'LABORANTIN', 'ACCOUNTANT', 'PHARMACIST', 'PATIENT'] },
];

interface SidebarProps {
  variant?: "fixed" | "drawer";
  onNavigate?: () => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

export function Sidebar({ variant = "fixed", onNavigate, collapsed: collapsedProp, onCollapsedChange }: SidebarProps) {
  const [collapsedState, setCollapsedState] = useState(false);
  const collapsed = collapsedProp ?? collapsedState;
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    onCollapsedChange?.(value);
  };
  const isDrawer = variant === "drawer";
  const compact = collapsed && !isDrawer;
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const badges = useWorkBadges();

  const navigation = allNavigation.filter(item =>
    user ? item.roles.includes(user.role) : false
  );

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside 
      className={cn(
        "flex flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground",
        isDrawer
          ? "h-full w-full"
          : cn(
              "fixed left-0 top-0 z-40 hidden h-screen md:flex",
              "transition-all duration-300 ease-smooth",
              collapsed ? "w-20" : "w-64",
            ),
      )}
    >
      {/* Logo */}
      <div className={cn("flex items-center gap-3 px-6 py-6 border-b border-sidebar-border", isDrawer && "pr-12")}>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary transition-transform duration-300 hover:scale-105 hover:shadow-glow">
          <Activity className="h-6 w-6 text-primary-foreground" />
        </div>
        <div className={cn(
          "transition-all duration-300 overflow-hidden",
          compact ? "w-0 opacity-0" : "w-auto opacity-100"
        )}>
          <h1 className="text-lg font-bold text-sidebar-foreground whitespace-nowrap">HopeCare</h1>
          <p className="text-xs text-muted-foreground whitespace-nowrap">SIH v1.0</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-4 scrollbar-thin">
        <ul className="space-y-1">
          {navigation.map((item, index) => {
            const isActive = location.pathname === item.href;
            const count = badges[item.href] || 0;
            return (
              <li 
                key={`${item.href}-${item.name}`}
                className="animate-slide-up opacity-0"
                style={{ animationDelay: `${index * 50}ms` }}
              >
                <Link
                  to={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "nav-link group",
                    isActive && "nav-link-active"
                  )}
                >
                  <span className="relative shrink-0">
                    <item.icon className={cn(
                      "h-5 w-5 transition-transform duration-200",
                      "group-hover:scale-110",
                      isActive && "text-primary"
                    )} />
                    {compact && count > 0 && (
                      <span className="absolute -right-2 -top-2">
                        <NavCount count={count} tone="light" />
                      </span>
                    )}
                  </span>
                  <span className={cn(
                    "min-w-0 flex-1 transition-all duration-300 whitespace-nowrap",
                    compact ? "w-0 opacity-0 hidden" : "w-auto opacity-100"
                  )}>
                    {item.name}
                  </span>
                  {!compact && <NavCount count={count} tone={isActive ? "solid" : "light"} />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="shrink-0 space-y-1 border-t border-sidebar-border p-3">
        {/* Theme toggle */}
        <Button
          variant="ghost"
          className={cn(
            "w-full justify-start gap-3 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground",
            "group"
          )}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? (
            <Sun className="h-5 w-5 transition-transform group-hover:scale-110 group-hover:rotate-45" />
          ) : (
            <Moon className="h-5 w-5 transition-transform group-hover:scale-110 group-hover:-rotate-12" />
          )}
          <span className={cn(
            "transition-all duration-300",
            compact ? "w-0 opacity-0 hidden" : "w-auto opacity-100"
          )}>
            {theme === "dark" ? "Mode clair" : "Mode sombre"}
          </span>
        </Button>

        <Button
          variant="ghost"
          className={cn(
            "w-full justify-start gap-3 text-sidebar-foreground hover:bg-white/10 hover:text-sidebar-foreground",
            "group"
          )}
          onClick={handleLogout}
        >
          <LogOut className="h-5 w-5 transition-transform group-hover:scale-110 group-hover:-translate-x-0.5" />
          <span className={cn(
            "transition-all duration-300",
            compact ? "w-0 opacity-0 hidden" : "w-auto opacity-100"
          )}>
            Déconnexion
          </span>
        </Button>
      </div>

      {!isDrawer && (
      <button
        onClick={() => setCollapsed(!collapsed)}
        className={cn(
          "absolute -right-3 top-20 flex h-6 w-6 items-center justify-center rounded-full",
          "border border-sidebar-border bg-sidebar text-muted-foreground shadow-sm",
          "transition-all duration-200 hover:bg-primary hover:text-primary-foreground hover:border-primary",
          "hover:scale-110 active:scale-95"
        )}
      >
        <span className={cn(
          "transition-transform duration-300",
          compact ? "rotate-0" : "rotate-180"
        )}>
          <ChevronRight className="h-4 w-4" />
        </span>
      </button>
      )}
    </aside>
  );
}