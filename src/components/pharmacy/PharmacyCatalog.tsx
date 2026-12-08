import { useEffect, useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Download, Edit, FileText, MapPin, Package,
  Plus, Printer, Search, Trash2, Upload,
} from "lucide-react";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { pharmacyCategories } from "@/data/mockData";
import { pharmacyService, type PharmacyStockSheet } from "@/services/pharmacyService";
import type { PharmacyProduct } from "@/types";
import { apiMessage } from "@/lib/apiError";
import { formatMoney } from "@/lib/money";
import { labelLotStatus } from "@/lib/statusLabels";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const emptyForm = {
  name: "",
  genericName: "",
  sku: "",
  barcode: "",
  category: "",
  dosage: "",
  form: "",
  packaging: "",
  quantity: 0,
  minStock: 0,
  maxStock: 0,
  alertStock: 0,
  unit: "",
  storageUnit: "",
  saleUnit: "",
  unitFactor: 1,
  price: 0,
  purchasePrice: 0,
  location: "",
  description: "",
  supplier: "",
  expiryDate: "",
};

function statusLabel(status: string) {
  if (status === "in_stock") return "En stock";
  if (status === "low_stock") return "Stock bas";
  if (status === "out_of_stock") return "Rupture";
  return status;
}

function escapeHtml(value: string) {
  return value.split("&").join("&amp;").split("<").join("&lt;").split(">").join("&gt;");
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value.slice(0, 10);
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Kinshasa", day: "2-digit", month: "2-digit", year: "numeric",
  }).format(date);
}

function statusTone(status: string) {
  if (status === "out_of_stock") return "destructive" as const;
  if (status === "low_stock") return "secondary" as const;
  return "default" as const;
}

function printSheet(sheet: PharmacyStockSheet, currency: string) {
  const product = sheet.product;
  const popup = window.open("", "_blank", "noopener,noreferrer,width=960,height=720");
  if (!popup) {
    toast.error("Autorisez les fenêtres pour imprimer la fiche");
    return;
  }
  const lotRows = (sheet.lots || []).map((lot) => `<tr>
    <td>${escapeHtml(lot.lotNumber)}</td>
    <td>${escapeHtml(lot.supplierName || "—")}</td>
    <td class="num">${lot.quantityRemaining}/${lot.quantityReceived}</td>
    <td>${escapeHtml(formatDate(lot.expiresAt))}</td>
    <td>${escapeHtml(labelLotStatus(lot.status))}</td>
  </tr>`).join("");
  const rows = sheet.lines.map((line) => `<tr>
    <td>${escapeHtml(formatDate(line.date))}</td>
    <td>${escapeHtml(line.reference)}</td>
    <td>${escapeHtml(line.lotNumber)}</td>
    <td>${escapeHtml(line.origin || line.destination)}</td>
    <td class="num in">${line.quantityIn || ""}</td>
    <td class="num">${line.quantityIn ? escapeHtml(formatMoney(line.unitCost, currency)) : ""}</td>
    <td>${escapeHtml(formatDate(line.expiresAt))}</td>
    <td class="num out">${line.quantityOut || ""}</td>
    <td class="num strong">${line.remaining}</td>
  </tr>`).join("");
  popup.document.write(`<!DOCTYPE html><html lang="fr"><head><title>Fiche de stock — ${escapeHtml(product.name)}</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: Inter, Arial, sans-serif; color: #0f172a; margin: 20px; background: #fff; }
      .sheet { border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; }
      .header { display: flex; justify-content: space-between; gap: 16px; align-items: flex-start; margin-bottom: 18px; }
      .eyebrow { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #64748b; margin: 0 0 4px; }
      .title { margin: 0; font-size: 22px; font-weight: 700; }
      .sub { margin: 6px 0 0; color: #64748b; font-size: 13px; }
      .badge { display: inline-block; border: 1px solid #cbd5e1; border-radius: 999px; padding: 4px 10px; font-size: 12px; }
      .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
      .metric { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
      .metric .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; }
      .metric .value { margin-top: 4px; font-size: 18px; font-weight: 700; }
      .meta { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
      .meta td { border: 1px solid #e2e8f0; padding: 8px 10px; vertical-align: top; }
      .meta .label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; display: block; margin-bottom: 2px; }
      .meta .value { font-weight: 600; font-size: 13px; }
      h2 { font-size: 13px; margin: 0 0 8px; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
      table.moves, table.lots { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 14px; }
      table.moves th, table.moves td, table.lots th, table.lots td { border: 1px solid #e2e8f0; padding: 7px 8px; text-align: left; }
      table.moves th, table.lots th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
      .num { text-align: right; font-variant-numeric: tabular-nums; }
      .in { color: #047857; font-weight: 600; }
      .out { color: #b91c1c; font-weight: 600; }
      .strong { font-weight: 700; }
      @media print { body { margin: 0; } .sheet { border: none; border-radius: 0; padding: 0; } }
    </style></head><body>
    <div class="sheet">
      <div class="header">
        <div>
          <p class="eyebrow">Pharmacie · Fiche de stock</p>
          <h1 class="title">${escapeHtml(product.name)}</h1>
          <p class="sub">${escapeHtml([product.genericName, product.dosage, product.form].filter(Boolean).join(" · ") || "Produit pharmaceutique")}</p>
        </div>
        <span class="badge">${escapeHtml(statusLabel(product.status))}</span>
      </div>
      <div class="metrics">
        <div class="metric"><div class="label">Stock actuel</div><div class="value">${product.quantity} ${escapeHtml(product.unit || "")}</div></div>
        <div class="metric"><div class="label">Minimum</div><div class="value">${product.minStock}</div></div>
        <div class="metric"><div class="label">Maximum</div><div class="value">${product.maxStock || "—"}</div></div>
        <div class="metric"><div class="label">Alerte</div><div class="value">${product.alertStock || product.minStock}</div></div>
      </div>
      <table class="meta">
        <tr>
          <td><span class="label">Code</span><span class="value">${escapeHtml(product.sku || "—")}</span></td>
          <td><span class="label">Catégorie</span><span class="value">${escapeHtml(product.category || "—")}</span></td>
          <td><span class="label">Emplacement</span><span class="value">${escapeHtml(product.location || "—")}</span></td>
          <td><span class="label">Unité</span><span class="value">${escapeHtml(product.unit || "—")}</span></td>
        </tr>
        <tr>
          <td><span class="label">Conditionnement</span><span class="value">${escapeHtml(product.packaging || "—")}</span></td>
          <td><span class="label">Fournisseur</span><span class="value">${escapeHtml(product.supplier || "—")}</span></td>
          <td><span class="label">Prix d'achat</span><span class="value">${escapeHtml(formatMoney(product.purchasePrice || 0, currency))}</span></td>
          <td><span class="label">Prix de vente</span><span class="value">${escapeHtml(formatMoney(product.price || 0, currency))}</span></td>
        </tr>
      </table>
      <h2>Lots disponibles</h2>
      <table class="lots"><thead><tr><th>N° lot</th><th>Fournisseur</th><th>Reste / reçu</th><th>Péremption</th><th>Statut</th></tr></thead>
      <tbody>${lotRows || "<tr><td colspan='5'>Aucun lot</td></tr>"}</tbody></table>
      <h2>Mouvements</h2>
      <table class="moves"><thead><tr>
        <th>Date</th><th>Référence</th><th>N° lot</th><th>Provenance / destination</th>
        <th>Entrée</th><th>Prix de revient</th><th>Péremption</th><th>Sortie</th><th>Reste</th>
      </tr></thead><tbody>${rows || "<tr><td colspan='9'>Aucun mouvement</td></tr>"}</tbody></table>
    </div>
    </body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
}

function parseCsv(text: string) {
  const rows: string[][] = [];
  let cell = "";
  let row: string[] = [];
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quoted) {
      if (char === '"') {
        if (source[index + 1] === '"') { cell += '"'; index += 1; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows.filter((line) => line.some((value) => value.trim()));
  if (!header) return [];
  return body.map((columns) => Object.fromEntries(header.map((key, index) => [key.trim(), columns[index]?.trim() || ""])));
}

interface PharmacyCatalogProps {
  currency: string;
  canManage: boolean;
  orderLabel: string;
  onOrder: (product: PharmacyProduct) => void;
  onChanged: () => void;
  initialCategory?: string;
}

export function PharmacyCatalog({ currency, canManage, orderLabel, onOrder, onChanged, initialCategory }: PharmacyCatalogProps) {
  const [rows, setRows] = useState<PharmacyProduct[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebouncedValue(searchInput.trim(), 250);
  const [category, setCategory] = useState(initialCategory || "all");
  const [status, setStatus] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PharmacyProduct | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [sheet, setSheet] = useState<PharmacyStockSheet | null>(null);

  const load = async () => {
    try {
      const result = await pharmacyService.getProducts({
        page,
        limit: 8,
        search: search || undefined,
        category: category === "all" ? undefined : category,
        status: status === "all" ? undefined : status,
      });
      setRows(result.data);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  useEffect(() => {
    setPage(1);
  }, [search, category, status]);

  useEffect(() => {
    void load();
  }, [page, search, category, status]);

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
      setPage(1);
    }
  }, [initialCategory]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };

  const openEdit = (product: PharmacyProduct) => {
    setEditing(product);
    setForm({
      name: product.name,
      genericName: product.genericName || "",
      sku: product.sku || "",
      barcode: product.barcode || "",
      category: product.category,
      dosage: product.dosage || "",
      form: product.form || "",
      packaging: product.packaging || "",
      quantity: product.quantity,
      minStock: product.minStock,
      maxStock: product.maxStock || 0,
      alertStock: product.alertStock || 0,
      unit: product.unit,
      storageUnit: product.storageUnit || "",
      saleUnit: product.saleUnit || "",
      unitFactor: product.unitFactor || 1,
      price: product.price,
      purchasePrice: product.purchasePrice || 0,
      location: product.location || "",
      description: product.description || "",
      supplier: product.supplier,
      expiryDate: product.expiryDate || "",
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.name || !form.category || !form.unit) {
      toast.error("Nom, catégorie et unité sont requis");
      return;
    }
    const payload = {
      ...form,
      quantity: editing ? editing.quantity : form.quantity,
      expiryDate: form.expiryDate || undefined,
      supplier: form.supplier,
    };
    try {
      if (editing) {
        await pharmacyService.updateProduct(editing.id, payload);
        toast.success("Produit modifié");
      } else {
        await pharmacyService.createProduct(payload);
        toast.success("Produit ajouté");
      }
      setFormOpen(false);
      await load();
      onChanged();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const archive = async (id: string) => {
    try {
      await pharmacyService.deleteProduct(id);
      toast.success("Produit archivé");
      await load();
      onChanged();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const openSheet = async (id: string) => {
    try {
      setSheet(await pharmacyService.getStockSheet(id));
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const download = async () => {
    try {
      const file = await pharmacyService.exportProducts({
        search: search || undefined,
        category: category === "all" ? undefined : category,
        status: status === "all" ? undefined : status,
      });
      const blob = new Blob([file.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const importFile = async (file: File) => {
    const parsed = parseCsv(await file.text());
    const rows = parsed.map((line) => ({
      name: line.nom || line.name || "",
      genericName: line.generique || "",
      sku: line.code || "",
      barcode: line.codeBarres || "",
      category: line.categorie || "",
      dosage: line.dosage || "",
      form: line.forme || "",
      packaging: line.conditionnement || "",
      unit: line.unite || "",
      storageUnit: line.uniteAchat || "",
      saleUnit: line.uniteDelivrance || "",
      unitFactor: Number(String(line.conversion || "1").replace(",", ".")) || 1,
      purchasePrice: Number(String(line.prixAchat || "0").replace(",", ".")) || 0,
      price: Number(String(line.prixVente || "0").replace(",", ".")) || 0,
      quantity: Number(line.quantite || 0) || 0,
      minStock: Number(line.stockMin || 0) || 0,
      maxStock: Number(line.stockMax || 0) || 0,
      alertStock: Number(line.seuilAlerte || 0) || 0,
      location: line.emplacement || "",
      description: line.description || "",
      supplier: line.fournisseur || "",
    })).filter((line) => line.name);
    if (!rows.length) {
      toast.error("Le fichier ne contient aucun produit");
      return;
    }
    try {
      const result = await pharmacyService.importProducts(rows);
      toast.success(`${result.created} produit(s) importé(s)`);
      if (result.errors.length) toast.error(result.errors.map((error) => `Ligne ${error.row} : ${error.message}`).join(" · "));
      await load();
      onChanged();
    } catch (error) {
      toast.error(apiMessage(error));
    }
  };

  const set = (patch: Partial<typeof emptyForm>) => setForm((current) => ({ ...current, ...patch }));
  const categories = pharmacyCategories.includes(form.category) || !form.category
    ? pharmacyCategories
    : [form.category, ...pharmacyCategories];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Nom, DCI, code ou code-barres"
            className="pl-10"
            aria-label="Rechercher un produit"
          />
        </div>
        <Select value={category} onValueChange={(value) => { setCategory(value); setPage(1); }}>
          <SelectTrigger className="w-full lg:w-44"><SelectValue placeholder="Catégorie" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes les catégories</SelectItem>
            {pharmacyCategories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
          <SelectTrigger className="w-full lg:w-40"><SelectValue placeholder="Statut" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tous les statuts</SelectItem>
            <SelectItem value="in_stock">En stock</SelectItem>
            <SelectItem value="low_stock">Stock bas</SelectItem>
            <SelectItem value="out_of_stock">Rupture</SelectItem>
          </SelectContent>
        </Select>
        <Button type="button" variant="outline" onClick={() => void download()}><Download className="mr-1 h-4 w-4" />Exporter</Button>
        {canManage && (
          <label className="inline-flex">
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }} />
            <span className="inline-flex h-10 cursor-pointer items-center rounded-md border px-3 text-sm"><Upload className="mr-1 h-4 w-4" />Importer</span>
          </label>
        )}
        {canManage && <Button onClick={openCreate}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>}
      </div>

      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produit</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead>Seuil</TableHead>
              <TableHead>Prix</TableHead>
              <TableHead>Statut</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow><TableCell colSpan={7} className="text-muted-foreground">Aucun produit pour ces filtres.</TableCell></TableRow>
            )}
            {rows.map((product) => (
              <TableRow key={product.id}>
                <TableCell>
                  <button type="button" className="text-left" onClick={() => void openSheet(product.id)}>
                    <p className="font-medium hover:underline">{product.name}</p>
                    <p className="text-xs text-muted-foreground">{product.genericName || product.category}{product.dosage ? ` · ${product.dosage}` : ""}</p>
                  </button>
                </TableCell>
                <TableCell>{product.sku || "—"}</TableCell>
                <TableCell>{product.quantity} {product.unit}</TableCell>
                <TableCell>{product.alertStock || product.minStock}</TableCell>
                <TableCell>{formatMoney(product.price, product.currency || currency)}</TableCell>
                <TableCell><Badge variant={product.status === "out_of_stock" ? "destructive" : product.status === "low_stock" ? "secondary" : "default"}>{statusLabel(product.status)}</Badge></TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="outline" size="sm" onClick={() => void openSheet(product.id)}>
                      <FileText className="mr-1 h-4 w-4" />
                      Fiche
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => onOrder(product)}>{orderLabel}</Button>
                    {canManage && <Button variant="ghost" size="sm" onClick={() => openEdit(product)}><Edit className="h-4 w-4" /></Button>}
                    {canManage && (
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="ghost" size="sm" className="text-destructive"><Trash2 className="h-4 w-4" /></Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Archiver {product.name} ?</AlertDialogTitle>
                            <AlertDialogDescription>Le produit disparaît du catalogue. L’historique des mouvements reste conservé.</AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Annuler</AlertDialogCancel>
                            <AlertDialogAction onClick={() => void archive(product.id)}>Archiver</AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{total} produit(s)</span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Précédent</Button>
          <span className="self-center">{page} / {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Suivant</Button>
        </div>
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? "Modifier le produit" : "Ajouter un produit"}</DialogTitle>
            <DialogDescription>Le stock change uniquement par un mouvement. La quantité d’ouverture crée le premier lot.</DialogDescription>
          </DialogHeader>
          <div className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
            <div className="space-y-1 sm:col-span-2"><Label>Nom commercial</Label><Input value={form.name} onChange={(event) => set({ name: event.target.value })} /></div>
            <div className="space-y-1"><Label>Dénomination générique</Label><Input value={form.genericName} onChange={(event) => set({ genericName: event.target.value })} /></div>
            <div className="space-y-1"><Label>Code</Label><Input value={form.sku} onChange={(event) => set({ sku: event.target.value })} /></div>
            <div className="space-y-1"><Label>Code-barres</Label><Input value={form.barcode} onChange={(event) => set({ barcode: event.target.value })} /></div>
            <div className="space-y-1">
              <Label>Catégorie</Label>
              <Select value={form.category} onValueChange={(value) => set({ category: value })}>
                <SelectTrigger><SelectValue placeholder="Catégorie" /></SelectTrigger>
                <SelectContent>{categories.map((item) => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1"><Label>Dosage</Label><Input value={form.dosage} onChange={(event) => set({ dosage: event.target.value })} /></div>
            <div className="space-y-1"><Label>Forme</Label><Input value={form.form} onChange={(event) => set({ form: event.target.value })} placeholder="Comprimé, sirop…" /></div>
            <div className="space-y-1"><Label>Conditionnement</Label><Input value={form.packaging} onChange={(event) => set({ packaging: event.target.value })} /></div>
            <div className="space-y-1"><Label>Unité</Label><Input value={form.unit} onChange={(event) => set({ unit: event.target.value })} /></div>
            <div className="space-y-1"><Label>Unité d’achat</Label><Input value={form.storageUnit} onChange={(event) => set({ storageUnit: event.target.value })} /></div>
            <div className="space-y-1"><Label>Unité de délivrance</Label><Input value={form.saleUnit} onChange={(event) => set({ saleUnit: event.target.value })} /></div>
            <div className="space-y-1"><Label>Conversion (1 achat = N délivrances)</Label><Input type="number" min="0" step="0.01" value={form.unitFactor} onChange={(event) => set({ unitFactor: Number(event.target.value) || 1 })} /></div>
            <div className="space-y-1"><Label>Prix d’achat ({currency})</Label><Input type="number" min="0" step="0.01" value={form.purchasePrice} onChange={(event) => set({ purchasePrice: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Prix de vente ({currency})</Label><Input type="number" min="0" step="0.01" value={form.price} onChange={(event) => set({ price: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>{editing ? "Stock actuel" : "Quantité d’ouverture"}</Label><Input type="number" min="0" disabled={Boolean(editing)} value={form.quantity} onChange={(event) => set({ quantity: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Stock minimum</Label><Input type="number" min="0" value={form.minStock} onChange={(event) => set({ minStock: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Stock maximum</Label><Input type="number" min="0" value={form.maxStock} onChange={(event) => set({ maxStock: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Seuil d’alerte</Label><Input type="number" min="0" value={form.alertStock} onChange={(event) => set({ alertStock: Number(event.target.value) || 0 })} /></div>
            <div className="space-y-1"><Label>Emplacement</Label><Input value={form.location} onChange={(event) => set({ location: event.target.value })} /></div>
            <div className="space-y-1"><Label>Fournisseur</Label><Input value={form.supplier} onChange={(event) => set({ supplier: event.target.value })} /></div>
            <div className="space-y-1"><Label>Péremption du lot d’ouverture</Label><Input type="date" value={form.expiryDate} onChange={(event) => set({ expiryDate: event.target.value })} /></div>
            <div className="space-y-1 sm:col-span-2"><Label>Description</Label><Textarea value={form.description} onChange={(event) => set({ description: event.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFormOpen(false)}>Annuler</Button>
            <Button onClick={() => void save()}>{editing ? "Enregistrer" : "Ajouter"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(sheet)} onOpenChange={(open) => { if (!open) setSheet(null); }}>
        <DialogContent className="max-h-[92vh] max-w-6xl gap-0 overflow-hidden p-0">
          {sheet && (
            <>
              <div className="border-b border-border/70 bg-gradient-to-br from-primary/[0.08] via-background to-background px-5 py-5 sm:px-6">
                <DialogHeader className="space-y-3 text-left">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-primary">
                        Pharmacie · Fiche de stock
                      </p>
                      <DialogTitle className="text-2xl font-semibold tracking-tight">
                        {sheet.product.name}
                      </DialogTitle>
                      <DialogDescription className="text-sm">
                        {[sheet.product.genericName, sheet.product.dosage, sheet.product.form]
                          .filter(Boolean)
                          .join(" · ") || "Identité, lots et historique des mouvements"}
                      </DialogDescription>
                    </div>
                    <Badge variant={statusTone(sheet.product.status)} className="shrink-0">
                      {statusLabel(sheet.product.status)}
                    </Badge>
                  </div>
                </DialogHeader>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Stock actuel", value: `${sheet.product.quantity} ${sheet.product.unit}`, tone: "primary" },
                    { label: "Minimum", value: String(sheet.product.minStock), tone: "muted" },
                    { label: "Maximum", value: sheet.product.maxStock ? String(sheet.product.maxStock) : "—", tone: "muted" },
                    { label: "Seuil d’alerte", value: String(sheet.product.alertStock || sheet.product.minStock), tone: "warning" },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className={cn(
                        "rounded-2xl border px-4 py-3",
                        metric.tone === "primary" && "border-primary/20 bg-background/90",
                        metric.tone === "warning" && "border-warning/30 bg-warning/5",
                        metric.tone === "muted" && "border-border/70 bg-background/80",
                      )}
                    >
                      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{metric.label}</p>
                      <p className="mt-1 text-xl font-semibold tabular-nums tracking-tight">{metric.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="max-h-[calc(92vh-14rem)] space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
                <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Code", value: sheet.product.sku || "—", icon: FileText },
                    { label: "Catégorie", value: sheet.product.category || "—", icon: Package },
                    { label: "Emplacement", value: sheet.product.location || "—", icon: MapPin },
                    { label: "Conditionnement", value: sheet.product.packaging || "—", icon: Package },
                    { label: "Unité", value: sheet.product.unit || "—" },
                    { label: "Fournisseur", value: sheet.product.supplier || "—" },
                    { label: "Prix d’achat", value: formatMoney(sheet.product.purchasePrice || 0, currency) },
                    { label: "Prix de vente", value: formatMoney(sheet.product.price || 0, currency) },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-border/70 bg-card px-3.5 py-3">
                      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                        {item.icon ? <item.icon className="h-3.5 w-3.5" /> : null}
                        {item.label}
                      </div>
                      <p className="mt-1 truncate text-sm font-medium">{item.value}</p>
                    </div>
                  ))}
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold tracking-tight">Lots disponibles</h3>
                    <span className="text-xs text-muted-foreground">{sheet.lots?.length || 0} lot(s)</span>
                  </div>
                  {!sheet.lots?.length ? (
                    <div className="rounded-2xl border border-dashed border-border/80 bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
                      Aucun lot enregistré pour ce produit.
                    </div>
                  ) : (
                    <div className="grid gap-3 md:grid-cols-2">
                      {sheet.lots.map((lot) => (
                        <div key={lot.id} className="rounded-2xl border border-border/70 bg-card p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="font-medium">Lot {lot.lotNumber}</p>
                              <p className="mt-0.5 text-sm text-muted-foreground">
                                {lot.supplierName || "Fournisseur non précisé"}
                              </p>
                            </div>
                            <Badge variant={lot.status === "expired" || lot.status === "blocked" ? "destructive" : "secondary"}>
                              {labelLotStatus(lot.status)}
                            </Badge>
                          </div>
                          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                            <div className="rounded-xl bg-muted/40 px-3 py-2">
                              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Reste</p>
                              <p className="font-semibold tabular-nums">{lot.quantityRemaining}/{lot.quantityReceived}</p>
                            </div>
                            <div className="rounded-xl bg-muted/40 px-3 py-2">
                              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Péremption</p>
                              <p className="font-semibold">{formatDate(lot.expiresAt) || "—"}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold tracking-tight">Historique des mouvements</h3>
                    <span className="text-xs text-muted-foreground">{sheet.lines.length} ligne(s)</span>
                  </div>
                  <div className="overflow-hidden rounded-2xl border border-border/70">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/40 hover:bg-muted/40">
                          <TableHead>Date</TableHead>
                          <TableHead>Référence</TableHead>
                          <TableHead>N° lot</TableHead>
                          <TableHead>Provenance / destination</TableHead>
                          <TableHead className="text-right">Entrée</TableHead>
                          <TableHead className="text-right">Prix de revient</TableHead>
                          <TableHead>Péremption</TableHead>
                          <TableHead className="text-right">Sortie</TableHead>
                          <TableHead className="text-right">Reste</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sheet.lines.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                              Aucun mouvement enregistré.
                            </TableCell>
                          </TableRow>
                        )}
                        {sheet.lines.map((line, index) => (
                          <TableRow key={`${line.reference}-${index}`}>
                            <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(line.date)}</TableCell>
                            <TableCell className="max-w-[9rem] truncate font-medium">{line.reference}</TableCell>
                            <TableCell>{line.lotNumber || "—"}</TableCell>
                            <TableCell className="max-w-[12rem] truncate text-muted-foreground">
                              {line.origin || line.destination || "—"}
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.quantityIn ? (
                                <span className="inline-flex items-center justify-end gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                                  <ArrowDownLeft className="h-3.5 w-3.5" />
                                  {line.quantityIn}
                                </span>
                              ) : ""}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">
                              {line.quantityIn ? formatMoney(line.unitCost, currency) : ""}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{formatDate(line.expiresAt) || "—"}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              {line.quantityOut ? (
                                <span className="inline-flex items-center justify-end gap-1 font-semibold text-rose-600 dark:text-rose-400">
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                  {line.quantityOut}
                                </span>
                              ) : ""}
                            </TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">{line.remaining}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </section>
              </div>

              <DialogFooter className="border-t border-border/70 bg-background px-5 py-4 sm:px-6">
                <Button variant="outline" onClick={() => setSheet(null)}>Fermer</Button>
                <Button onClick={() => printSheet(sheet, currency)}>
                  <Printer className="mr-2 h-4 w-4" /> Imprimer
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
