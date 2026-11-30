import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, BookOpen, ChevronDown, Plus, Printer, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  blankLine,
  composeMedication,
  downloadOrdonnance,
  printOrdonnance,
  splitMedicationFields,
  type OrdonnanceLine,
  type OrdonnanceSheet,
} from "@/utils/ordonnance";
import {
  prescriptionService,
  type PharmacyAbbreviationItem,
  type PrescriptionParsePreview,
} from "@/services/prescriptionService";
import { cn } from "@/lib/utils";

const field = "h-9 min-w-0 border-0 border-b border-dotted border-foreground/40 bg-transparent px-1 shadow-none focus-visible:ring-0 rounded-none";
const NONE_FORM = "__none__";

type Props = {
  lines: OrdonnanceLine[];
  recommendations: string;
  sheet: Omit<OrdonnanceSheet, "lines" | "recommendations">;
  onLines: (lines: OrdonnanceLine[]) => void;
  onRecommendations: (value: string) => void;
  readOnly?: boolean;
};

function previewLabel(parsed: PrescriptionParsePreview) {
  const parts = [
    parsed.medicationName ? `Médicament : ${parsed.medicationName}` : "",
    parsed.dosage.amount != null ? `Dosage : ${parsed.dosage.amount} ${parsed.dosage.unit}` : "",
    parsed.form ? `Forme : ${parsed.form}` : "",
    parsed.quantityProposed != null ? `Qté : ${parsed.quantityProposed}` : "",
    parsed.dosePerDay != null ? `Posologie : ${parsed.dosePerDay}/j` : "",
    parsed.durationDays != null ? `Durée : ${parsed.durationDays} j` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

function applyParseToLine(line: OrdonnanceLine, parsed: PrescriptionParsePreview): OrdonnanceLine {
  return {
    ...line,
    form: line.form.trim() || parsed.formUnit || parsed.form || "",
    quantity: line.quantity.trim() || (parsed.quantityProposed != null ? String(parsed.quantityProposed) : ""),
    duration: line.duration.trim() || (parsed.durationDays != null ? `${parsed.durationDays} j` : ""),
    instructions: line.instructions.trim() || parsed.instructions || "",
  };
}

function ensureStructured(line: OrdonnanceLine): OrdonnanceLine {
  if (line.productName?.trim() || line.formAbbrev?.trim() || line.strength?.trim()) {
    return {
      ...line,
      productName: line.productName || "",
      formAbbrev: line.formAbbrev || "",
      strength: line.strength || "",
      medication: composeMedication(line),
    };
  }
  if (!line.medication.trim()) {
    return { ...blankLine(), ...line, productName: "", formAbbrev: "", strength: "" };
  }
  const split = splitMedicationFields(line.medication, line.quantity);
  return {
    ...line,
    ...split,
    medication: composeMedication({ ...split, medication: line.medication }),
    form: line.form || split.formAbbrev,
  };
}

function formLabel(item: PharmacyAbbreviationItem) {
  // Afficher uniquement l’abréviation courte (ex. Amp), pas « Amp — Ampoule ».
  return item.variants[0] || item.code;
}

export default function OrdonnanceEditor({ lines, recommendations, sheet, onLines, onRecommendations, readOnly }: Props) {
  const [helpOpen, setHelpOpen] = useState(false);
  const [abbrevQuery, setAbbrevQuery] = useState("");
  const [abbreviations, setAbbreviations] = useState<PharmacyAbbreviationItem[]>([]);
  const [previews, setPreviews] = useState<Record<number, PrescriptionParsePreview | null>>({});

  useEffect(() => {
    let cancelled = false;
    void prescriptionService.listAbbreviations().then((result) => {
      if (!cancelled) setAbbreviations(result.items || []);
    }).catch(() => {
      if (!cancelled) setAbbreviations([]);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (readOnly) return;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    lines.forEach((line, index) => {
      const medication = composeMedication(line);
      if (!medication.trim() && !line.dosage.trim()) {
        timers.push(setTimeout(() => {
          setPreviews((current) => ({ ...current, [index]: null }));
        }, 0));
        return;
      }
      const timer = setTimeout(() => {
        void prescriptionService.parseLine({
          medication,
          dosage: line.dosage,
          duration: line.duration,
          instructions: line.instructions,
          quantityPrescribed: Number(line.quantity) || undefined,
        }).then((result) => {
          setPreviews((current) => ({ ...current, [index]: result.parsed }));
          const parsed = result.parsed;
          if (!parsed) return;
          const next = applyParseToLine({ ...line, medication }, parsed);
          if (
            next.form !== line.form
            || next.duration !== line.duration
            || next.instructions !== line.instructions
          ) {
            onLines(lines.map((row, current) => (current === index ? next : row)));
          }
        }).catch(() => {
          setPreviews((current) => ({ ...current, [index]: null }));
        });
      }, 450);
      timers.push(timer);
    });
    return () => { timers.forEach((timer) => clearTimeout(timer)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines.map((line) => `${composeMedication(line)}|${line.dosage}|${line.quantity}`).join("||"), readOnly]);

  const updateStructured = (
    index: number,
    patch: Partial<Pick<OrdonnanceLine, "productName" | "formAbbrev" | "strength" | "quantity" | "dosage" | "form">>,
  ) => {
    onLines(lines.map((line, current) => {
      if (current !== index) return line;
      const next = { ...ensureStructured(line), ...patch };
      const formItem = abbreviations.find((item) => item.code === next.formAbbrev || formLabel(item) === next.formAbbrev);
      if (patch.formAbbrev !== undefined) {
        next.form = formItem?.unit || formItem?.meaning || next.formAbbrev;
      }
      next.medication = composeMedication(next);
      return next;
    }));
  };

  const documentSheet = (): OrdonnanceSheet => ({
    ...sheet,
    lines: lines.map((line) => ({ ...line, medication: composeMedication(line) })),
    recommendations,
  });

  const formAbbrevs = useMemo(
    () => abbreviations.filter((item) => item.kind === "form" && item.active !== false),
    [abbreviations],
  );

  const visibleAbbrevs = useMemo(() => {
    const needle = abbrevQuery.trim().toLowerCase();
    const rows = abbreviations.filter((item) => item.kind === "form" || item.kind === "frequency" || item.kind === "duration" || item.kind === "marker");
    if (!needle) return rows;
    return rows.filter((item) =>
      item.code.includes(needle)
      || item.meaning.toLowerCase().includes(needle)
      || item.variants.some((variant) => variant.toLowerCase().includes(needle)),
    );
  }, [abbreviations, abbrevQuery]);

  const quickHelp = useMemo(() => {
    const preferred = ["ce", "ces", "ces_efferv", "amp", "amps", "fl", "inj", "inf_inj", "inf_buv", "spray", "sirop", "gtte", "gtt", "cr", "pomm", "per_j", "h", "j", "dt"];
    const byCode = new Map(abbreviations.map((item) => [item.code, item]));
    return preferred.map((code) => byCode.get(code)).filter(Boolean) as PharmacyAbbreviationItem[];
  }, [abbreviations]);

  return (
    <div className="space-y-3 rounded-xl border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold">Prescription médicale</p>
        <div className="flex shrink-0 gap-1">
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => setHelpOpen((open) => !open)}>
            <BookOpen className="mr-1 h-3.5 w-3.5" />
            Abréviations
            <ChevronDown className={cn("ml-1 h-3.5 w-3.5 transition-transform", helpOpen && "rotate-180")} />
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => printOrdonnance(documentSheet())}>
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-8" onClick={() => downloadOrdonnance(documentSheet())}>PDF</Button>
        </div>
      </div>

      {helpOpen && (
        <div className="space-y-2 rounded-lg border bg-muted/30 p-2.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Abréviations disponibles</p>
          <div className="flex flex-wrap gap-1.5">
            {quickHelp.map((item) => (
              <span key={item.code} className="rounded-md border bg-background px-2 py-1 text-[11px]">
                <span className="font-semibold">{item.variants[0] || item.code}</span>
                <span className="text-muted-foreground"> = {item.meaning}</span>
              </span>
            ))}
          </div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={abbrevQuery}
              onChange={(event) => setAbbrevQuery(event.target.value)}
              placeholder="Rechercher une abréviation…"
              className="h-8 pl-8 text-xs"
            />
          </div>
          <div className="max-h-36 overflow-auto rounded-md border bg-background">
            <table className="w-full text-left text-[11px]">
              <thead className="sticky top-0 bg-muted/80">
                <tr>
                  <th className="px-2 py-1.5 font-medium">Abréviation</th>
                  <th className="px-2 py-1.5 font-medium">Signification</th>
                  <th className="px-2 py-1.5 font-medium">Unité</th>
                </tr>
              </thead>
              <tbody>
                {visibleAbbrevs.map((item) => (
                  <tr key={item.code} className="border-t">
                    <td className="px-2 py-1 font-medium">{[item.code, ...item.variants].filter((value, index, arr) => arr.indexOf(value) === index).slice(0, 3).join(", ")}</td>
                    <td className="px-2 py-1">{item.meaning}</td>
                    <td className="px-2 py-1 text-muted-foreground">{item.unit || "—"}</td>
                  </tr>
                ))}
                {visibleAbbrevs.length === 0 && (
                  <tr><td colSpan={3} className="px-2 py-3 text-center text-muted-foreground">Aucune abréviation</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Exemple : <code className="rounded bg-muted px-1">R/ Tanzol · Cés · 400 mg · DT 4 · S/ 1cé /j après 72h</code>
          </p>
        </div>
      )}

      <div className="space-y-3">
        {lines.map((line, index) => {
          const row = ensureStructured(line);
          const preview = previews[index];
          const selectedForm = formAbbrevs.find((item) => item.code === row.formAbbrev || formLabel(item) === row.formAbbrev);
          return (
            <div key={index} className="space-y-1">
              <div className="overflow-x-auto">
                <div className="flex min-w-max flex-nowrap items-end gap-2">
                  <span className="shrink-0 pb-1 font-serif text-lg font-bold leading-none">R/</span>
                  <Input
                    value={row.productName}
                    disabled={readOnly}
                    placeholder="Tanzol"
                    aria-label="Nom du médicament"
                    className={cn(field, "w-28 shrink-0")}
                    onChange={(event) => updateStructured(index, { productName: event.target.value })}
                  />
                  <Select
                    value={selectedForm?.code || (row.formAbbrev ? row.formAbbrev : NONE_FORM)}
                    disabled={readOnly}
                    onValueChange={(value) => {
                      if (value === NONE_FORM) {
                        updateStructured(index, { formAbbrev: "", form: "" });
                        return;
                      }
                      const item = formAbbrevs.find((entry) => entry.code === value);
                      updateStructured(index, {
                        formAbbrev: item ? formLabel(item) : value,
                        form: item?.unit || item?.meaning || value,
                      });
                    }}
                  >
                    <SelectTrigger className="h-9 w-40 shrink-0 border-0 border-b border-dotted border-foreground/40 bg-transparent px-1 shadow-none focus:ring-0 rounded-none">
                      <SelectValue placeholder="Abréviation" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE_FORM}>Abréviation…</SelectItem>
                      {formAbbrevs.map((item) => (
                        <SelectItem key={item.code} value={item.code}>
                          {formLabel(item)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    value={row.strength}
                    disabled={readOnly}
                    placeholder="400 mg"
                    aria-label="Dosage"
                    className={cn(field, "w-20 shrink-0")}
                    onChange={(event) => updateStructured(index, { strength: event.target.value })}
                  />
                  <span className="shrink-0 pb-1 font-serif text-sm font-bold leading-none">DT</span>
                  <Input
                    value={row.quantity}
                    disabled={readOnly}
                    placeholder="4"
                    inputMode="numeric"
                    aria-label="Quantité à délivrer"
                    className={cn(field, "w-12 shrink-0 text-center")}
                    onChange={(event) => updateStructured(index, { quantity: event.target.value.replace(/[^\d.,]/g, "") })}
                  />
                  <span className="shrink-0 pb-1 font-serif text-lg font-bold leading-none">S/</span>
                  <Input
                    value={row.dosage}
                    disabled={readOnly}
                    placeholder="1cé /j après 72h"
                    aria-label="Posologie"
                    className={cn(field, "w-52 shrink-0")}
                    onChange={(event) => updateStructured(index, { dosage: event.target.value })}
                  />
                  {!readOnly && lines.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => onLines(lines.filter((_, current) => current !== index))}
                      aria-label="Retirer le médicament"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>
              {preview && (composeMedication(row) || row.dosage.trim()) && (
                <div className="space-y-0.5 pl-6">
                  <p className="text-[11px] text-muted-foreground">{previewLabel(preview) || "Analyse en cours…"}</p>
                  {preview.alerts.map((alert) => (
                    <p key={alert.code} className="flex items-start gap-1 text-[11px] text-amber-800 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      {alert.message}
                    </p>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!readOnly && (
        <Button type="button" variant="ghost" size="sm" className="h-8 px-2" onClick={() => onLines([...lines, blankLine()])}>
          <Plus className="h-4 w-4" />
          Ajouter un médicament
        </Button>
      )}
    </div>
  );
}
