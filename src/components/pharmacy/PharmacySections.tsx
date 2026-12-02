import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pharmacyCategories } from "@/data/mockData";
import { apiMessage } from "@/lib/apiError";
import { formatMoney } from "@/lib/money";
import {
  pharmacyService,
  type PharmacyBudget,
  type PharmacyExpense,
  type PharmacyLot,
  type PharmacySupplier,
} from "@/services/pharmacyService";
import type { PharmacyProduct } from "@/types";
import { toast } from "sonner";
import { CashflowJournal } from "@/pages/Accounting";
import { PharmacyDashboard } from "@/components/pharmacy/PharmacyDashboard";

function expiryLabel(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return date.toLocaleDateString("fr-FR");
}

export function PharmacyCategoriesPanel({ products }: { products: PharmacyProduct[] }) {
  const rows = useMemo(() => {
    const map = new Map<string, { name: string; total: number; available: number; low: number; out: number }>();
    for (const name of pharmacyCategories) {
      map.set(name, { name, total: 0, available: 0, low: 0, out: 0 });
    }
    for (const product of products) {
      const key = product.category || "Autres";
      const entry = map.get(key) || { name: key, total: 0, available: 0, low: 0, out: 0 };
      entry.total += 1;
      if (product.status === "out_of_stock" || product.quantity <= 0) entry.out += 1;
      else if (product.status === "low_stock" || product.quantity <= product.minStock) entry.low += 1;
      else entry.available += 1;
      map.set(key, entry);
    }
    return [...map.values()].filter((row) => row.total > 0).sort((a, b) => b.total - a.total);
  }, [products]);

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Répartition du catalogue par catégorie. Cliquez sur une catégorie pour ouvrir les produits filtrés.
      </p>
      {rows.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Aucune catégorie utilisée.</CardContent></Card>
      ) : rows.map((row) => (
        <Card key={row.name} className="card-elevated">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{row.name}</p>
              <p className="text-sm text-muted-foreground">
                {row.total} produit{row.total > 1 ? "s" : ""} · {row.available} dispo · {row.low} bas · {row.out} rupture
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link to={`/dashboard/pharmacy/produits?category=${encodeURIComponent(row.name)}`}>Voir les produits</Link>
            </Button>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function PharmacyStockLotsPanel({
  products,
  canView,
}: {
  products: PharmacyProduct[];
  canView: boolean;
}) {
  const [lots, setLots] = useState<PharmacyLot[]>([]);
  const [loading, setLoading] = useState(true);
  const names = useMemo(() => new Map(products.map((row) => [row.id, row.name])), [products]);

  useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    void pharmacyService.getLots()
      .then(setLots)
      .catch((error) => toast.error(apiMessage(error)))
      .finally(() => setLoading(false));
  }, [canView]);

  if (!canView) {
    return <p className="text-sm text-muted-foreground">Permission insuffisante pour consulter les lots.</p>;
  }
  if (loading) return <p className="text-sm text-muted-foreground">Chargement des lots…</p>;

  return (
    <div className="space-y-3">
      {lots.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Aucun lot enregistré.</CardContent></Card>
      ) : lots.map((lot) => (
        <Card key={lot.id} className="card-elevated">
          <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{names.get(lot.productId) || lot.productId}</p>
              <p className="text-sm text-muted-foreground">
                Lot {lot.lotNumber} · reste {lot.quantityRemaining}/{lot.quantityReceived}
                {lot.supplierName ? ` · ${lot.supplierName}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">Péremption {expiryLabel(lot.expiresAt)}</p>
            </div>
            <Badge variant={lot.status === "expired" || lot.status === "blocked" ? "destructive" : "secondary"}>
              {lot.status}
            </Badge>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function PharmacySuppliersPanel({ canView, canManage }: { canView: boolean; canManage: boolean }) {
  const [rows, setRows] = useState<PharmacySupplier[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [contactName, setContactName] = useState("");

  const load = async () => {
    try {
      setRows(await pharmacyService.getSuppliers());
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  useEffect(() => {
    if (canView) void load();
  }, [canView]);

  const create = async () => {
    if (!name.trim()) {
      toast.error("Nom du fournisseur requis");
      return;
    }
    try {
      await pharmacyService.createSupplier({
        name: name.trim(),
        phone: phone.trim() || undefined,
        contactName: contactName.trim() || undefined,
      });
      setName("");
      setPhone("");
      setContactName("");
      toast.success("Fournisseur créé");
      await load();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  if (!canView) {
    return <p className="text-sm text-muted-foreground">Permission insuffisante pour consulter les fournisseurs.</p>;
  }

  return (
    <div className="space-y-4">
      {canManage && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Nouveau fournisseur</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1"><Label>Nom</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Contact</Label><Input value={contactName} onChange={(e) => setContactName(e.target.value)} /></div>
            <div className="space-y-1"><Label>Téléphone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            <div className="sm:col-span-3">
              <Button type="button" onClick={() => void create()}>Enregistrer</Button>
            </div>
          </CardContent>
        </Card>
      )}
      {rows.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-muted-foreground">Aucun fournisseur.</CardContent></Card>
      ) : rows.map((row) => (
        <Card key={row.id}>
          <CardContent className="p-4">
            <p className="font-medium">{row.name}</p>
            <p className="text-sm text-muted-foreground">
              {[row.contactName, row.phone, row.email].filter(Boolean).join(" · ") || "Coordonnées non renseignées"}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function PharmacyExpensesPanel({
  currency,
  canView,
  canSubmit,
  canApprove,
  canPay,
}: {
  currency: string;
  canView: boolean;
  canSubmit: boolean;
  canApprove: boolean;
  canPay: boolean;
}) {
  const [rows, setRows] = useState<PharmacyExpense[]>([]);
  const [form, setForm] = useState({ category: "other", description: "", amount: 0 });

  const load = async () => {
    try {
      setRows(canView ? await pharmacyService.getExpenses() : await pharmacyService.getMyExpenses());
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  useEffect(() => {
    if (canView || canSubmit) void load();
  }, [canView, canSubmit]);

  const submit = async () => {
    if (!form.description.trim() || form.amount <= 0) {
      toast.error("Description et montant requis");
      return;
    }
    try {
      await pharmacyService.createExpense({
        category: form.category,
        description: form.description.trim(),
        amount: form.amount,
      });
      setForm({ category: "other", description: "", amount: 0 });
      toast.success("Dépense soumise");
      await load();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  if (!canView && !canSubmit) {
    return <p className="text-sm text-muted-foreground">Permission insuffisante pour les dépenses.</p>;
  }

  return (
    <div className="space-y-4">
      {canSubmit && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Soumettre une dépense</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label>Catégorie</Label>
              <Select value={form.category} onValueChange={(category) => setForm({ ...form, category })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="medicines">Médicaments</SelectItem>
                  <SelectItem value="consumables">Consommables</SelectItem>
                  <SelectItem value="delivery">Livraison</SelectItem>
                  <SelectItem value="handling">Manutention</SelectItem>
                  <SelectItem value="equipment">Équipement</SelectItem>
                  <SelectItem value="maintenance">Maintenance</SelectItem>
                  <SelectItem value="other">Autre</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Montant</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })} /></div>
            <div className="space-y-1 sm:col-span-3"><Label>Description</Label><Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
            <div><Button type="button" onClick={() => void submit()}>Envoyer</Button></div>
          </CardContent>
        </Card>
      )}
      {rows.map((row) => (
        <Card key={row.id}>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <p className="font-medium">{row.description}</p>
              <p className="text-sm text-muted-foreground">{row.category} · {formatMoney(row.amount, row.currency || currency)}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="secondary">{row.status}</Badge>
              {canApprove && row.status === "requested" && (
                <>
                  <Button size="sm" onClick={() => void pharmacyService.decideExpense(row.id, "approve").then(load)}>Approuver</Button>
                  <Button size="sm" variant="outline" onClick={() => void pharmacyService.decideExpense(row.id, "reject").then(load)}>Refuser</Button>
                </>
              )}
              {canPay && (row.status === "approved" || row.status === "committed") && (
                <Button size="sm" onClick={() => void pharmacyService.payExpense(row.id, "cash").then(load)}>Payer</Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function PharmacyBudgetPanel({
  currency,
  canView,
  canManage,
}: {
  currency: string;
  canView: boolean;
  canManage: boolean;
}) {
  const [rows, setRows] = useState<PharmacyBudget[]>([]);
  const [finance, setFinance] = useState<{ budgetAmount: number; remaining: number; alert: string; paid: number; engaged: number } | null>(null);
  const [form, setForm] = useState({
    category: "medicines",
    amount: 0,
    periodStart: new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10),
    periodEnd: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).toISOString().slice(0, 10),
  });

  const load = async () => {
    try {
      const [budgets, summary] = await Promise.all([
        pharmacyService.getBudgets(),
        pharmacyService.getFinance(),
      ]);
      setRows(budgets);
      setFinance(summary);
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  useEffect(() => {
    if (canView) void load();
  }, [canView]);

  const save = async () => {
    if (form.amount < 0 || !form.category) {
      toast.error("Catégorie et montant requis");
      return;
    }
    try {
      await pharmacyService.saveBudget({
        category: form.category,
        amount: form.amount,
        periodStart: form.periodStart,
        periodEnd: form.periodEnd,
      });
      toast.success("Budget enregistré");
      await load();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  if (!canView) {
    return <p className="text-sm text-muted-foreground">Permission insuffisante pour consulter le budget.</p>;
  }

  return (
    <div className="space-y-4">
      {finance && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Budget</p><p className="text-2xl font-semibold">{formatMoney(finance.budgetAmount, currency)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Restant</p><p className="text-2xl font-semibold">{formatMoney(finance.remaining, currency)}</p></CardContent></Card>
          <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">Engagé / payé</p><p className="text-2xl font-semibold">{formatMoney(finance.engaged, currency)} / {formatMoney(finance.paid, currency)}</p></CardContent></Card>
        </div>
      )}
      {canManage && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Définir un budget</CardTitle></CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1"><Label>Catégorie</Label><Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></div>
            <div className="space-y-1"><Label>Montant</Label><Input type="number" value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Début</Label><Input type="date" value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} /></div>
            <div className="space-y-1"><Label>Fin</Label><Input type="date" value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} /></div>
            <div><Button type="button" onClick={() => void save()}>Enregistrer</Button></div>
          </CardContent>
        </Card>
      )}
      {rows.map((row) => (
        <Card key={row.id}>
          <CardContent className="p-4">
            <p className="font-medium">{row.category} · {formatMoney(row.amount, row.currency || currency)}</p>
            <p className="text-sm text-muted-foreground">
              {expiryLabel(row.periodStart)} → {expiryLabel(row.periodEnd)}
              {row.department ? ` · ${row.department}` : ""}
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export function PharmacyReportsPanel() {
  return (
    <div className="space-y-6">
      <PharmacyDashboard />
      <CashflowJournal serviceLock="pharmacy" title="Journal de caisse pharmacie" />
    </div>
  );
}
