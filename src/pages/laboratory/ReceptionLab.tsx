import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAckExamResults } from "@/contexts/WorkBadgeContext";
import { useToast } from "@/hooks/use-toast";
import { apiMessage } from "@/lib/apiError";
import { consultationService } from "@/services/consultationService";
import { examService, type ExamCatalogItem } from "@/services/examService";
import { labService, labStatusLabels, type LabExam } from "@/services/labService";
import type { Consultation } from "@/types";

const paymentLabels: Record<string, string> = {
  unbilled: "Sans facture",
  draft: "Brouillon",
  pending: "À payer",
  paid: "Payé",
  overdue: "En retard",
  cancelled: "Annulé",
};

type PeriodKey = "day" | "week" | "month" | "year";

type RecommendedLine = {
  name: string;
  doctorName: string;
  date: string;
  status: string;
  consultationId: string;
};

type RecommendedGroup = {
  patientId: string;
  patientName: string;
  lines: RecommendedLine[];
};

function isoDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function todayRange() {
  const today = isoDate(new Date());
  return { from: today, to: today };
}

function weekRange() {
  const now = new Date();
  const day = now.getDay();
  const monday = new Date(now);
  monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return { from: isoDate(monday), to: isoDate(sunday) };
}

function monthRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { from: isoDate(start), to: isoDate(end) };
}

function yearRange() {
  const now = new Date();
  return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
}

function periodPreset(key: PeriodKey) {
  if (key === "day") return todayRange();
  if (key === "week") return weekRange();
  if (key === "month") return monthRange();
  return yearRange();
}

function dateKey(value?: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function inRange(value: string | undefined, from: string, to: string) {
  const key = dateKey(value);
  if (!key) return false;
  return key >= from && key <= to;
}

function formatShortDate(value: string) {
  const key = dateKey(value);
  if (!key) return "—";
  return new Date(`${key}T12:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function printReport(exam: LabExam) {
  const popup = window.open("", "_blank", "noopener,noreferrer");
  if (!popup) return;
  popup.document.write(`<html><head><title>${exam.name}</title></head><body><h1>${exam.name}</h1><p>${exam.patientName}</p><p>${exam.date} · ${exam.doctorName}</p><h2>Résultat validé</h2><p>${exam.results}</p></body></html>`);
  popup.document.close();
  popup.focus();
  popup.print();
}

export default function ReceptionLab() {
  const { toast } = useToast();
  const initial = monthRange();
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [applied, setApplied] = useState(initial);
  const [activePeriod, setActivePeriod] = useState<PeriodKey | "custom">("month");
  const [rows, setRows] = useState<LabExam[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [catalog, setCatalog] = useState<ExamCatalogItem[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);

  useAckExamResults(rows.flatMap((row) => (row.official ? [row.id] : [])));

  const load = async () => {
    try {
      const [labRows, consultationResult, catalogResult] = await Promise.all([
        labService.list(),
        consultationService.getAll({ limit: 200 }),
        examService.catalog().catch(() => ({ currency: "", items: [] as ExamCatalogItem[] })),
      ]);
      setRows(labRows);
      setConsultations(consultationResult.data);
      setCatalog(catalogResult.items);
    } catch (error) {
      toast({ variant: "destructive", title: "Laboratoire indisponible", description: apiMessage(error) });
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const apply = (range?: { from: string; to: string }, period: PeriodKey | "custom" = "custom") => {
    const next = range ?? { from, to };
    setFrom(next.from);
    setTo(next.to);
    setApplied(next);
    setActivePeriod(period);
    setSelectedPatientId(null);
  };

  const filteredRows = useMemo(
    () => rows.filter((row) => inRange(row.date, applied.from, applied.to)),
    [rows, applied]
  );

  const labCatalogNames = useMemo(() => {
    const names = new Set(
      catalog.filter((item) => item.type === "laboratory").map((item) => item.name.trim().toLowerCase())
    );
    return names;
  }, [catalog]);

  const patientsWithExams = useMemo(() => [...filteredRows.reduce((groups, row) => {
    const current = groups.get(row.patientId) || [];
    current.push(row);
    groups.set(row.patientId, current);
    return groups;
  }, new Map<string, LabExam[]>()).entries()].map(([id, exams]) => ({
    id,
    name: exams[0]?.patientName || "Patient",
    exams,
  })), [filteredRows]);

  const recommendedGroups = useMemo(() => {
    const byPatient = new Map<string, RecommendedGroup>();
    const seen = new Set<string>();
    for (const consultation of consultations) {
      if (!inRange(consultation.date, applied.from, applied.to)) continue;
      const names = (consultation.recommandationExamens ?? "")
        .split("\n")
        .map((name) => name.trim())
        .filter(Boolean);
      for (const name of names) {
        if (labCatalogNames.size > 0 && !labCatalogNames.has(name.toLowerCase())) continue;
        const key = `${consultation.patientId}|${name.toLowerCase()}|${dateKey(consultation.date)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const group = byPatient.get(consultation.patientId) || {
          patientId: consultation.patientId,
          patientName: consultation.patientName,
          lines: [],
        };
        group.lines.push({
          name,
          doctorName: consultation.doctorName,
          date: consultation.date,
          status: consultation.status === "completed" ? "Validé" : "Recommandé",
          consultationId: consultation.id,
        });
        byPatient.set(consultation.patientId, group);
      }
    }
    return [...byPatient.values()];
  }, [consultations, applied, labCatalogNames]);

  const selectedPatient = patientsWithExams.find((patient) => patient.id === selectedPatientId) || null;
  const periodLabel = `${formatShortDate(applied.from)} → ${formatShortDate(applied.to)}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Demandes de laboratoire</h1>
        <p className="mt-1 text-muted-foreground">Les examens demandés depuis les consultations.</p>
      </div>

      <Card>
        <CardContent className="grid gap-3 p-4 lg:grid-cols-[1fr_1fr_auto] lg:items-end">
          <div className="space-y-2">
            <Label htmlFor="lab-from">Date de début</Label>
            <Input
              id="lab-from"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setActivePeriod("custom");
              }}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lab-to">Date de fin</Label>
            <Input
              id="lab-to"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setActivePeriod("custom");
              }}
            />
          </div>
          <Button type="button" onClick={() => apply({ from, to }, "custom")}>Filtrer</Button>
          <div className="flex flex-wrap gap-2 lg:col-span-3">
            {([
              ["day", "Jour"],
              ["week", "Semaine"],
              ["month", "Mois"],
              ["year", "Année"],
            ] as const).map(([key, label]) => (
              <Button
                key={key}
                type="button"
                variant={activePeriod === key ? "default" : "secondary"}
                onClick={() => apply(periodPreset(key), key)}
              >
                {label}
              </Button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground lg:col-span-3">Période affichée : {periodLabel}</p>
        </CardContent>
      </Card>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Demandes / factures d&apos;examens</h2>
          <Badge variant="secondary">{filteredRows.length}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          Les examens restent en attente de paiement jusqu&apos;à l&apos;encaissement ; le laboratoire ne les reçoit qu&apos;après confirmation du paiement.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {patientsWithExams.length === 0 && (
            <p className="col-span-full text-sm text-muted-foreground">Aucune demande sur cette période.</p>
          )}
          {patientsWithExams.map((patient) => (
            <Card key={patient.id} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => setSelectedPatientId(patient.id)}>
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <p className="font-medium">{patient.name}</p>
                <Badge variant="secondary">{patient.exams.length} examen{patient.exams.length > 1 ? "s" : ""}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Examens recommandés</h2>
          <Badge variant="outline">{recommendedGroups.reduce((sum, group) => sum + group.lines.length, 0)}</Badge>
        </div>
        {recommendedGroups.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun examen recommandé sur cette période.</p>
        ) : (
          <div className="space-y-4">
            {recommendedGroups.map((group) => (
              <Card key={group.patientId}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base">{group.patientName}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {group.lines.map((line) => (
                    <div key={`${line.consultationId}-${line.name}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div>
                        <p className="font-medium">{line.name}</p>
                        <p className="text-xs text-muted-foreground">{line.doctorName} · {formatShortDate(line.date)}</p>
                      </div>
                      <Badge variant={line.status === "Recommandé" ? "secondary" : "outline"}>{line.status}</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <Dialog open={!!selectedPatient} onOpenChange={(open) => { if (!open) setSelectedPatientId(null); }}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selectedPatient?.name}</DialogTitle>
            <DialogDescription>
              {selectedPatient
                ? `${selectedPatient.exams.length} examen${selectedPatient.exams.length > 1 ? "s" : ""} demandé${selectedPatient.exams.length > 1 ? "s" : ""}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {selectedPatient?.exams.map((exam) => (
              <div key={exam.id} className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-medium">{exam.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {exam.invoiceNumber || "Sans facture"} · {paymentLabels[exam.paymentStatus] || exam.paymentStatus}
                  </p>
                  <p className="text-xs text-muted-foreground">{formatShortDate(exam.date)} · {exam.doctorName}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={exam.labStatus === "EN_ATTENTE_PAIEMENT" ? "destructive" : exam.official ? "default" : "secondary"}>
                    {labStatusLabels[exam.labStatus]}
                  </Badge>
                  <Badge variant="outline">{paymentLabels[exam.paymentStatus] || exam.paymentStatus}</Badge>
                  {exam.official && <Button size="sm" variant="outline" onClick={() => printReport(exam)}>Imprimer</Button>}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
