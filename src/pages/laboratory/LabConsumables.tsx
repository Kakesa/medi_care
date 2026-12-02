import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Package, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import {
  labConsumableService,
  type LabConsumable,
  type LabConsumableAlert,
  type LabConsumableMovement,
  type LabConsumableRecipe,
  type LabConsumableReport,
  type LabConsumableRequest,
} from "@/services/labConsumableService";

const emptyForm = {
  name: "",
  code: "",
  category: "Bandelettes",
  description: "",
  unit: "pièce",
  usageUnit: "pièce",
  minStock: 10,
  maxStock: 0,
  supplier: "",
};

export default function LabConsumables() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "HOSPITAL_ADMIN";
  const [items, setItems] = useState<LabConsumable[]>([]);
  const [alerts, setAlerts] = useState<LabConsumableAlert[]>([]);
  const [movements, setMovements] = useState<LabConsumableMovement[]>([]);
  const [recipes, setRecipes] = useState<LabConsumableRecipe[]>([]);
  const [requests, setRequests] = useState<LabConsumableRequest[]>([]);
  const [report, setReport] = useState<LabConsumableReport | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [permissions, setPermissions] = useState({
    canManage: false,
    canReceive: false,
    canAssociate: false,
    canAdjust: false,
    canValidateAdjustment: false,
    canRequestRestock: false,
    canSubmitInventory: false,
    canViewReports: false,
    canReportWaste: false,
  });
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState<LabConsumable | null>(null);
  const [recipeOpen, setRecipeOpen] = useState(false);
  const [wasteOpen, setWasteOpen] = useState(false);
  const [restockOpen, setRestockOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [receive, setReceive] = useState({
    quantity: 100,
    lotNumber: "",
    expiresAt: "",
    supplierName: "",
    receiptDocument: "",
  });
  const [recipeForm, setRecipeForm] = useState({
    examName: "",
    productId: "",
    quantityPerExam: 1,
  });
  const [wasteForm, setWasteForm] = useState({
    productId: "",
    quantity: 1,
    reason: "",
  });
  const [restockForm, setRestockForm] = useState({ productId: "", requestedQty: 50, reason: "" });
  const [inventoryForm, setInventoryForm] = useState({ productId: "", countedQty: 0, reason: "" });

  const load = async () => {
    setLoading(true);
    try {
      const meta = await labConsumableService.meta();
      const [list, alertRows, movementRows, recipeRows, requestRows] = await Promise.all([
        labConsumableService.list(),
        labConsumableService.alerts(),
        labConsumableService.movements({ limit: 50 }),
        labConsumableService.recipes(),
        labConsumableService.requests(),
      ]);
      setCategories(meta.categories);
      setPermissions(meta.permissions);
      setItems(list);
      setAlerts(alertRows);
      setMovements(movementRows);
      setRecipes(recipeRows);
      setRequests(requestRows);
      if (meta.permissions.canViewReports) {
        setReport(await labConsumableService.reports());
      } else {
        setReport(null);
      }
    } catch (error) {
      toast({ variant: "destructive", title: "Consommables indisponibles", description: apiMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const lowCount = useMemo(
    () => alerts.filter((row) => row.type === "low_stock" || row.type === "out_of_stock").length,
    [alerts],
  );

  const saveProduct = async () => {
    try {
      await labConsumableService.create({
        ...form,
        minStock: Number(form.minStock) || 0,
        maxStock: Number(form.maxStock) || 0,
      });
      setFormOpen(false);
      setForm(emptyForm);
      toast({ title: "Consommable créé" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Création impossible", description: apiMessage(error) });
    }
  };

  const saveReceive = async () => {
    if (!receiveOpen) return;
    try {
      await labConsumableService.receive(receiveOpen.id, {
        quantity: Number(receive.quantity),
        lotNumber: receive.lotNumber,
        expiresAt: receive.expiresAt || undefined,
        supplierName: receive.supplierName || undefined,
        receiptDocument: receive.receiptDocument || undefined,
      });
      setReceiveOpen(null);
      toast({ title: "Réception enregistrée" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Réception refusée", description: apiMessage(error) });
    }
  };

  const saveRecipe = async () => {
    try {
      await labConsumableService.upsertRecipe({
        examName: recipeForm.examName,
        lines: [{
          productId: recipeForm.productId,
          quantityPerExam: Number(recipeForm.quantityPerExam) || 1,
        }],
      });
      setRecipeOpen(false);
      toast({ title: "Association enregistrée" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Association impossible", description: apiMessage(error) });
    }
  };

  const saveWaste = async () => {
    try {
      await labConsumableService.reportWaste({
        productId: wasteForm.productId,
        quantity: Number(wasteForm.quantity) || 1,
        reason: wasteForm.reason,
      });
      setWasteOpen(false);
      toast({ title: "Perte signalée" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Signalement refusé", description: apiMessage(error) });
    }
  };

  const saveRestock = async () => {
    try {
      await labConsumableService.requestRestock({
        reason: restockForm.reason || undefined,
        lines: [{ productId: restockForm.productId, requestedQty: Number(restockForm.requestedQty) || 1 }],
      });
      setRestockOpen(false);
      toast({ title: "Demande de réapprovisionnement envoyée" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Demande refusée", description: apiMessage(error) });
    }
  };

  const saveInventory = async () => {
    try {
      await labConsumableService.submitInventory({
        reason: inventoryForm.reason || undefined,
        lines: [{ productId: inventoryForm.productId, countedQty: Number(inventoryForm.countedQty) || 0 }],
      });
      setInventoryOpen(false);
      toast({ title: "Inventaire soumis à validation" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Inventaire refusé", description: apiMessage(error) });
    }
  };

  const decideRequest = async (id: string, decision: "approved" | "rejected") => {
    try {
      await labConsumableService.decideRequest(id, {
        decision,
        comment: decision === "approved" ? "Validé par l'administrateur" : "Refusé",
      });
      toast({ title: decision === "approved" ? "Demande validée" : "Demande refusée" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Décision impossible", description: apiMessage(error) });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Consommables laboratoire</h1>
          <p className="mt-1 text-muted-foreground">
            {isAdmin
              ? "Catalogue, lots, associations aux examens et stock."
              : "Consultation du stock, alertes et signalement de pertes."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-2 h-4 w-4" /> Actualiser
          </Button>
          {permissions.canRequestRestock && (
            <Button type="button" variant="outline" size="sm" onClick={() => setRestockOpen(true)}>
              Demander réappro
            </Button>
          )}
          {permissions.canSubmitInventory && (
            <Button type="button" variant="outline" size="sm" onClick={() => setInventoryOpen(true)}>
              Soumettre inventaire
            </Button>
          )}
          {permissions.canReportWaste && (
            <Button type="button" variant="outline" size="sm" onClick={() => setWasteOpen(true)}>
              Signaler une perte
            </Button>
          )}
          {permissions.canAssociate && (
            <Button type="button" variant="outline" size="sm" onClick={() => setRecipeOpen(true)}>
              Associer à un examen
            </Button>
          )}
          {permissions.canManage && (
            <Button type="button" size="sm" onClick={() => setFormOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Nouveau consommable
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <p className="text-muted-foreground">Chargement…</p>
      ) : (
        <Tabs defaultValue="stock">
          <TabsList>
            <TabsTrigger value="stock">Stock ({items.length})</TabsTrigger>
            <TabsTrigger value="alerts">Alertes ({alerts.length}{lowCount ? ` · ${lowCount} critiques` : ""})</TabsTrigger>
            <TabsTrigger value="recipes">Associations ({recipes.length})</TabsTrigger>
            <TabsTrigger value="requests">Demandes ({requests.filter((row) => row.status === "pending").length})</TabsTrigger>
            {permissions.canViewReports && <TabsTrigger value="reports">Rapports</TabsTrigger>}
            <TabsTrigger value="movements">Mouvements</TabsTrigger>
          </TabsList>

          <TabsContent value="stock" className="mt-4 space-y-3">
            {items.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucun consommable.</CardContent></Card>
            ) : items.map((item) => (
              <Card key={item.id} className="card-elevated">
                <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div>
                    <p className="font-medium">{item.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {item.category}
                      {item.code ? ` · ${item.code}` : ""}
                      {" · "}{item.quantity} {item.unit}
                      {" · seuil "}{item.minStock}
                    </p>
                    {item.lots && item.lots.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Lots : {item.lots.map((lot) => `${lot.lotNumber} (${lot.quantityRemaining})`).join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={item.quantity <= 0 ? "destructive" : item.quantity <= item.minStock ? "secondary" : "default"}>
                      {item.status}
                    </Badge>
                    {permissions.canReceive && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setReceiveOpen(item);
                          setReceive({
                            quantity: 100,
                            lotNumber: "",
                            expiresAt: "",
                            supplierName: item.supplier || "",
                            receiptDocument: "",
                          });
                        }}
                      >
                        Réception
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="alerts" className="mt-4 space-y-2">
            {alerts.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucune alerte.</CardContent></Card>
            ) : alerts.map((alert, index) => (
              <Card key={`${alert.productId}-${alert.type}-${index}`}>
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" />
                  <div>
                    <p className="font-medium">{alert.productName}</p>
                    <p className="text-sm text-muted-foreground">{alert.message}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="recipes" className="mt-4 space-y-2">
            {recipes.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucune association examen ↔ consommable.</CardContent></Card>
            ) : recipes.map((recipe) => (
              <Card key={recipe.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{recipe.examName}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-1 text-sm text-muted-foreground">
                  {recipe.lines.map((line) => {
                    const product = items.find((item) => item.id === line.productId);
                    return (
                      <p key={line.id || `${line.productId}-${line.quantityPerExam}`}>
                        {product?.name || line.productId} · {line.quantityPerExam} {line.unit}
                      </p>
                    );
                  })}
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          <TabsContent value="requests" className="mt-4 space-y-2">
            {requests.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucune demande.</CardContent></Card>
            ) : requests.map((request) => (
              <Card key={request.id}>
                <CardContent className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium">
                        {request.kind === "inventory" ? "Inventaire" : "Réapprovisionnement"} · {request.submittedByName}
                      </p>
                      <p className="text-sm text-muted-foreground">{request.reason}</p>
                      {request.lines.map((line) => (
                        <p key={line.id || `${line.productId}-${line.requestedQty}-${line.countedQty}`} className="text-sm text-muted-foreground">
                          {line.productName}
                          {request.kind === "restock"
                            ? ` · demandé ${line.requestedQty} ${line.unit}`
                            : ` · théorique ${line.theoreticalQty} / compté ${line.countedQty} (écart ${line.variance ?? 0})`}
                        </p>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={request.status === "pending" ? "secondary" : request.status === "rejected" ? "destructive" : "default"}>
                        {request.status}
                      </Badge>
                      {permissions.canValidateAdjustment && request.status === "pending" && (
                        <>
                          <Button type="button" size="sm" onClick={() => void decideRequest(request.id, "approved")}>Valider</Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => void decideRequest(request.id, "rejected")}>Refuser</Button>
                        </>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </TabsContent>

          {permissions.canViewReports && (
            <TabsContent value="reports" className="mt-4 space-y-3">
              {!report ? (
                <Card><CardContent className="py-10 text-center text-muted-foreground">Rapport indisponible.</CardContent></Card>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Unités consommées</p><p className="text-2xl font-semibold">{report.totals.consumedUnits}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Examens</p><p className="text-2xl font-semibold">{report.totals.examsWithConsumption}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Ruptures</p><p className="text-2xl font-semibold">{report.outOfStock.length}</p></CardContent></Card>
                    <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Demandes en attente</p><p className="text-2xl font-semibold">{report.totals.pendingRequests}</p></CardContent></Card>
                  </div>
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-base">Produits les plus utilisés</CardTitle></CardHeader>
                    <CardContent className="space-y-1 text-sm">
                      {report.topUsed.length === 0 ? <p className="text-muted-foreground">Aucune consommation.</p> : report.topUsed.map((row) => (
                        <p key={row.productId}>{row.productName} · {row.quantity}</p>
                      ))}
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader className="pb-2"><CardTitle className="text-base">Lots bientôt périmés</CardTitle></CardHeader>
                    <CardContent className="space-y-1 text-sm">
                      {report.expiring.length === 0 ? <p className="text-muted-foreground">Aucun.</p> : report.expiring.map((row) => (
                        <p key={`${row.productId}-${row.lotNumber}`}>{row.productName} · {row.lotNumber} · {row.quantityRemaining}</p>
                      ))}
                    </CardContent>
                  </Card>
                </>
              )}
            </TabsContent>
          )}

          <TabsContent value="movements" className="mt-4 space-y-2">
            {movements.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucun mouvement.</CardContent></Card>
            ) : movements.map((row) => (
              <Card key={row.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                  <div>
                    <p className="font-medium">{row.productName}</p>
                    <p className="text-muted-foreground">
                      {row.type} · {row.direction === "in" ? "+" : "−"}{row.quantity} {row.unit}
                      {row.reason ? ` · ${row.reason}` : ""}
                    </p>
                  </div>
                  <p className="text-muted-foreground">
                    {new Date(row.occurredAt).toLocaleString("fr-FR")}
                  </p>
                </CardContent>
              </Card>
            ))}
          </TabsContent>
        </Tabs>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Nouveau consommable</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div><Label>Nom</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>Code</Label><Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div>
              <Label>Catégorie</Label>
              <Select value={form.category} onValueChange={(value) => setForm({ ...form, category: value })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(categories.length ? categories : [form.category]).map((category) => (
                    <SelectItem key={category} value={category}>{category}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Unité stock</Label><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
              <div><Label>Unité usage</Label><Input value={form.usageUnit} onChange={(e) => setForm({ ...form, usageUnit: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label>Stock min</Label><Input type="number" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: Number(e.target.value) })} /></div>
              <div><Label>Stock max</Label><Input type="number" value={form.maxStock} onChange={(e) => setForm({ ...form, maxStock: Number(e.target.value) })} /></div>
            </div>
            <div><Label>Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveProduct()}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiveOpen)} onOpenChange={(open) => !open && setReceiveOpen(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Réception — {receiveOpen?.name}</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div><Label>Quantité</Label><Input type="number" value={receive.quantity} onChange={(e) => setReceive({ ...receive, quantity: Number(e.target.value) })} /></div>
            <div><Label>N° de lot</Label><Input value={receive.lotNumber} onChange={(e) => setReceive({ ...receive, lotNumber: e.target.value })} /></div>
            <div><Label>Péremption</Label><Input type="date" value={receive.expiresAt} onChange={(e) => setReceive({ ...receive, expiresAt: e.target.value })} /></div>
            <div><Label>Fournisseur</Label><Input value={receive.supplierName} onChange={(e) => setReceive({ ...receive, supplierName: e.target.value })} /></div>
            <div><Label>Réf. BL / facture</Label><Input value={receive.receiptDocument} onChange={(e) => setReceive({ ...receive, receiptDocument: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveReceive()}>Valider la réception</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={recipeOpen} onOpenChange={setRecipeOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Associer un consommable à un examen</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div><Label>Nom exact de l'examen</Label><Input value={recipeForm.examName} onChange={(e) => setRecipeForm({ ...recipeForm, examName: e.target.value })} placeholder="Test de grossesse" /></div>
            <div>
              <Label>Consommable</Label>
              <Select value={recipeForm.productId} onValueChange={(value) => setRecipeForm({ ...recipeForm, productId: value })}>
                <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Quantité par examen</Label><Input type="number" min={1} value={recipeForm.quantityPerExam} onChange={(e) => setRecipeForm({ ...recipeForm, quantityPerExam: Number(e.target.value) })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveRecipe()}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={wasteOpen} onOpenChange={setWasteOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Signaler une perte / matériel défectueux</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Consommable</Label>
              <Select value={wasteForm.productId} onValueChange={(value) => setWasteForm({ ...wasteForm, productId: value })}>
                <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Quantité</Label><Input type="number" min={1} value={wasteForm.quantity} onChange={(e) => setWasteForm({ ...wasteForm, quantity: Number(e.target.value) })} /></div>
            <div><Label>Motif</Label><Textarea value={wasteForm.reason} onChange={(e) => setWasteForm({ ...wasteForm, reason: e.target.value })} placeholder="Cassette défectueuse, test invalide…" /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveWaste()}>
              <Package className="mr-2 h-4 w-4" /> Enregistrer la perte
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={restockOpen} onOpenChange={setRestockOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Demande de réapprovisionnement</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Consommable</Label>
              <Select value={restockForm.productId} onValueChange={(value) => setRestockForm({ ...restockForm, productId: value })}>
                <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Quantité demandée</Label><Input type="number" min={1} value={restockForm.requestedQty} onChange={(e) => setRestockForm({ ...restockForm, requestedQty: Number(e.target.value) })} /></div>
            <div><Label>Motif</Label><Textarea value={restockForm.reason} onChange={(e) => setRestockForm({ ...restockForm, reason: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveRestock()}>Envoyer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={inventoryOpen} onOpenChange={setInventoryOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Soumettre un inventaire</DialogTitle></DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Consommable</Label>
              <Select value={inventoryForm.productId} onValueChange={(value) => setInventoryForm({ ...inventoryForm, productId: value })}>
                <SelectTrigger><SelectValue placeholder="Choisir…" /></SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Quantité comptée</Label><Input type="number" min={0} value={inventoryForm.countedQty} onChange={(e) => setInventoryForm({ ...inventoryForm, countedQty: Number(e.target.value) })} /></div>
            <div><Label>Commentaire</Label><Textarea value={inventoryForm.reason} onChange={(e) => setInventoryForm({ ...inventoryForm, reason: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveInventory()}>Soumettre à l'admin</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
