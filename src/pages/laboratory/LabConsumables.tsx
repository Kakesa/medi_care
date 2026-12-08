import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Package, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import { labelProductStatus, labelRequestStatus } from "@/lib/statusLabels";
import {
  labConsumableService,
  type LabConsumable,
  type LabConsumableAlert,
  type LabConsumableMovement,
  type LabConsumableRecipe,
  type LabConsumableReport,
  type LabConsumableRequest,
} from "@/services/labConsumableService";
import { formatReference, labProtocolService, type LabExamProtocol } from "@/services/labProtocolService";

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
  temperatureMin: "",
  temperatureMax: "",
  lightSensitive: false,
  humidityNote: "",
  storageInstructions: "",
};

export default function LabConsumables() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "HOSPITAL_ADMIN";
  const [items, setItems] = useState<LabConsumable[]>([]);
  const [alerts, setAlerts] = useState<LabConsumableAlert[]>([]);
  const [movements, setMovements] = useState<LabConsumableMovement[]>([]);
  const [recipes, setRecipes] = useState<LabConsumableRecipe[]>([]);
  const [protocols, setProtocols] = useState<LabExamProtocol[]>([]);
  const [protocolEdit, setProtocolEdit] = useState<LabExamProtocol | null>(null);
  const [savingProtocol, setSavingProtocol] = useState(false);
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
  const [detailOpen, setDetailOpen] = useState<LabConsumable | null>(null);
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
    requestId: "",
  });
  const pendingReceptions = useMemo(
    () => requests.filter((row) => row.kind === "restock" && row.status === "approved"),
    [requests],
  );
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
      const [list, alertRows, movementRows, recipeRows, requestRows, protocolRows] = await Promise.all([
        labConsumableService.list(),
        labConsumableService.alerts(),
        labConsumableService.movements({ limit: 50 }),
        labConsumableService.recipes(),
        labConsumableService.requests(),
        labProtocolService.list(),
      ]);
      setCategories(meta.categories);
      setPermissions(meta.permissions);
      setItems(list);
      setAlerts(alertRows);
      setMovements(movementRows);
      setRecipes(recipeRows);
      setProtocols(protocolRows);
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
        name: form.name,
        code: form.code || undefined,
        category: form.category,
        description: form.description || undefined,
        unit: form.unit,
        usageUnit: form.usageUnit || undefined,
        supplier: form.supplier || undefined,
        minStock: Number(form.minStock) || 0,
        maxStock: Number(form.maxStock) || 0,
        conservation: {
          ...(form.temperatureMin !== "" ? { temperatureMin: Number(form.temperatureMin) } : {}),
          ...(form.temperatureMax !== "" ? { temperatureMax: Number(form.temperatureMax) } : {}),
          temperatureUnit: "C",
          lightSensitive: form.lightSensitive,
          humidityNote: form.humidityNote || undefined,
          storageInstructions: form.storageInstructions || undefined,
        },
      });
      setFormOpen(false);
      setForm(emptyForm);
      toast({ title: "Consommable créé" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Création impossible", description: apiMessage(error) });
    }
  };

  const openDetail = async (item: LabConsumable) => {
    try {
      const detail = await labConsumableService.get(item.id);
      setDetailOpen(detail);
    } catch (error) {
      toast({ variant: "destructive", title: "Détail indisponible", description: apiMessage(error) });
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
        requestId: receive.requestId || undefined,
      });
      setReceiveOpen(null);
      toast({ title: receive.requestId ? "Réception liée à la commande" : "Réception enregistrée" });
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

  const saveProtocol = async () => {
    if (!protocolEdit) return;
    setSavingProtocol(true);
    try {
      await labProtocolService.updateParameters(protocolEdit.id, protocolEdit.parameters);
      setProtocolEdit(null);
      toast({ title: "Paramètres enregistrés" });
      await load();
    } catch (error) {
      toast({ variant: "destructive", title: "Enregistrement impossible", description: apiMessage(error) });
    } finally {
      setSavingProtocol(false);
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
            <TabsTrigger value="protocols">Paramètres ({protocols.length})</TabsTrigger>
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
                    {item.conservation && (item.conservation.temperatureMin != null || item.conservation.temperatureMax != null || item.conservation.lightSensitive) && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Conservation
                        {item.conservation.temperatureMin != null || item.conservation.temperatureMax != null
                          ? ` · ${item.conservation.temperatureMin ?? "?"}–${item.conservation.temperatureMax ?? "?"}°${item.conservation.temperatureUnit || "C"}`
                          : ""}
                        {item.conservation.lightSensitive ? " · photosensible" : ""}
                      </p>
                    )}
                    {item.lots && item.lots.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Lots : {item.lots.map((lot) => `${lot.lotNumber} (${lot.quantityRemaining})`).join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={item.quantity <= 0 ? "destructive" : item.quantity <= item.minStock ? "secondary" : "default"}>
                      {labelProductStatus(item.status)}
                    </Badge>
                    <Button type="button" size="sm" variant="outline" onClick={() => void openDetail(item)}>
                      Détail
                    </Button>
                    {permissions.canReceive && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          const linked = pendingReceptions.find((req) =>
                            req.lines.some((line) => line.productId === item.id),
                          );
                          const requested = linked?.lines.find((line) => line.productId === item.id)?.requestedQty;
                          setReceiveOpen(item);
                          setReceive({
                            quantity: requested || 100,
                            lotNumber: "",
                            expiresAt: "",
                            supplierName: item.supplier || "",
                            receiptDocument: "",
                            requestId: linked?.id || "",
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
              <Card key={`${alert.productId}-${alert.type}-${alert.requestId || ""}-${index}`}>
                <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className={`mt-0.5 h-4 w-4 ${alert.type === "reception_pending" ? "text-sky-600" : "text-amber-600"}`} />
                    <div>
                      <p className="font-medium">{alert.productName}</p>
                      <p className="text-sm text-muted-foreground">{alert.message}</p>
                      <p className="mt-1 text-xs uppercase tracking-wide text-muted-foreground">{alert.type}</p>
                    </div>
                  </div>
                  {permissions.canReceive && alert.type === "reception_pending" && alert.productId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const item = items.find((row) => row.id === alert.productId);
                        if (!item) return;
                        const linked = pendingReceptions.find((req) => req.id === alert.requestId);
                        const requested = linked?.lines.find((line) => line.productId === item.id)?.requestedQty;
                        setReceiveOpen(item);
                        setReceive({
                          quantity: requested || 100,
                          lotNumber: "",
                          expiresAt: "",
                          supplierName: item.supplier || "",
                          receiptDocument: "",
                          requestId: alert.requestId || "",
                        });
                      }}
                    >
                      Réceptionner
                    </Button>
                  )}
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

          <TabsContent value="protocols" className="mt-4 space-y-2">
            {protocols.length === 0 ? (
              <Card><CardContent className="py-10 text-center text-muted-foreground">Aucun paramètre d'examen.</CardContent></Card>
            ) : Object.entries(
              protocols.reduce<Record<string, LabExamProtocol[]>>((groups, protocol) => {
                (groups[protocol.category] ||= []).push(protocol);
                return groups;
              }, {}),
            ).map(([category, rows]) => (
              <Card key={category}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{category}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {rows.map((protocol) => (
                    <div key={protocol.id} className="flex flex-col gap-2 rounded-lg border border-border/70 p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="font-medium">{protocol.examName}</p>
                        <p className="text-sm text-muted-foreground">
                          {protocol.parameters.length} paramètre(s)
                          {protocol.parameters.some((parameter) => parameter.references.some((ref) => ref.min != null || ref.max != null || ref.expected))
                            ? " · valeurs de référence configurées"
                            : " · sans valeur de référence"}
                        </p>
                      </div>
                      {isAdmin ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => setProtocolEdit(structuredClone(protocol))}>
                          Modifier
                        </Button>
                      ) : null}
                    </div>
                  ))}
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
                        {labelRequestStatus(request.status)}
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
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">
                        Consommation par lot ({report.totals.lotsConsumed ?? report.consumptionByLot?.length ?? 0})
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 text-sm">
                      {!report.consumptionByLot?.length ? (
                        <p className="text-muted-foreground">Aucune consommation par lot sur la période.</p>
                      ) : report.consumptionByLot.map((row) => (
                        <div key={`${row.productId}-${row.lotId || row.lotNumber}`} className="rounded-md border p-2">
                          <p className="font-medium">{row.productName} · lot {row.lotNumber}</p>
                          <p className="text-muted-foreground">
                            Consommé {row.quantity}
                            {" · "}{row.movementCount} mouvement(s)
                            {" · "}{row.examCount} examen(s)
                            {row.quantityRemaining != null ? ` · reste ${row.quantityRemaining}` : ""}
                            {row.byReason?.length
                              ? ` · ${row.byReason.map((r) => `${r.reason} ${r.quantity}`).join(", ")}`
                              : ""}
                          </p>
                        </div>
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
                  {(report.totals.receptionPending ?? 0) > 0 && (
                    <Card>
                      <CardContent className="p-4 text-sm text-muted-foreground">
                        {report.totals.receptionPending} réception(s) fournisseur en attente après approbation.
                      </CardContent>
                    </Card>
                  )}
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
                      {row.lotNumber ? ` · lot ${row.lotNumber}` : ""}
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
          <DialogHeader>
            <DialogTitle>Nouveau consommable</DialogTitle>
            <DialogDescription>Créer un article du catalogue laboratoire (unités, seuils et conservation).</DialogDescription>
          </DialogHeader>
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
            <div className="grid grid-cols-2 gap-2">
              <div><Label>T° min (°C)</Label><Input type="number" value={form.temperatureMin} onChange={(e) => setForm({ ...form, temperatureMin: e.target.value })} placeholder="2" /></div>
              <div><Label>T° max (°C)</Label><Input type="number" value={form.temperatureMax} onChange={(e) => setForm({ ...form, temperatureMax: e.target.value })} placeholder="8" /></div>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.lightSensitive}
                onChange={(e) => setForm({ ...form, lightSensitive: e.target.checked })}
              />
              Photosensible
            </label>
            <div><Label>Humidité / remarque</Label><Input value={form.humidityNote} onChange={(e) => setForm({ ...form, humidityNote: e.target.value })} /></div>
            <div><Label>Instructions de conservation</Label><Textarea value={form.storageInstructions} onChange={(e) => setForm({ ...form, storageInstructions: e.target.value })} placeholder="Conserver au réfrigérateur, ne pas congeler…" /></div>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void saveProduct()}>Enregistrer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(detailOpen)} onOpenChange={(open) => !open && setDetailOpen(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detailOpen?.name || "Détail consommable"}</DialogTitle>
            <DialogDescription>Conservation, lots et historique des modifications catalogue.</DialogDescription>
          </DialogHeader>
          {detailOpen && (
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-muted-foreground">
                  {detailOpen.category}
                  {detailOpen.code ? ` · ${detailOpen.code}` : ""}
                  {" · "}{detailOpen.quantity} {detailOpen.unit}
                </p>
                {detailOpen.description && <p className="mt-1">{detailOpen.description}</p>}
              </div>
              <div className="rounded-md border p-3">
                <p className="mb-1 font-medium">Conservation</p>
                <p className="text-muted-foreground">
                  {(detailOpen.conservation?.temperatureMin != null || detailOpen.conservation?.temperatureMax != null)
                    ? `${detailOpen.conservation?.temperatureMin ?? "?"}–${detailOpen.conservation?.temperatureMax ?? "?"}°${detailOpen.conservation?.temperatureUnit || "C"}`
                    : "Température non renseignée"}
                  {detailOpen.conservation?.lightSensitive ? " · photosensible" : ""}
                </p>
                {detailOpen.conservation?.humidityNote && (
                  <p className="text-muted-foreground">Humidité : {detailOpen.conservation.humidityNote}</p>
                )}
                {detailOpen.conservation?.storageInstructions && (
                  <p className="mt-1">{detailOpen.conservation.storageInstructions}</p>
                )}
              </div>
              <div>
                <p className="mb-2 font-medium">Historique catalogue</p>
                {!detailOpen.catalogHistory?.length ? (
                  <p className="text-muted-foreground">Aucun historique.</p>
                ) : (
                  <div className="space-y-2">
                    {detailOpen.catalogHistory.map((entry, index) => (
                      <div key={`${entry.at}-${entry.action}-${index}`} className="rounded-md border p-2">
                        <p className="font-medium">{entry.action} · {entry.userName || "—"}</p>
                        <p className="text-xs text-muted-foreground">
                          {entry.at ? new Date(entry.at).toLocaleString("fr-FR") : ""}
                          {entry.detail ? ` · ${entry.detail}` : ""}
                        </p>
                        {entry.changes?.length > 0 && (
                          <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
                            {entry.changes.map((change) => (
                              <li key={`${change.field}-${index}`}>
                                {change.field}: {JSON.stringify(change.from)} → {JSON.stringify(change.to)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiveOpen)} onOpenChange={(open) => !open && setReceiveOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Réception — {receiveOpen?.name}</DialogTitle>
            <DialogDescription>Enregistrer une entrée de stock avec lot et date de péremption.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            {pendingReceptions.filter((req) => req.lines.some((line) => line.productId === receiveOpen?.id)).length > 0 && (
              <div>
                <Label>Commande fournisseur (réappro approuvé)</Label>
                <Select
                  value={receive.requestId || "none"}
                  onValueChange={(value) => {
                    if (value === "none") {
                      setReceive({ ...receive, requestId: "" });
                      return;
                    }
                    const linked = pendingReceptions.find((req) => req.id === value);
                    const qty = linked?.lines.find((line) => line.productId === receiveOpen?.id)?.requestedQty;
                    setReceive({
                      ...receive,
                      requestId: value,
                      quantity: qty || receive.quantity,
                    });
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Aucune" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sans lier une commande</SelectItem>
                    {pendingReceptions
                      .filter((req) => req.lines.some((line) => line.productId === receiveOpen?.id))
                      .map((req) => (
                        <SelectItem key={req.id} value={req.id}>
                          {req.submittedByName} · {req.lines.find((line) => line.productId === receiveOpen?.id)?.requestedQty} {req.lines[0]?.unit}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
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
          <DialogHeader>
            <DialogTitle>Associer un consommable à un examen</DialogTitle>
            <DialogDescription>Définir la quantité consommée automatiquement à chaque réalisation.</DialogDescription>
          </DialogHeader>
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
          <DialogHeader>
            <DialogTitle>Signaler une perte / matériel défectueux</DialogTitle>
            <DialogDescription>Déduire du stock un consommable perdu, endommagé ou invalide.</DialogDescription>
          </DialogHeader>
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
          <DialogHeader>
            <DialogTitle>Demande de réapprovisionnement</DialogTitle>
            <DialogDescription>Envoyer une demande à l’administrateur pour une commande fournisseur.</DialogDescription>
          </DialogHeader>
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
          <DialogHeader>
            <DialogTitle>Soumettre un inventaire</DialogTitle>
            <DialogDescription>Soumettre un comptage physique ; la correction du stock reste réservée à l’admin.</DialogDescription>
          </DialogHeader>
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

      <Dialog open={!!protocolEdit} onOpenChange={(open) => { if (!savingProtocol && !open) setProtocolEdit(null); }}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{protocolEdit?.examName}</DialogTitle>
            <DialogDescription>
              Ajustez les unités et valeurs de référence. Laissez vides les plages non validées par le laboratoire.
            </DialogDescription>
          </DialogHeader>
          {protocolEdit ? (
            <div className="space-y-4">
              {protocolEdit.parameters.map((parameter, parameterIndex) => (
                <div key={parameter.key} className="space-y-3 rounded-lg border border-border p-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label>Paramètre</Label>
                      <Input value={parameter.name} onChange={(event) => setProtocolEdit({
                        ...protocolEdit,
                        parameters: protocolEdit.parameters.map((item, index) => index === parameterIndex ? { ...item, name: event.target.value } : item),
                      })} />
                    </div>
                    <div>
                      <Label>Unité</Label>
                      <Input value={parameter.unit} onChange={(event) => setProtocolEdit({
                        ...protocolEdit,
                        parameters: protocolEdit.parameters.map((item, index) => index === parameterIndex ? { ...item, unit: event.target.value } : item),
                      })} />
                    </div>
                  </div>
                  {(parameter.references.length ? parameter.references : [{ sex: 'all', ageMin: null, ageMax: null, min: null, max: null, expected: '', label: '' }]).map((ref, refIndex) => (
                    <div key={`${parameter.key}-ref-${refIndex}`} className="grid gap-2 rounded-md bg-muted/40 p-3 sm:grid-cols-4">
                      <div className="sm:col-span-4 text-xs text-muted-foreground">
                        {formatReference(ref) || 'Valeur de référence'}
                      </div>
                      <div>
                        <Label>Min</Label>
                        <Input
                          type="number"
                          step="any"
                          value={ref.min ?? ''}
                          onChange={(event) => {
                            const value = event.target.value === '' ? null : Number(event.target.value);
                            setProtocolEdit({
                              ...protocolEdit,
                              parameters: protocolEdit.parameters.map((item, index) => {
                                if (index !== parameterIndex) return item;
                                const references = [...(item.references.length ? item.references : [{ sex: 'all' as const, ageMin: null, ageMax: null, min: null, max: null, expected: '', label: '' }])];
                                references[refIndex] = { ...references[refIndex], min: value };
                                return { ...item, references };
                              }),
                            });
                          }}
                        />
                      </div>
                      <div>
                        <Label>Max</Label>
                        <Input
                          type="number"
                          step="any"
                          value={ref.max ?? ''}
                          onChange={(event) => {
                            const value = event.target.value === '' ? null : Number(event.target.value);
                            setProtocolEdit({
                              ...protocolEdit,
                              parameters: protocolEdit.parameters.map((item, index) => {
                                if (index !== parameterIndex) return item;
                                const references = [...(item.references.length ? item.references : [{ sex: 'all' as const, ageMin: null, ageMax: null, min: null, max: null, expected: '', label: '' }])];
                                references[refIndex] = { ...references[refIndex], max: value };
                                return { ...item, references };
                              }),
                            });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Label>Attendu / libellé</Label>
                        <Input
                          value={ref.expected || ref.label}
                          onChange={(event) => {
                            setProtocolEdit({
                              ...protocolEdit,
                              parameters: protocolEdit.parameters.map((item, index) => {
                                if (index !== parameterIndex) return item;
                                const references = [...(item.references.length ? item.references : [{ sex: 'all' as const, ageMin: null, ageMax: null, min: null, max: null, expected: '', label: '' }])];
                                references[refIndex] = { ...references[refIndex], expected: event.target.value, label: references[refIndex].label || '' };
                                return { ...item, references };
                              }),
                            });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={savingProtocol} onClick={() => setProtocolEdit(null)}>Annuler</Button>
            <Button type="button" disabled={savingProtocol} onClick={() => void saveProtocol()}>
              {savingProtocol ? "Enregistrement..." : "Enregistrer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
