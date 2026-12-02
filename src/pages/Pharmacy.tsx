import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  ClipboardList,
  LayoutDashboard,
  Menu,
  Package,
  Pill,
  ShoppingCart,
  Tags,
  Truck,
  Wallet,
  Landmark,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PharmacyDesk } from "@/components/pharmacy/PharmacyDesk";
import { PharmacyCatalog } from "@/components/pharmacy/PharmacyCatalog";
import { PharmacyDashboard } from "@/components/pharmacy/PharmacyDashboard";
import {
  PharmacyBudgetPanel,
  PharmacyCategoriesPanel,
  PharmacyExpensesPanel,
  PharmacyReportsPanel,
  PharmacyStockLotsPanel,
  PharmacySuppliersPanel,
} from "@/components/pharmacy/PharmacySections";
import { pharmacyService, type PharmacyDashboard as DashboardData } from "@/services/pharmacyService";
import type { PharmacyOrder, PharmacyProduct } from "@/types";
import { apiMessage } from "@/lib/apiError";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

type PharmacySection =
  | "overview"
  | "produits"
  | "categories"
  | "stock"
  | "approvisionnement"
  | "fournisseurs"
  | "ventes"
  | "depenses"
  | "budget"
  | "rapports";

const legacyRedirects: Record<string, PharmacySection> = {
  commandes: "approvisionnement",
  operations: "ventes",
  journal: "rapports",
};

const sectionFromParam = (section?: string): PharmacySection => {
  if (!section) return "overview";
  if (section in legacyRedirects) return legacyRedirects[section];
  const known: PharmacySection[] = [
    "overview", "produits", "categories", "stock", "approvisionnement",
    "fournisseurs", "ventes", "depenses", "budget", "rapports",
  ];
  return known.includes(section as PharmacySection) ? (section as PharmacySection) : "overview";
};

const sectionPath: Record<PharmacySection, string> = {
  overview: "/dashboard/pharmacy",
  produits: "/dashboard/pharmacy/produits",
  categories: "/dashboard/pharmacy/categories",
  stock: "/dashboard/pharmacy/stock",
  approvisionnement: "/dashboard/pharmacy/approvisionnement",
  fournisseurs: "/dashboard/pharmacy/fournisseurs",
  ventes: "/dashboard/pharmacy/ventes",
  depenses: "/dashboard/pharmacy/depenses",
  budget: "/dashboard/pharmacy/budget",
  rapports: "/dashboard/pharmacy/rapports",
};

const titles: Record<PharmacySection, { title: string; subtitle: string }> = {
  overview: { title: "Vue d’ensemble", subtitle: "Statistiques et activité de la pharmacie" },
  produits: { title: "Produits", subtitle: "Catalogue des médicaments et consommables" },
  categories: { title: "Catégories", subtitle: "Répartition du catalogue par famille" },
  stock: { title: "Stock et lots", subtitle: "Lots disponibles, péremptions et quantités restantes" },
  approvisionnement: { title: "Approvisionnement", subtitle: "Commandes, réceptions et demandes" },
  fournisseurs: { title: "Fournisseurs", subtitle: "Annuaire et contacts fournisseurs" },
  ventes: { title: "Ventes et délivrances", subtitle: "Sorties de stock, demandes et opérations" },
  depenses: { title: "Dépenses", subtitle: "Demandes, validations et paiements" },
  budget: { title: "Budget", subtitle: "Enveloppes et suivi budgétaire" },
  rapports: { title: "Rapports", subtitle: "Indicateurs opérationnels et journal de caisse" },
};

type NavItem = {
  id: PharmacySection;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: string;
  anyOf?: string[];
};

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "produits", label: "Produits", icon: Package },
  { id: "categories", label: "Catégories", icon: Tags },
  { id: "stock", label: "Stock et lots", icon: Boxes, permission: "pharmacy.stock.view" },
  { id: "approvisionnement", label: "Approvisionnement", icon: ShoppingCart },
  { id: "fournisseurs", label: "Fournisseurs", icon: Users, permission: "pharmacy.suppliers.view" },
  { id: "ventes", label: "Ventes et délivrances", icon: ClipboardList, permission: "pharmacy.sales.create" },
  { id: "depenses", label: "Dépenses", icon: Wallet, anyOf: ["pharmacy.expenses.view", "pharmacy.expenses.submit"] },
  { id: "budget", label: "Budget", icon: Landmark, permission: "pharmacy.budget.view" },
  { id: "rapports", label: "Rapports", icon: BarChart3, anyOf: ["pharmacy.reports.operations", "pharmacy.reports.financial"] },
];

export default function Pharmacy() {
  const { section } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const activeSection = sectionFromParam(section);
  const [asideOpen, setAsideOpen] = useState(false);
  const [products, setProducts] = useState<PharmacyProduct[]>([]);
  const [orders, setOrders] = useState<PharmacyOrder[]>([]);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [isOrderDialogOpen, setIsOrderDialogOpen] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [currency, setCurrency] = useState("EUR");
  const [orderFormData, setOrderFormData] = useState({
    productId: "",
    quantity: 0,
    supplier: "",
    notes: "",
  });

  const canManageProducts = permissions.includes("pharmacy.products.manage");
  const canApprovePurchase = permissions.includes("pharmacy.purchase.approve");
  const hospitalName = user?.organization?.name || "Établissement hospitalier";

  useEffect(() => {
    if (!section) return;
    if (legacyRedirects[section]) {
      navigate(sectionPath[legacyRedirects[section]], { replace: true });
      return;
    }
    if (!Object.keys(sectionPath).includes(section) && section !== "overview") {
      navigate("/dashboard/pharmacy", { replace: true });
    }
  }, [section, navigate]);

  const loadPharmacy = async () => {
    try {
      const [productResult, orderResult, access] = await Promise.all([
        pharmacyService.getProducts({ limit: 100 }),
        pharmacyService.getOrders({ limit: 100 }),
        pharmacyService.getAccess(),
      ]);
      setProducts(productResult.data);
      setOrders(orderResult.data);
      setPermissions(access.permissions);
      setCurrency(access.currency);
      if (access.permissions.includes("pharmacy.reports.operations")) {
        setDashboard(await pharmacyService.getDashboard());
      }
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  useEffect(() => {
    void loadPharmacy();
  }, []);

  const visibleNav = useMemo(
    () => NAV_ITEMS.filter((item) => {
      if (item.permission) return permissions.includes(item.permission);
      if (item.anyOf) return item.anyOf.some((perm) => permissions.includes(perm));
      return true;
    }),
    [permissions],
  );

  const stats = useMemo(() => ({
    total: products.length,
    available: dashboard?.counts.available
      ?? products.filter((row) => row.quantity > 0 && row.status !== "out_of_stock").length,
    low: dashboard?.counts.belowAlert
      ?? products.filter((row) => row.status === "low_stock" || (row.quantity > 0 && row.quantity <= row.minStock)).length,
    out: dashboard?.counts.outOfStock
      ?? products.filter((row) => row.quantity <= 0 || row.status === "out_of_stock").length,
    nearExpiry: dashboard?.counts.nearExpiry ?? 0,
  }), [dashboard, products]);

  const handleOrderSubmit = async () => {
    if (!orderFormData.productId || orderFormData.quantity < 1) {
      toast.error("Sélectionnez un produit et une quantité");
      return;
    }
    try {
      if (canApprovePurchase) {
        await pharmacyService.createOrder({
          productId: orderFormData.productId,
          productName: "",
          quantity: orderFormData.quantity,
          supplier: orderFormData.supplier,
          notes: orderFormData.notes || undefined,
        });
        toast.success("Commande créée");
      } else {
        await pharmacyService.createRequest([{
          productId: orderFormData.productId,
          quantity: orderFormData.quantity,
          reason: orderFormData.notes || "Demande d'approvisionnement",
        }]);
        toast.success("Demande envoyée pour approbation");
      }
      setIsOrderDialogOpen(false);
      setOrderFormData({ productId: "", quantity: 0, supplier: "", notes: "" });
      await loadPharmacy();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const handleOrderStatusChange = async (orderId: string, status: PharmacyOrder["status"]) => {
    try {
      await pharmacyService.updateOrderStatus(orderId, status);
      toast.success(status === "delivered" ? "Réception enregistrée" : "Statut de commande mis à jour");
      await loadPharmacy();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, { variant: "default" | "secondary" | "destructive" | "outline"; label: string }> = {
      pending: { variant: "secondary", label: "En attente" },
      confirmed: { variant: "default", label: "Confirmée" },
      partial: { variant: "secondary", label: "Réception partielle" },
      delivered: { variant: "outline", label: "Livrée" },
      cancelled: { variant: "destructive", label: "Annulée" },
    };
    const { variant, label } = variants[status] || { variant: "outline", label: status };
    return <Badge variant={variant}>{label}</Badge>;
  };

  const askOrder = (product: PharmacyProduct) => {
    setOrderFormData({
      productId: product.id,
      quantity: Math.max(product.minStock * 2, 1),
      supplier: product.supplier,
      notes: "",
    });
    setIsOrderDialogOpen(true);
  };

  const heading = titles[activeSection];
  const categoryFilter = searchParams.get("category") || undefined;

  const goTo = (id: PharmacySection) => {
    navigate(sectionPath[id]);
    setAsideOpen(false);
  };

  const asideContent = (
    <div className="flex h-full flex-col">
      <div className="border-b border-border/70 p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Pill className="h-5 w-5 text-primary" />
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-foreground">Pharmacie</p>
            <p className="truncate text-xs text-muted-foreground">{hospitalName}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
            <p className="text-muted-foreground">Produits</p>
            <p className="text-lg font-semibold">{stats.total}</p>
          </div>
          <div className="rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
            <p className="text-muted-foreground">Disponibles</p>
            <p className="text-lg font-semibold text-success">{stats.available}</p>
          </div>
          <div className="rounded-lg border border-warning/30 bg-warning/5 px-2.5 py-2">
            <p className="text-muted-foreground">Stock bas</p>
            <p className="text-lg font-semibold text-warning">{stats.low}</p>
          </div>
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2">
            <p className="text-muted-foreground">Ruptures</p>
            <p className="text-lg font-semibold text-destructive">{stats.out}</p>
          </div>
          <div className="col-span-2 rounded-lg border border-border/70 bg-background/80 px-2.5 py-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5" />
              Lots proches de l’expiration
            </div>
            <p className="text-lg font-semibold">{stats.nearExpiry}</p>
          </div>
        </div>
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
        {visibleNav.map((item) => {
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => goTo(item.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors",
                active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="w-full min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 lg:hidden">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Pharmacie</h1>
          <p className="text-sm text-muted-foreground">{heading.title}</p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => setAsideOpen(true)}>
          <Menu className="mr-2 h-4 w-4" /> Menu pharmacie
        </Button>
      </div>

      <div className="flex min-h-[70vh] gap-0 overflow-hidden rounded-2xl border border-border/70 bg-card lg:h-[calc(100dvh-8.5rem)] lg:min-h-0">
        <aside className="sticky top-0 hidden h-full w-72 shrink-0 flex-col self-start overflow-hidden border-r border-border/70 bg-muted/20 lg:flex">
          {asideContent}
        </aside>

        {asideOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/40"
              aria-label="Fermer le menu pharmacie"
              onClick={() => setAsideOpen(false)}
            />
            <aside className="absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col bg-card shadow-xl">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <p className="font-medium">Menu pharmacie</p>
                <Button type="button" size="icon" variant="ghost" onClick={() => setAsideOpen(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">{asideContent}</div>
            </aside>
          </div>
        )}

        <main className="min-w-0 flex-1 space-y-6 overflow-y-auto overscroll-contain p-4 md:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="hidden text-3xl font-bold tracking-tight text-foreground lg:block">{heading.title}</h1>
              <p className="text-muted-foreground">{heading.subtitle}</p>
            </div>
            {(activeSection === "approvisionnement" || activeSection === "produits") && (
              <Dialog open={isOrderDialogOpen} onOpenChange={setIsOrderDialogOpen}>
                <DialogTrigger asChild>
                  <Button className="gap-2">
                    <ShoppingCart className="h-4 w-4" />
                    {canApprovePurchase ? "Commander" : "Demander"}
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>{canApprovePurchase ? "Nouvelle commande" : "Demande d'approvisionnement"}</DialogTitle>
                    <DialogDescription>
                      {canApprovePurchase ? "La commande n'entre en stock qu'à la réception." : "Un administrateur doit approuver cette demande."}
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>Produit</Label>
                      <Select value={orderFormData.productId} onValueChange={(value) => setOrderFormData({ ...orderFormData, productId: value })}>
                        <SelectTrigger><SelectValue placeholder="Sélectionner un produit" /></SelectTrigger>
                        <SelectContent>
                          {products.map((product) => (
                            <SelectItem key={product.id} value={product.id}>
                              {product.name} ({product.quantity} {product.unit})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label>Quantité</Label>
                        <Input type="number" value={orderFormData.quantity} onChange={(event) => setOrderFormData({ ...orderFormData, quantity: parseInt(event.target.value, 10) || 0 })} />
                      </div>
                      <div className="space-y-2">
                        <Label>Fournisseur</Label>
                        <Input value={orderFormData.supplier} onChange={(event) => setOrderFormData({ ...orderFormData, supplier: event.target.value })} />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label>Notes</Label>
                      <Textarea value={orderFormData.notes} onChange={(event) => setOrderFormData({ ...orderFormData, notes: event.target.value })} />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button variant="outline" onClick={() => setIsOrderDialogOpen(false)}>Annuler</Button>
                    <Button onClick={() => void handleOrderSubmit()}>{canApprovePurchase ? "Commander" : "Envoyer"}</Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>

          {activeSection === "overview" && <PharmacyDashboard />}

          {activeSection === "produits" && (
            <PharmacyCatalog
              currency={currency}
              canManage={canManageProducts}
              orderLabel={canApprovePurchase ? "Commander" : "Demander"}
              onOrder={askOrder}
              onChanged={loadPharmacy}
              initialCategory={categoryFilter}
            />
          )}

          {activeSection === "categories" && <PharmacyCategoriesPanel products={products} />}

          {activeSection === "stock" && (
            <PharmacyStockLotsPanel
              products={products}
              canView={permissions.includes("pharmacy.stock.view")}
            />
          )}

          {activeSection === "approvisionnement" && (
            <div className="space-y-4">
              {orders.length === 0 && <p className="text-sm text-muted-foreground">Aucune commande.</p>}
              {orders.map((order) => (
                <Card key={order.id} className="card-elevated">
                  <CardContent className="pt-6">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4">
                        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                          <Truck className="h-6 w-6 text-primary" />
                        </div>
                        <div>
                          <h3 className="font-semibold">{order.productName}</h3>
                          <p className="text-sm text-muted-foreground">{order.quantity} unités · {order.supplier || "Fournisseur non précisé"}</p>
                          <p className="text-xs text-muted-foreground">Commandé le {order.orderDate}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="font-semibold">{formatMoney(order.totalCost, currency)}</p>
                          {typeof order.receivedQuantity === "number" && <p className="text-xs text-muted-foreground">Reçu {order.receivedQuantity}/{order.quantity}</p>}
                          {getStatusBadge(order.status)}
                        </div>
                        {order.status !== "delivered" && order.status !== "cancelled" && (
                          <Select value={order.status} onValueChange={(value) => void handleOrderStatusChange(order.id, value as PharmacyOrder["status"])}>
                            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="pending">En attente</SelectItem>
                              <SelectItem value="confirmed">Confirmée</SelectItem>
                              <SelectItem value="partial">Réception partielle</SelectItem>
                              <SelectItem value="delivered">Livrée</SelectItem>
                              <SelectItem value="cancelled">Annulée</SelectItem>
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                    </div>
                    {order.notes && <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{order.notes}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {activeSection === "fournisseurs" && (
            <PharmacySuppliersPanel
              canView={permissions.includes("pharmacy.suppliers.view")}
              canManage={permissions.includes("pharmacy.suppliers.manage")}
            />
          )}

          {activeSection === "ventes" && (
            <PharmacyDesk products={products} currency={currency} permissions={permissions} onChanged={loadPharmacy} />
          )}

          {activeSection === "depenses" && (
            <PharmacyExpensesPanel
              currency={currency}
              canView={permissions.includes("pharmacy.expenses.view")}
              canSubmit={permissions.includes("pharmacy.expenses.submit")}
              canApprove={permissions.includes("pharmacy.expenses.approve")}
              canPay={permissions.includes("pharmacy.expenses.pay")}
            />
          )}

          {activeSection === "budget" && (
            <PharmacyBudgetPanel
              currency={currency}
              canView={permissions.includes("pharmacy.budget.view")}
              canManage={permissions.includes("pharmacy.budget.manage")}
            />
          )}

          {activeSection === "rapports" && <PharmacyReportsPanel />}
        </main>
      </div>
    </div>
  );
}
