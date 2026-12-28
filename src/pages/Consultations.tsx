import { useCallback, useEffect, useState } from "react";
import { 
  Plus, 
  Search, 
  Filter, 
  MoreVertical, 
  Stethoscope,
  User,
  Calendar,
  Clock,
  CheckCircle,
  FileText,
  HeartPulse,
  FlaskConical,
  Pill,
  AlertTriangle,
  Pencil,
  ClipboardList,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import OrdonnanceEditor from "@/components/consultations/OrdonnanceEditor";
import { PatientSelect } from "@/components/patients/PatientSelect";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { consultationService } from "@/services/consultationService";
import { examService, type ExamCatalogItem } from "@/services/examService";
import { patientService } from "@/services/patientService";
import { personnelService } from "@/services/personnelService";
import { prescriptionService } from "@/services/prescriptionService";
import { receptionService } from "@/services/receptionService";
import type { Consultation, ConsultationStatus, Patient, Personnel, Reception } from "@/types";
import { apiMessage } from "@/lib/apiError";
import { blankLine, composeMedication, lineFromItem, linesFromText, prescriptionText, rhythmOf, type OrdonnanceLine, type OrdonnanceSheet } from "@/utils/ordonnance";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ConsultationMoveSubmenu,
} from "@/components/workspace/ConsultationMoveMenu";
import {
  consultationWorkflowStages,
  getConsultationWorkflowStage,
} from "@/lib/consultationWorkflow";

const priorityConfig = {
  low: { label: "Faible", color: "bg-info/10 text-info border-info/20" },
  medium: { label: "Moyen", color: "bg-warning/10 text-warning border-warning/20" },
  high: { label: "Élevé", color: "bg-orange-500/10 text-orange-500 border-orange-500/20" },
  urgent: { label: "Urgent", color: "bg-destructive/10 text-destructive border-destructive/20" },
};

function ageOf(date?: string) {
  if (!date) return "—";
  const born = new Date(date);
  if (Number.isNaN(born.getTime())) return "—";
  const now = new Date();
  let years = now.getFullYear() - born.getFullYear();
  const month = now.getMonth() - born.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < born.getDate())) years -= 1;
  return years >= 0 ? `${years} ans` : "—";
}

function sexOf(gender?: string) {
  if (gender === "M") return "masculin";
  if (gender === "F") return "féminin";
  return "sexe non renseigné";
}

function itemsPayload(lines: OrdonnanceLine[]) {
  return lines.filter((line) => composeMedication(line).trim() || line.medication.trim()).map((line) => {
    const rhythm = rhythmOf(line);
    const route = line.route.trim();
    const dosage = line.dosage.trim();
    const medication = composeMedication(line).trim() || line.medication.trim();
    return {
      medication,
      dosage: dosage || "Selon prescription",
      // Conserver la posologie saisie (abréviations incluses) pour le parseur pharmacie.
      posology: dosage || rhythm || "Selon prescription",
      form: line.form.trim() || line.formAbbrev.trim() || undefined,
      ...(rhythm ? { frequency: rhythm } : {}),
      duration: line.duration.trim() || "Selon prescription",
      ...(route.length >= 2 ? { administrationRoute: route } : {}),
      ...(line.instructions.trim() ? { instructions: line.instructions.trim() } : {}),
      quantityPrescribed: Math.max(1, Number(line.quantity) || 1),
    };
  });
}

export default function Consultations() {
  const { toast } = useToast();
  const { user } = useAuth();
  const location = useLocation<{ openConsultationId?: string; openReceptionId?: string; workspaceView?: string }>();
  const navigate = useNavigate();
  const canWrite = user?.role === "HOSPITAL_ADMIN" || user?.role === "DOCTOR";
  const canDelete = user?.role === "HOSPITAL_ADMIN";
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [waitingQueue, setWaitingQueue] = useState<Reception[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<Personnel[]>([]);
  const [examCatalog, setExamCatalog] = useState<ExamCatalogItem[]>([]);
  const [examQuery, setExamQuery] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [pendingReceptionId, setPendingReceptionId] = useState<string | null>(null);
  const [selectedConsultation, setSelectedConsultation] = useState<Consultation | null>(null);
  const [detailLines, setDetailLines] = useState<OrdonnanceLine[]>([blankLine()]);
  const [detailNotes, setDetailNotes] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Consultation | null>(null);
  const [formLines, setFormLines] = useState<OrdonnanceLine[]>([blankLine()]);
  const [formRecommendations, setFormRecommendations] = useState("");
  
  const emptyForm = {
    patientId: "",
    doctorId: "",
    plainte: "",
    histoireMaladie: "",
    antecedent: "",
    comportementAnamnese: "",
    examenPhysique: "",
    conclusion: "",
    allergies: "",
    recommandationExamens: [] as string[],
    followUpDate: "",
  };
  const [formData, setFormData] = useState(emptyForm);

  const loadConsultations = useCallback(async () => {
    try {
      const [consultationResult, patientResult, doctorResult, waiting] = await Promise.all([
        consultationService.getAll({ limit: 100 }),
        patientService.getAll({ limit: 100 }),
        personnelService.getDoctors(),
        receptionService.getWaiting().catch(() => [] as Reception[]),
      ]);
      setConsultations(consultationResult.data);
      setPatients(patientResult.data);
      setDoctors(doctorResult);
      setWaitingQueue(waiting);
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  }, [toast]);

  useEffect(() => {
    if (!isDialogOpen || editingId || formData.doctorId || user?.role !== "DOCTOR") return;
    const mine = doctors.find((doctor) => doctor.userId === user.id);
    if (mine) setFormData((current) => current.doctorId ? current : { ...current, doctorId: mine.id });
  }, [isDialogOpen, editingId, formData.doctorId, doctors, user]);

  useEffect(() => {
    void loadConsultations();
    void examService.catalog()
      .then((result) => setExamCatalog(result.items))
      .catch(() => setExamCatalog([]));
  }, [loadConsultations]);

  const handleChange = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const recommendationText = () => examCatalog
    .filter((item) => formData.recommandationExamens.includes(item.id))
    .map((item) => item.name)
    .join("\n");

  const closeForm = () => {
    setIsDialogOpen(false);
    setEditingId(null);
    setPendingReceptionId(null);
    setExamQuery("");
    setFormData(emptyForm);
    setFormLines([blankLine()]);
    setFormRecommendations("");
  };

  const openCreate = (prefill?: { patientId?: string; receptionId?: string }) => {
    const mine = user?.role === "DOCTOR" ? doctors.find((doctor) => doctor.userId === user.id) : undefined;
    setEditingId(null);
    setPendingReceptionId(prefill?.receptionId || null);
    setExamQuery("");
    setFormData({
      ...emptyForm,
      patientId: prefill?.patientId || "",
      doctorId: mine?.id || "",
    });
    setFormLines([blankLine()]);
    setFormRecommendations("");
    setIsDialogOpen(true);
  };

  const startFromWaiting = (entry: Reception) => {
    openCreate({
      patientId: entry.patientId,
      receptionId: entry.id,
    });
  };

  const pendingReception = waitingQueue.find((entry) => entry.id === pendingReceptionId);

  const loadOrdonnance = useCallback(async (consultation: Consultation, target: "form" | "detail") => {
    const apply = (lines: OrdonnanceLine[], notes: string) => {
      if (target === "form") {
        setFormLines(lines);
        setFormRecommendations(notes);
      } else {
        setDetailLines(lines);
        setDetailNotes(notes);
      }
    };
    apply(linesFromText(consultation.prescription), "");
    try {
      const rows = await prescriptionService.list({ consultationId: consultation.id });
      const row = rows[0];
      if (row?.items.length) apply(row.items.map(lineFromItem), row.recommendations || "");
    } catch {
      apply(linesFromText(consultation.prescription), "");
    }
  }, []);

  const openDetail = useCallback((consultation: Consultation) => {
    setSelectedConsultation(consultation);
    void loadOrdonnance(consultation, "detail");
  }, [loadOrdonnance]);

  useEffect(() => {
    const consultationId = location.state?.openConsultationId;
    if (!consultationId) return;
    const consultation = consultations.find((item) => item.id === consultationId);
    if (!consultation) return;
    openDetail(consultation);
    navigate(location.pathname, { replace: true, state: null });
  }, [consultations, location.pathname, location.state, navigate, openDetail]);

  useEffect(() => {
    const receptionId = (location.state as { openReceptionId?: string } | null)?.openReceptionId;
    if (!receptionId) return;
    const entry = waitingQueue.find((item) => item.id === receptionId);
    if (!entry) return;
    startFromWaiting(entry);
    navigate(location.pathname, { replace: true, state: null });
  }, [waitingQueue, location.pathname, location.state, navigate]);

  const sheetFor = (patientId: string, doctorId: string, date?: string): Omit<OrdonnanceSheet, "lines" | "recommendations"> => {
    const patient = patients.find((item) => item.id === patientId);
    const doctor = doctors.find((item) => item.id === doctorId);
    return {
      organization: {
        name: user?.organization?.name || "Établissement",
        address: user?.organization?.address,
        phone: user?.organization?.phone,
        email: user?.organization?.email,
        city: user?.organization?.city,
        commune: user?.organization?.commune,
        logo: user?.organization?.logo,
        stamp: user?.organization?.stamp,
      },
      patientName: patient ? `${patient.lastName} ${patient.firstName}` : "Patient",
      age: ageOf(patient?.dateOfBirth),
      sex: sexOf(patient?.gender),
      recordNumber: patient ? patient.id.slice(-8).toUpperCase() : "—",
      date: date || new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Kinshasa" }).format(new Date()),
      doctorName: doctor ? `Dr ${doctor.lastName} ${doctor.firstName}` : user ? `${user.firstName} ${user.lastName}` : "Médecin",
      speciality: doctor?.speciality,
    };
  };

  const openEdit = (consultation: Consultation) => {
    const names = new Set(
      (consultation.recommandationExamens ?? "").split("\n").map((name) => name.trim()).filter(Boolean)
    );
    setEditingId(consultation.id);
    setExamQuery("");
    setFormData({
      patientId: consultation.patientId,
      doctorId: consultation.doctorId,
      plainte: consultation.plainte ?? "",
      histoireMaladie: consultation.histoireMaladie ?? "",
      antecedent: consultation.antecedent ?? "",
      comportementAnamnese: consultation.comportementAnamnese ?? "",
      examenPhysique: consultation.examenPhysique ?? "",
      conclusion: consultation.conclusion ?? "",
      allergies: (consultation.allergies ?? []).join(", "),
      recommandationExamens: examCatalog.filter((item) => names.has(item.name)).map((item) => item.id),
      followUpDate: consultation.followUpDate ?? "",
    });
    void loadOrdonnance(consultation, "form");
    setIsDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!formData.patientId || !formData.doctorId) {
      toast({
        variant: "destructive",
        title: "Erreur",
        description: "Veuillez sélectionner un patient et un médecin",
      });
      return;
    }

    const clinical = {
      allergies: formData.allergies.split(",").map((item) => item.trim()).filter(Boolean),
      plainte: formData.plainte.trim(),
      histoireMaladie: formData.histoireMaladie.trim(),
      antecedent: formData.antecedent.trim(),
      comportementAnamnese: formData.comportementAnamnese.trim(),
      examenPhysique: formData.examenPhysique.trim(),
      conclusion: formData.conclusion.trim(),
      recommandationExamens: recommendationText(),
      prescription: prescriptionText(formLines),
      followUpDate: formData.followUpDate,
    };

    try {
      const saved = editingId
        ? await consultationService.update(editingId, {
          patientId: formData.patientId,
          doctorId: formData.doctorId,
          ...clinical,
        })
        : await consultationService.create({
          patientId: formData.patientId,
          patientName: "",
          doctorId: formData.doctorId,
          doctorName: "",
          receptionId: pendingReceptionId || undefined,
          diagnosis: "",
          symptoms: [],
          treatment: "",
          ...clinical,
          plainte: clinical.plainte || undefined,
          histoireMaladie: clinical.histoireMaladie || undefined,
          antecedent: clinical.antecedent || undefined,
          comportementAnamnese: clinical.comportementAnamnese || undefined,
          examenPhysique: clinical.examenPhysique || undefined,
          conclusion: clinical.conclusion || undefined,
          recommandationExamens: clinical.recommandationExamens || undefined,
          prescription: clinical.prescription || undefined,
          followUpDate: clinical.followUpDate || undefined,
        });
      if (!editingId) window.dispatchEvent(new Event("consultations:refresh"));
      await prescriptionService.saveForConsultation({
        consultationId: saved.id,
        ...(formRecommendations.trim() ? { recommendations: formRecommendations.trim() } : {}),
        items: itemsPayload(formLines),
      });
      toast({
        title: editingId ? "Consultation modifiée" : "Consultation créée",
        description: "L’ordonnance est enregistrée avec la consultation.",
      });
      closeForm();
      await loadConsultations();
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  };

  const handleDelete = async () => {
    if (!pendingDelete) return;
    try {
      await consultationService.delete(pendingDelete.id);
      toast({ title: "Consultation supprimée", description: "La consultation a été retirée du dossier." });
      setPendingDelete(null);
      if (selectedConsultation?.id === pendingDelete.id) setSelectedConsultation(null);
      await loadConsultations();
    } catch (error) {
      toast({ variant: "destructive", title: "Suppression impossible", description: apiMessage(error) });
    }
  };

  const handleComplete = async (id: string) => {
    try {
      const result = await consultationService.complete(id) as Consultation & {
        handoff?: { invoiceNumbers: string[]; examCount: number; unpriced: number; pharmacyAfterPayment: boolean; pharmacyNow: boolean };
      };
      const handoff = result.handoff;
      const invoiceText = handoff?.invoiceNumbers.length
        ? `Facture ${handoff.invoiceNumbers.join(", ")} envoyée à la réception pour le paiement des examens.`
        : "La consultation a été marquée comme terminée.";
      const pharmacyText = handoff?.pharmacyAfterPayment
        ? " Après encaissement, orientez le patient vers la pharmacie."
        : handoff?.pharmacyNow
          ? " Le patient peut aller à la pharmacie."
          : "";
      const unpricedText = handoff?.unpriced ? ` ${handoff.unpriced} examen(s) sans tarif n'ont pas été facturés.` : "";
      toast({
        title: "Consultation terminée",
        description: `${invoiceText}${pharmacyText}${unpricedText}`,
      });
      setConsultations((current) => current.map((item) => item.id === id ? result : item));
      setSelectedConsultation((current) => current?.id === id ? result : current);
      window.dispatchEvent(new Event("notifications:refresh"));
      await loadConsultations();
    } catch (error) {
      toast({ variant: "destructive", title: "Erreur", description: apiMessage(error) });
    }
  };

  const handleStatusChange = async (id: string, stage: ConsultationStatus) => {
    if (stage === "completed") {
      await handleComplete(id);
      return;
    }
    try {
      const updated = await consultationService.update(id, { status: stage });
      setConsultations((current) => current.map((item) => item.id === id ? updated : item));
      setSelectedConsultation((current) => current?.id === id ? updated : current);
      window.dispatchEvent(new Event("notifications:refresh"));
      const label = consultationWorkflowStages.find((item) => item.value === stage)?.label;
      toast({ title: "Statut mis à jour", description: `La consultation est maintenant « ${label} ».` });
    } catch (error) {
      toast({ variant: "destructive", title: "Mise à jour impossible", description: apiMessage(error) });
    }
  };

  const visibleExams = examCatalog.filter((item) => {
    const query = examQuery.trim().toLowerCase();
    return !query || item.name.toLowerCase().includes(query) || item.categoryName.toLowerCase().includes(query);
  });

  const filteredConsultations = consultations.filter(c =>
    c.patientName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.doctorName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.plainte ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.conclusion ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    (c.recommandationExamens ?? "").toLowerCase().includes(searchQuery.toLowerCase())
  );
  return (
    <div>
      <div className="sticky top-16 z-20 -mx-4 mb-4 space-y-2 border-b border-border bg-background/95 px-4 py-2 backdrop-blur md:-mx-6 md:mb-6 md:space-y-4 md:px-6 md:py-3">
      <div className="flex items-center justify-between gap-2 sm:items-end">
        <div className="min-w-0">
          <p className="text-[11px] font-medium uppercase tracking-wide text-primary md:text-sm md:normal-case md:tracking-normal">Clinique</p>
          <h1 className="text-lg font-bold leading-tight tracking-tight text-foreground md:text-3xl">Consultation</h1>
          <p className="hidden text-muted-foreground md:mt-1 md:block">
            Gestion des consultations et diagnostics
          </p>
        </div>
        {canWrite && user?.role !== "DOCTOR" && (
          <Button variant="hero" size="sm" className="shrink-0 md:h-11 md:px-5" onClick={() => openCreate()}>
            <Plus className="h-4 w-4 md:mr-2 md:h-5 md:w-5" />
            <span className="ml-1 md:ml-0">Nouvelle</span>
          </Button>
        )}
        <Dialog open={isDialogOpen} onOpenChange={(open) => { if (!open) closeForm(); }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Modifier la consultation" : "Nouvelle consultation"}</DialogTitle>
              <DialogDescription>
                {editingId ? "Mettez à jour le dossier de cette consultation." : "Renseignez le dossier clinique du patient."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {pendingReception && (
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
                  <p className="font-medium">Demande administrative reçue</p>
                  <p className="mt-1 text-muted-foreground">
                    {pendingReception.consultationType || pendingReception.reason}
                    {pendingReception.serviceName ? ` · ${pendingReception.serviceName}` : ""}
                    {pendingReception.scheduledDate ? ` · ${pendingReception.scheduledDate}` : ""}
                    {pendingReception.scheduledTime ? ` à ${pendingReception.scheduledTime}` : ""}
                  </p>
                  {pendingReception.notes && <p className="mt-1 text-muted-foreground">{pendingReception.notes}</p>}
                </div>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Patient *</Label>
                  <PatientSelect patients={patients} value={formData.patientId} onValueChange={(v) => handleChange("patientId", v)} />
                </div>
                <div className="space-y-2">
                  <Label>Médecin *</Label>
                  <Select value={formData.doctorId} onValueChange={(v) => handleChange("doctorId", v)}>
                    <SelectTrigger>
                      <SelectValue placeholder="Sélectionner" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctors.map(d => (
                        <SelectItem key={d.id} value={d.id}>
                          Dr. {d.firstName} {d.lastName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-plainte">Plainte</Label>
                <Textarea
                  id="consultation-plainte"
                  value={formData.plainte}
                  onChange={(e) => handleChange("plainte", e.target.value)}
                  placeholder="Motif de la consultation"
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-histoire">Histoire de la maladie</Label>
                <Textarea
                  id="consultation-histoire"
                  value={formData.histoireMaladie}
                  onChange={(e) => handleChange("histoireMaladie", e.target.value)}
                  placeholder="Début des symptômes, évolution..."
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-antecedent">Antécédent</Label>
                <Textarea
                  id="consultation-antecedent"
                  value={formData.antecedent}
                  onChange={(e) => handleChange("antecedent", e.target.value)}
                  placeholder="Diabète, hypertension, chirurgie..."
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-anamnese">Complement Anamnèse</Label>
                <Textarea
                  id="consultation-anamnese"
                  value={formData.comportementAnamnese}
                  onChange={(e) => handleChange("comportementAnamnese", e.target.value)}
                  placeholder="Habitudes, mode de vie, contexte..."
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-examen">Examen physique</Label>
                <Textarea
                  id="consultation-examen"
                  value={formData.examenPhysique}
                  onChange={(e) => handleChange("examenPhysique", e.target.value)}
                  placeholder="Constantes, examen clinique..."
                  rows={3}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="consultation-conclusion">Conclusion</Label>
                <Textarea
                  id="consultation-conclusion"
                  value={formData.conclusion}
                  onChange={(e) => handleChange("conclusion", e.target.value)}
                  placeholder="Synthèse et conduite à tenir..."
                  rows={3}
                />
              </div>

              
              <div className="space-y-2">
                <Label htmlFor="consultation-exam-search">Recommandation des examens</Label>
                <Input
                  id="consultation-exam-search"
                  value={examQuery}
                  onChange={(event) => setExamQuery(event.target.value)}
                  placeholder="Rechercher un examen..."
                />
                <div className="max-h-64 space-y-1 overflow-y-auto rounded-md border p-2">
                  {visibleExams.length === 0 ? (
                    <p className="px-2 py-3 text-sm text-muted-foreground">
                      {examCatalog.length === 0 ? "Aucun examen dans la liste." : "Aucun examen ne correspond à cette recherche."}
                    </p>
                  ) : visibleExams.map((item) => (
                    <label key={`${item.kind}-${item.id}`} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted">
                      <Checkbox
                        checked={formData.recommandationExamens.includes(item.id)}
                        onCheckedChange={(checked) => {
                          setFormData((current) => ({
                            ...current,
                            recommandationExamens: checked
                              ? [...current.recommandationExamens, item.id]
                              : current.recommandationExamens.filter((id) => id !== item.id),
                          }));
                        }}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block">{item.name}</span>
                        {item.categoryName && <span className="text-xs text-muted-foreground">{item.categoryName}</span>}
                      </span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {formData.recommandationExamens.length === 0
                    ? "Cochez les examens à recommander."
                    : `${formData.recommandationExamens.length} examen(s) sélectionné(s).`}
                </p>
              </div>

              <OrdonnanceEditor
                lines={formLines}
                recommendations={formRecommendations}
                sheet={sheetFor(formData.patientId, formData.doctorId)}
                onLines={setFormLines}
                onRecommendations={setFormRecommendations}
              />

              <div className="space-y-2">
                <Label>Date de suivi</Label>
                <Input 
                  type="date"
                  value={formData.followUpDate}
                  onChange={(e) => handleChange("followUpDate", e.target.value)}
                />
              </div>

              <div className="flex gap-3 pt-4">
                <Button variant="outline" className="flex-1" onClick={closeForm}>
                  Annuler
                </Button>
                <Button variant="hero" className="flex-1" onClick={handleSubmit}>
                  {editingId ? "Enregistrer les modifications" : "Enregistrer"}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* File d'attente réception */}
      <Card className="mb-4 border-amber-200/80 bg-amber-50/60 p-4 dark:border-amber-900 dark:bg-amber-950/30">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">Patients en attente</p>
            <p className="text-xs text-muted-foreground">Enregistrés à la réception, prêts à être consultés</p>
          </div>
          <Badge variant="secondary">{waitingQueue.length}</Badge>
        </div>
        {waitingQueue.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun patient en attente pour le moment.</p>
        ) : (
          <div className="space-y-2">
            {waitingQueue.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/80 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{entry.patientName}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {entry.arrivalTime} · {entry.reason}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={priorityConfig[entry.priority].color}>
                    {priorityConfig[entry.priority].label}
                  </Badge>
                  {canWrite && (
                    <Button size="sm" onClick={() => startFromWaiting(entry)}>
                      Consulter
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
        {[
          { label: "Total", full: "Total consultations", value: consultations.length, icon: Stethoscope, card: "border-primary/25 bg-primary/10", tile: "bg-primary text-primary-foreground", number: "text-primary" },
          { label: "En cours", full: "En cours", value: consultations.filter((item) => item.status === "in_progress").length, icon: Clock, card: "border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40", tile: "bg-amber-500 text-amber-950", number: "text-amber-800 dark:text-amber-200" },
          { label: "Terminées", full: "Terminées", value: consultations.filter((item) => item.status === "completed").length, icon: CheckCircle, card: "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/50", tile: "bg-emerald-600 text-white", number: "text-emerald-800 dark:text-emerald-200" },
        ].map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={`flex items-center gap-1.5 rounded-xl border px-2 py-1.5 sm:gap-3 sm:rounded-2xl sm:p-4 ${stat.card}`}>
              <div className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:flex ${stat.tile}`}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-medium leading-tight text-foreground/80 sm:text-sm sm:leading-snug">
                  <span className="sm:hidden">{stat.label}</span>
                  <span className="hidden sm:inline">{stat.full}</span>
                </p>
                <p className={`text-lg font-bold tabular-nums leading-none sm:text-3xl ${stat.number}`}>{stat.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          <Input
            placeholder="Rechercher par patient, médecin ou plainte..."
            className="h-9 rounded-xl border-primary/20 bg-card pl-10 shadow-sm md:h-11"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <Button variant="outline" className="h-9 shrink-0 rounded-xl px-3 md:h-11">
          <Filter className="h-4 w-4 md:mr-2" />
          <span className="hidden md:inline">Filtres</span>
        </Button>
      </div>
      </div>

      {/* Consultations list */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {filteredConsultations.length === 0 && (
          <p className="col-span-full py-8 text-center text-muted-foreground">Aucune consultation enregistrée.</p>
        )}
        {filteredConsultations.map((consultation) => {
          const workflowStage = getConsultationWorkflowStage(consultation.status);
          const workflowStatus = consultationWorkflowStages.find((stage) => stage.value === workflowStage) ?? consultationWorkflowStages[1];
          const StatusIcon = workflowStage === "completed" ? CheckCircle : Clock;
          return (
            <Card
              key={consultation.id}
              className="cursor-pointer p-4 transition-colors hover:bg-muted/40"
              onClick={() => openDetail(consultation)}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <Stethoscope className="h-5 w-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{consultation.patientName}</h3>
                    <p className="line-clamp-2 text-sm text-muted-foreground">{consultation.plainte || "Consultation"}</p>
                  </div>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="shrink-0" onClick={(event) => event.stopPropagation()}>
                      <MoreVertical className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
                    <DropdownMenuItem onClick={() => openDetail(consultation)}>
                      Voir les détails
                    </DropdownMenuItem>
                    {canWrite && (
                      <ConsultationMoveSubmenu
                        currentStage={workflowStage}
                        itemLabel="la consultation"
                        onMove={(stage) => handleStatusChange(consultation.id, stage)}
                      />
                    )}
                    {canWrite && (
                      <DropdownMenuItem onClick={() => openEdit(consultation)}>
                        Modifier
                      </DropdownMenuItem>
                    )}
                    {canWrite && consultation.status !== "completed" && (
                      <DropdownMenuItem onClick={() => handleComplete(consultation.id)}>
                        Finaliser avec clôture métier
                      </DropdownMenuItem>
                    )}
                    {canDelete && (
                      <DropdownMenuItem className="text-destructive" onClick={() => setPendingDelete(consultation)}>
                        Supprimer
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2">
                <div className="min-w-0 space-y-1 text-xs text-muted-foreground">
                  <p className="flex items-center gap-1 truncate">
                    <User className="h-3 w-3 shrink-0" />
                    {consultation.doctorName}
                  </p>
                  <p className="flex items-center gap-1">
                    <Calendar className="h-3 w-3 shrink-0" />
                    {consultation.date}
                  </p>
                </div>
                <Badge variant="outline" className={workflowStatus.className}>
                  <StatusIcon className="h-3 w-3 mr-1" />
                  {workflowStatus.label}
                </Badge>
              </div>
            </Card>
          );
        })}
      </div>

      <Dialog open={!!selectedConsultation} onOpenChange={(open) => { if (!open) setSelectedConsultation(null); }}>
        <DialogContent className="max-h-[92vh] max-w-3xl gap-0 overflow-hidden p-0 sm:rounded-2xl">
          <DialogHeader className="sr-only">
            <DialogTitle>{selectedConsultation?.patientName || "Consultation"}</DialogTitle>
            <DialogDescription>Dossier de la consultation.</DialogDescription>
          </DialogHeader>
          {selectedConsultation && (() => {
            const workflowStage = getConsultationWorkflowStage(selectedConsultation.status);
            const workflowStatus = consultationWorkflowStages.find((stage) => stage.value === workflowStage) ?? consultationWorkflowStages[1];
            const StatusIcon = workflowStage === "completed" ? CheckCircle : Clock;
            const patient = patients.find((item) => item.id === selectedConsultation.patientId);
            const initials = selectedConsultation.patientName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0]?.toUpperCase() || "")
              .join("");
            const clinicalSections = ([
              { label: "Plainte", value: selectedConsultation.plainte, icon: ClipboardList },
              { label: "Histoire de la maladie", value: selectedConsultation.histoireMaladie, icon: FileText },
              { label: "Antécédents", value: selectedConsultation.antecedent, icon: HeartPulse },
              { label: "Complément d'anamnèse", value: selectedConsultation.comportementAnamnese, icon: FileText },
              { label: "Examen physique", value: selectedConsultation.examenPhysique, icon: Stethoscope },
              { label: "Conclusion", value: selectedConsultation.conclusion, icon: CheckCircle },
            ] as const).filter((section) => section.value?.trim());
            const examNames = (selectedConsultation.recommandationExamens ?? "")
              .split("\n")
              .map((name) => name.trim())
              .filter(Boolean);
            const hasOrdonnance = detailLines.some((line) => line.medication.trim()) || detailNotes.trim();

            return (
              <div className="flex max-h-[92vh] flex-col">
                <div className="relative overflow-hidden border-b bg-[image:var(--gradient-hero)] px-6 pb-5 pt-6">
                  <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-primary/10" />
                  <div className="pointer-events-none absolute -bottom-12 left-24 h-28 w-28 rounded-full bg-primary/5" />
                  <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-4">
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-lg font-semibold text-primary-foreground shadow-[var(--shadow-glow)]">
                        {initials || <User className="h-6 w-6" />}
                      </div>
                      <div className="min-w-0 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-xl font-semibold tracking-tight">{selectedConsultation.patientName}</h2>
                          <Badge variant="outline" className={workflowStatus.className}>
                            <StatusIcon className="mr-1 h-3 w-3" />
                            {workflowStatus.label}
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {[ageOf(patient?.dateOfBirth), sexOf(patient?.gender)].filter((item) => item && item !== "—").join(" · ") || "Patient suivi"}
                        </p>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-primary" />
                            {selectedConsultation.doctorName}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-primary" />
                            {selectedConsultation.date}
                          </span>
                          {selectedConsultation.followUpDate && (
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-primary" />
                              Suivi {selectedConsultation.followUpDate}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    {canWrite && (
                      <Button
                        variant="outline"
                        className="shrink-0 gap-2 bg-background/80 backdrop-blur"
                        onClick={() => {
                          const current = selectedConsultation;
                          setSelectedConsultation(null);
                          openEdit(current);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                        Modifier
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-5 overflow-y-auto px-6 py-5">
                  {selectedConsultation.allergies && selectedConsultation.allergies.length > 0 && (
                    <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4">
                      <div className="mb-2 flex items-center gap-2 text-sm font-medium text-destructive">
                        <AlertTriangle className="h-4 w-4" />
                        Allergies
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedConsultation.allergies.map((allergy) => (
                          <Badge key={allergy} variant="destructive" className="text-xs">{allergy}</Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {clinicalSections.length > 0 ? (
                    <div className="grid gap-3">
                      {clinicalSections.map((section) => {
                        const Icon = section.icon;
                        return (
                          <div key={section.label} className="rounded-xl border border-border/80 bg-card p-4 shadow-[var(--shadow-sm)]">
                            <div className="mb-2 flex items-center gap-2">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary">
                                <Icon className="h-4 w-4" />
                              </span>
                              <p className="text-sm font-medium">{section.label}</p>
                            </div>
                            <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">{section.value}</p>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                      Aucune note clinique renseignée pour cette consultation.
                    </p>
                  )}

                  {examNames.length > 0 && (
                    <div className="rounded-xl border border-primary/15 bg-secondary/60 p-4">
                      <div className="mb-3 flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-background text-primary shadow-sm">
                          <FlaskConical className="h-4 w-4" />
                        </span>
                        <div>
                          <p className="text-sm font-medium">Examens recommandés</p>
                          <p className="text-xs text-muted-foreground">{examNames.length} examen{examNames.length > 1 ? "s" : ""}</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {examNames.map((name) => (
                          <Badge key={name} variant="secondary" className="border border-border/70 bg-background px-2.5 py-1 text-xs font-normal">
                            {name}
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  {hasOrdonnance && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary text-primary">
                          <Pill className="h-4 w-4" />
                        </span>
                        <p className="text-sm font-medium">Ordonnance</p>
                      </div>
                      <OrdonnanceEditor
                        readOnly
                        lines={detailLines}
                        recommendations={detailNotes}
                        sheet={sheetFor(selectedConsultation.patientId, selectedConsultation.doctorId, selectedConsultation.date)}
                        onLines={setDetailLines}
                        onRecommendations={setDetailNotes}
                      />
                    </div>
                  )}

                  {selectedConsultation.followUpDate && (
                    <div className="flex items-start gap-3 rounded-xl border bg-muted/40 p-4">
                      <Calendar className="mt-0.5 h-4 w-4 text-primary" />
                      <div>
                        <p className="text-sm font-medium">Prochain suivi</p>
                        <p className="text-sm text-muted-foreground">{selectedConsultation.followUpDate}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pendingDelete} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cette consultation ?</AlertDialogTitle>
            <AlertDialogDescription>
              La consultation de {pendingDelete?.patientName} sera retirée du dossier. Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
