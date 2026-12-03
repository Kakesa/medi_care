import { useEffect, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, Clock, FlaskConical, Package, RotateCcw, Search, Send, XCircle, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import { cn } from "@/lib/utils";
import { labActionLabel, labOriginLabel, labService, labStatusLabels, type LabExam, type LabParameterResult, type LabStatus } from "@/services/labService";
import {
  labConsumableService,
  type LabConsumable,
  type LabConsumableRecipe,
} from "@/services/labConsumableService";
import { type LabExamProtocol, type LabProtocolParameter } from "@/services/labProtocolService";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const queues: Array<{ status: LabStatus; label: string; icon: LucideIcon }> = [
  { status: "EN_ATTENTE", label: "Payés — à réaliser", icon: Clock },
  { status: "EN_COURS", label: "En cours", icon: FlaskConical },
  { status: "EN_ATTENTE_VALIDATION", label: "À valider", icon: Send },
  { status: "CORRECTION_DEMANDEE", label: "Corrections", icon: RotateCcw },
  { status: "VALIDE", label: "Terminés", icon: CheckCircle2 },
  { status: "REJETE", label: "Rejetés", icon: XCircle },
];

const editable: LabStatus[] = ["EN_COURS", "BROUILLON", "CORRECTION_DEMANDEE", "REJETE"];

const tones: Record<LabStatus, string> = {
  EN_ATTENTE_PAIEMENT: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-200",
  EN_ATTENTE: "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100",
  EN_COURS: "border-sky-200 bg-sky-50 text-sky-950 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100",
  EN_ATTENTE_VALIDATION: "border-primary/25 bg-primary/10 text-primary",
  CORRECTION_DEMANDEE: "border-orange-200 bg-orange-50 text-orange-950 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-100",
  VALIDE: "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100",
  REJETE: "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-100",
  BROUILLON: "",
  ANNULE: "",
};

type StockState = "disponible" | "faible" | "insuffisant";

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "?";
}

function inQueue(row: LabExam, status: LabStatus) {
  return row.labStatus === status || (status === "EN_COURS" && row.labStatus === "BROUILLON");
}

function dayLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

function fullDateLabel(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

function readFile(file: File) {
  return new Promise<{ name: string; mimeType: string; data: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, mimeType: file.type, data: String(reader.result || "") });
    reader.onerror = () => reject(new Error("Fichier illisible"));
    reader.readAsDataURL(file);
  });
}

function stockState(available: number, needed: number, minStock: number): StockState {
  if (available < needed) return "insuffisant";
  if (available <= minStock) return "faible";
  return "disponible";
}

function stockBadge(state: StockState) {
  if (state === "insuffisant") return { label: "Insuffisant", variant: "destructive" as const };
  if (state === "faible") return { label: "Faible", variant: "secondary" as const };
  return { label: "Disponible", variant: "default" as const };
}

function patientSex(exam: LabExam | null): 'all' | 'M' | 'F' {
  const gender = exam?.patient?.gender?.toLowerCase() || '';
  if (gender.startsWith('m') || gender === 'homme' || gender === 'male') return 'M';
  if (gender.startsWith('f') || gender === 'femme' || gender === 'female') return 'F';
  return 'all';
}

function patientAgeYears(exam: LabExam | null) {
  const birth = exam?.patient?.dateOfBirth;
  if (!birth) return null;
  const date = new Date(`${birth}T12:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - date.getFullYear();
  const month = now.getMonth() - date.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < date.getDate())) age -= 1;
  return age;
}

function referencesForPatient(parameter: LabProtocolParameter, exam: LabExam | null) {
  const sex = patientSex(exam);
  const age = patientAgeYears(exam);
  return (parameter.references || []).filter((ref) => {
    if (ref.sex && ref.sex !== 'all' && sex !== 'all' && ref.sex !== sex) return false;
    if (age != null) {
      if (ref.ageMin != null && age < ref.ageMin) return false;
      if (ref.ageMax != null && age > ref.ageMax) return false;
    }
    return Boolean(
      ref.min != null
      || ref.max != null
      || ref.expected
      || ref.label
      || ref.sex === 'M'
      || ref.sex === 'F'
      || ref.ageMin != null
      || ref.ageMax != null
    );
  });
}

function withUnit(value: string, unit: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return unit ? `${trimmed} ${unit}` : trimmed;
}

function expectedValueLabel(parameter: LabProtocolParameter) {
  if (parameter.expectedResult?.trim()) return withUnit(parameter.expectedResult.trim(), parameter.unit || "");
  const expectedRef = (parameter.references || []).find((ref) => ref.expected?.trim());
  if (expectedRef?.expected?.trim()) return withUnit(expectedRef.expected.trim(), parameter.unit || "");
  return "";
}

function referenceValueLabel(parameter: LabProtocolParameter, exam: LabExam | null) {
  const refs = referencesForPatient(parameter, exam);
  if (!refs.length) return "";
  const primary = refs.find((ref) => ref.min != null || ref.max != null || ref.expected) || refs[0];
  const unit = parameter.unit || "";
  if (primary.min != null && primary.max != null) return withUnit(`${primary.min} – ${primary.max}`, unit);
  if (primary.min != null) return withUnit(`≥ ${primary.min}`, unit);
  if (primary.max != null) return withUnit(`≤ ${primary.max}`, unit);
  if (primary.expected?.trim()) return withUnit(primary.expected.trim(), unit);
  return "";
}

function buildParameterDraft(protocol: LabExamProtocol | null | undefined, existing?: LabParameterResult[]) {
  const byKey = new Map((existing || []).map((line) => [line.parameterKey, line]));
  return (protocol?.parameters || [])
    .filter((parameter) => parameter.active !== false)
    .map((parameter) => {
      const current = byKey.get(parameter.key);
      const refs = parameter.references || [];
      const primary = refs.find((ref) => ref.min != null || ref.max != null || ref.expected) || refs[0];
      return {
        parameterKey: parameter.key,
        parameterName: parameter.name,
        value: current?.value || '',
        unit: current?.unit || parameter.unit || '',
        referenceMin: current?.referenceMin ?? primary?.min ?? null,
        referenceMax: current?.referenceMax ?? primary?.max ?? null,
        referenceText: current?.referenceText || primary?.expected || '',
      } satisfies LabParameterResult;
    });
}

function DetailSection({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3 rounded-xl border border-border/80 bg-background p-3 sm:p-4", className)}>
      <h3 className="text-sm font-semibold tracking-tight text-foreground">{title}</h3>
      {children}
    </section>
  );
}

export default function LaborantinWorkspace() {
  const { toast } = useToast();
  const [rows, setRows] = useState<LabExam[]>([]);
  const [selected, setSelected] = useState<LabExam | null>(null);
  const [filter, setFilter] = useState<LabStatus>("EN_ATTENTE");
  const [filterChosen, setFilterChosen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState("");
  const [parameterValues, setParameterValues] = useState<LabParameterResult[]>([]);
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<Array<{ name: string; mimeType: string; data: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [recipes, setRecipes] = useState<LabConsumableRecipe[]>([]);
  const [consumables, setConsumables] = useState<LabConsumable[]>([]);

  const load = async () => {
    try {
      setRows(await labService.list());
    } catch (error) {
      toast({ variant: "destructive", title: "Laboratoire indisponible", description: apiMessage(error) });
    } finally {
      setLoading(false);
    }
  };

  const loadConsumableContext = async () => {
    try {
      const [recipeRows, productRows] = await Promise.all([
        labConsumableService.recipes(),
        labConsumableService.list({ active: "true" }),
      ]);
      setRecipes(recipeRows);
      setConsumables(productRows);
    } catch {
      setRecipes([]);
      setConsumables([]);
    }
  };

  useEffect(() => {
    void load();
    void loadConsumableContext();
  }, []);

  const counts = useMemo(() => {
    const next = {} as Record<LabStatus, number>;
    for (const queue of queues) next[queue.status] = rows.filter((row) => inQueue(row, queue.status)).length;
    return next;
  }, [rows]);

  useEffect(() => {
    if (loading || filterChosen) return;
    const preferred = (["EN_ATTENTE", "EN_COURS", "CORRECTION_DEMANDEE", "REJETE"] as LabStatus[]).find((status) => counts[status] > 0);
    if (preferred) setFilter(preferred);
  }, [loading, filterChosen, counts]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (!inQueue(row, filter)) return false;
      if (!term) return true;
      return row.name.toLowerCase().includes(term) || row.patientName.toLowerCase().includes(term);
    });
  }, [rows, filter, query]);

  const openExam = selected && visible.some((row) => row.id === selected.id) ? selected : null;

  const examMaterials = useMemo(() => {
    if (!openExam) return [];
    const recipe = recipes.find(
      (row) => row.active && row.examName.trim().toLocaleLowerCase("fr") === openExam.name.trim().toLocaleLowerCase("fr"),
    );
    if (!recipe) return [];
    return recipe.lines
      .filter((line) => line.active !== false)
      .map((line) => {
        const product = consumables.find((item) => item.id === line.productId);
        const needed = line.quantityPerExam;
        const available = product?.quantity ?? 0;
        const unit = line.unit || product?.usageUnit || product?.unit || "";
        const state = stockState(available, needed, product?.minStock ?? 0);
        return {
          key: line.id || `${line.productId}-${needed}`,
          name: product?.name || "Consommable",
          needed,
          available,
          unit,
          state,
        };
      });
  }, [openExam, recipes, consumables]);

  const hydrateExam = (exam: LabExam) => {
    setSelected(exam);
    setResults(exam.draftResults || "");
    setNotes(exam.technicalNotes || "");
    setFiles([]);
    setParameterValues(buildParameterDraft(exam.protocol, exam.draftParameterResults || exam.parameterResults));
  };

  const open = async (id: string) => {
    try {
      hydrateExam(await labService.get(id));
      void loadConsumableContext();
    } catch (error) {
      toast({ variant: "destructive", title: "Dossier indisponible", description: apiMessage(error) });
    }
  };

  const run = async (action: () => Promise<LabExam>, title: string) => {
    try {
      const exam = await action();
      hydrateExam(exam);
      const next = exam.labStatus === "BROUILLON" ? "EN_COURS" : exam.labStatus;
      if (queues.some((queue) => queue.status === next)) {
        setFilterChosen(true);
        setFilter(next);
      }
      await Promise.all([load(), loadConsumableContext()]);
      toast({ title });
    } catch (error) {
      toast({ variant: "destructive", title: "Action impossible", description: apiMessage(error) });
    }
  };

  const submitPayload = () => {
    const filled = parameterValues.filter((line) => line.value.trim());
    return {
      results: results.trim() || undefined,
      technicalNotes: notes,
      attachments: files,
      parameterResults: filled.length ? filled : undefined,
    };
  };

  const activeQueue = queues.find((queue) => queue.status === filter) ?? queues[0];
  const patientLabel = openExam
    ? [openExam.patient?.firstName, openExam.patient?.lastName].filter(Boolean).join(" ") || openExam.patientName
    : "";

  return (
    <div className="space-y-5">
      <div className="space-y-5 md:sticky md:top-16 md:z-20 md:-mx-6 md:border-b md:border-border/60 md:bg-background/95 md:px-6 md:pb-4 md:pt-1 md:backdrop-blur">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <FlaskConical className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight tracking-tight text-foreground md:text-3xl">Laboratoire</h1>
            <p className="mt-1 text-sm text-muted-foreground">Choisissez une étape, puis ouvrez le dossier pour saisir ou soumettre le résultat.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {queues.map((queue) => {
            const active = filter === queue.status;
            return (
              <button
                key={queue.status}
                type="button"
                onClick={() => { setFilterChosen(true); setFilter(queue.status); }}
                className={cn(
                  "rounded-2xl border p-3 text-left transition-shadow",
                  tones[queue.status],
                  active ? "shadow-md ring-2 ring-primary ring-offset-2 ring-offset-background" : "hover:shadow-sm",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium">{queue.label}</p>
                  <queue.icon className="h-4 w-4 shrink-0" />
                </div>
                <p className="mt-1 text-2xl font-bold tabular-nums">{counts[queue.status] ?? 0}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <Card>
          <CardHeader className="gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <activeQueue.icon className="h-4 w-4 text-primary" />
              {activeQueue.label}
            </CardTitle>
            <div className="relative w-full sm:max-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Patient ou examen" className="pl-9" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {loading ? <p className="py-6 text-sm text-muted-foreground">Chargement...</p> : visible.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">Aucun examen dans cette étape.</p>
            ) : visible.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => void open(row.id)}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors",
                  openExam?.id === row.id ? "border-primary bg-primary/5" : "border-transparent bg-muted/40 hover:bg-muted",
                )}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{initials(row.patientName)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{row.patientName}</span>
                  <span className="block truncate text-sm text-muted-foreground">{row.name}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{dayLabel(row.date)}</span>
              </button>
            ))}
          </CardContent>
        </Card>

        {openExam ? (
          <Card>
            <CardContent className="space-y-4 p-4">
              <DetailSection title="Examen à réaliser">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2">
                    <FlaskConical className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium">{openExam.name}</p>
                      <p className="text-sm text-muted-foreground">{patientLabel}</p>
                      {openExam.patient?.phone ? (
                        <p className="text-xs text-muted-foreground">{openExam.patient.phone}</p>
                      ) : null}
                    </div>
                  </div>
                  <Badge variant="secondary">{labStatusLabels[openExam.labStatus]}</Badge>
                </div>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted-foreground">Date de l'examen</dt>
                    <dd className="font-medium">{fullDateLabel(openExam.date)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Statut</dt>
                    <dd className="font-medium">{labStatusLabels[openExam.labStatus]}</dd>
                  </div>
                </dl>
                {openExam.category ? (
                  <p className="text-sm text-muted-foreground">Catégorie · {openExam.category}</p>
                ) : null}
                {labOriginLabel(openExam) !== "Aucune instruction" ? (
                  <p className="text-sm text-muted-foreground">Consigne · {labOriginLabel(openExam)}</p>
                ) : null}
                {openExam.patient?.allergies?.length ? (
                  <p className="text-sm text-destructive">Allergies : {openExam.patient.allergies.join(", ")}</p>
                ) : null}
                {openExam.history.length > 0 && (
                  <div className="space-y-1 rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                    {openExam.history.slice(-4).map((entry, index) => (
                      <p key={`${entry.action}-${index}`}>{entry.userName} · {labActionLabel(entry.action)}{entry.comment ? ` · ${entry.comment}` : ""}</p>
                    ))}
                  </div>
                )}
                {openExam.labStatus === "EN_ATTENTE" && (
                  <Button onClick={() => run(() => labService.start(openExam.id), "Examen en cours")}>Démarrer</Button>
                )}
              </DetailSection>

              <section className="space-y-3 rounded-xl border border-border/80 bg-background p-3 sm:p-4">
                <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
                  <div className="space-y-3">
                    <h3 className="text-sm font-semibold tracking-tight text-foreground">Résultat attendu</h3>
                    {(() => {
                      const parameters = (openExam.protocol?.parameters || []).filter((parameter) => parameter.active !== false);
                      const expectedRows = parameters
                        .map((parameter) => ({
                          key: parameter.key,
                          name: parameter.name,
                          expected: expectedValueLabel(parameter),
                        }))
                        .filter((row) => row.expected);
                      const canEdit = editable.includes(openExam.labStatus);
                      return (
                        <div className="space-y-3">
                          {openExam.protocol?.description ? (
                            <p className="text-sm text-muted-foreground">{openExam.protocol.description}</p>
                          ) : null}
                          {expectedRows.map((row) => (
                            <div key={row.key} className="rounded-lg border border-border/70 px-3 py-2">
                              {(parameters.length > 1 || row.name !== openExam.name) ? (
                                <p className="text-sm font-medium">{row.name}</p>
                              ) : null}
                              <p className="font-mono text-base tabular-nums">{row.expected}</p>
                            </div>
                          ))}
                          {canEdit ? (
                            parameterValues.length > 0 ? (
                              <div className="space-y-3">
                                {parameterValues.map((line) => {
                                  const parameter = openExam.protocol?.parameters.find((item) => item.key === line.parameterKey);
                                  return (
                                    <div key={line.parameterKey} className="space-y-2 rounded-lg border border-border/70 p-3">
                                      <Label htmlFor={`param-${line.parameterKey}`}>{line.parameterName}</Label>
                                      <div className="flex items-center gap-2">
                                        {parameter?.resultType === "choice" || parameter?.resultType === "qualitative" ? (
                                          <Select
                                            value={line.value || undefined}
                                            onValueChange={(value) => setParameterValues((current) => current.map((item) => (
                                              item.parameterKey === line.parameterKey ? { ...item, value } : item
                                            )))}
                                          >
                                            <SelectTrigger id={`param-${line.parameterKey}`}><SelectValue placeholder="Saisir le résultat" /></SelectTrigger>
                                            <SelectContent>
                                              {(parameter.choices?.length ? parameter.choices : ["Négatif", "Positif"]).map((choice) => (
                                                <SelectItem key={choice} value={choice}>{choice}</SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        ) : (
                                          <Input
                                            id={`param-${line.parameterKey}`}
                                            inputMode={parameter?.resultType === "numeric" ? "decimal" : "text"}
                                            value={line.value}
                                            onChange={(event) => setParameterValues((current) => current.map((item) => (
                                              item.parameterKey === line.parameterKey ? { ...item, value: event.target.value } : item
                                            )))}
                                            placeholder="Saisir le résultat"
                                          />
                                        )}
                                        {line.unit ? <span className="shrink-0 text-sm text-muted-foreground">{line.unit}</span> : null}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="space-y-2">
                                <Label htmlFor="lab-results">Résultat</Label>
                                <Textarea id="lab-results" value={results} onChange={(event) => setResults(event.target.value)} />
                              </div>
                            )
                          ) : (openExam.draftResults || openExam.results) ? (
                            <p className="text-sm whitespace-pre-wrap">{openExam.draftResults || openExam.results}</p>
                          ) : null}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="min-h-[4.5rem] space-y-3 border-t border-border/60 pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                    <h3 className="text-sm font-semibold tracking-tight text-foreground">Valeur de référence</h3>
                    {(() => {
                      const parameters = (openExam.protocol?.parameters || []).filter((parameter) => parameter.active !== false);
                      const rows = parameters
                        .map((parameter) => ({
                          key: parameter.key,
                          name: parameter.name,
                          reference: referenceValueLabel(parameter, openExam),
                        }))
                        .filter((row) => row.reference);
                      if (!rows.length) return null;
                      return (
                        <div className="space-y-2">
                          {rows.map((row) => (
                            <div key={row.key} className="rounded-lg border border-border/70 px-3 py-2">
                              {(parameters.length > 1 || row.name !== openExam.name) ? (
                                <p className="text-sm font-medium">{row.name}</p>
                              ) : null}
                              <p className="font-mono text-base tabular-nums">{row.reference}</p>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </section>

              <DetailSection title="Stock">
                {examMaterials.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Aucune association consommable pour cet examen.</p>
                ) : (
                  <div className="space-y-2">
                    {examMaterials.map((item) => {
                      const badge = stockBadge(item.state);
                      return (
                        <div
                          key={item.key}
                          className="flex flex-col gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2">
                              <Package className="h-4 w-4 shrink-0 text-muted-foreground" />
                              <p className="font-medium">{item.name}</p>
                            </div>
                            <p className="text-sm text-muted-foreground">
                              Nécessaire : {item.needed}{item.unit ? ` ${item.unit}` : ""}
                              {" · "}
                              Disponible : {item.available}{item.unit ? ` ${item.unit}` : ""}
                            </p>
                          </div>
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </div>
                      );
                    })}
                  </div>
                )}
                {openExam.consumableUsages && openExam.consumableUsages.length > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Consommation enregistrée au démarrage :{" "}
                    {openExam.consumableUsages.map((usage) => `${usage.productName} (${usage.quantity}${usage.unit ? ` ${usage.unit}` : ""})`).join(", ")}
                  </p>
                ) : null}
              </DetailSection>

              <DetailSection title="Observation">
                {editable.includes(openExam.labStatus) ? (
                  <div className="space-y-3">
                    <Textarea
                      id="lab-notes"
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="Remarque liée à l'examen"
                    />
                    <div className="space-y-2">
                      <Label htmlFor="lab-file">Pièce jointe</Label>
                      <Input id="lab-file" type="file" accept="application/pdf,image/png,image/jpeg" onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        void readFile(file).then((attachment) => setFiles((current) => [...current, attachment].slice(0, 2))).catch(() => toast({ variant: "destructive", title: "Fichier refusé" }));
                      }} />
                      {files.map((file) => <p key={file.name} className="text-xs text-muted-foreground">{file.name}</p>)}
                    </div>
                    <Button onClick={() => run(() => labService.submit(openExam.id, submitPayload()), "Soumis pour validation")}>Soumettre</Button>
                  </div>
                ) : (
                  <p className="text-sm whitespace-pre-wrap">{openExam.technicalNotes || ""}</p>
                )}
              </DetailSection>
            </CardContent>
          </Card>
        ) : (
          <Card className="hidden lg:block">
            <CardContent className="flex min-h-48 items-center justify-center p-6 text-sm text-muted-foreground">
              Sélectionnez un examen.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
